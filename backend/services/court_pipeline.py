"""
court_pipeline.py
Central service that orchestrates the full 17-layer Court Intelligence Pipeline.
"""

import os
import hashlib
import logging
import aiohttp
import aiofiles
from datetime import date, datetime
from pathlib import Path
from typing import Dict, Any, List, Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from models.cause_list import (
    DownloadedFile, ProcessingJob, CourtCase, Hearing,
    CourtOrder, CaseTracking, CaseIntelligence, SearchIndex
)

logger = logging.getLogger("lexdocx.services.court_pipeline")

MEDIA_ROOT = Path(os.getenv("MEDIA_ROOT", "media"))
COURT_FILES_DIR = MEDIA_ROOT / "court_files"


class CourtPipelineService:
    """
    Orchestrates the full pipeline:
    Download → Classify → OCR → Normalise → AI Extract → Persist → Index → Alert
    """

    def __init__(self, db: AsyncSession):
        self.db = db

    # ─────────────────────────────────────────────────────────────────────
    # Layer 1 & 2: Download + SHA-256 dedup
    # ─────────────────────────────────────────────────────────────────────
    async def download_file(
        self,
        court_code: str,
        url: str,
        file_type: str,
        target_date: date,
        job_id: Optional[str] = None,
    ) -> Optional[DownloadedFile]:
        dest_dir = COURT_FILES_DIR / court_code / str(target_date)
        dest_dir.mkdir(parents=True, exist_ok=True)

        file_name = url.split("/")[-1].split("?")[0] or f"{court_code}_{target_date}.pdf"
        dest_path = dest_dir / file_name

        # Stream download
        content = b""
        try:
            async with aiohttp.ClientSession() as session:
                async with session.get(url, timeout=aiohttp.ClientTimeout(total=120)) as resp:
                    resp.raise_for_status()
                    content = await resp.read()
        except Exception as e:
            logger.error(f"Download failed for {url}: {e}")
            return None

        sha256 = hashlib.sha256(content).hexdigest()

        # Dedup check
        existing = await self.db.execute(
            select(DownloadedFile).where(DownloadedFile.sha256_hash == sha256)
        )
        if existing.scalar_one_or_none():
            logger.info(f"Duplicate file (sha256={sha256}), skipping.")
            return None

        async with aiofiles.open(dest_path, "wb") as f:
            await f.write(content)

        file_record = DownloadedFile(
            court_code=court_code,
            file_type=file_type,
            source_url=url,
            file_path=str(dest_path),
            original_filename=file_name,
            normalized_filename=file_name,
            file_size_bytes=len(content),
            sha256_hash=sha256,
            target_date=target_date,
            download_status="Complete",
            processing_status="Queued",
        )
        self.db.add(file_record)
        await self.db.commit()
        await self.db.refresh(file_record)
        logger.info(f"Downloaded and saved {file_name} ({len(content)} bytes)")
        return file_record

    # ─────────────────────────────────────────────────────────────────────
    # Layers 3-9: Classify → OCR → Normalise → Layout
    # ─────────────────────────────────────────────────────────────────────
    async def process_file(self, file_id: str) -> Dict[str, Any]:
        res = await self.db.execute(
            select(DownloadedFile).where(DownloadedFile.id == UUID(file_id))
        )
        file_record: DownloadedFile = res.scalar_one_or_none()
        if not file_record:
            logger.error(f"DownloadedFile {file_id} not found")
            return {}

        file_record.processing_status = "Classifying"
        await self.db.commit()

        from pipeline.file_classifier import FileClassifier
        from pipeline.pdf_detector import PDFTypeDetector
        from pipeline.ocr_engine import OCREngine
        from pipeline.document_normalizer import DocumentNormalizer
        from pipeline.layout_analyzer import LayoutAnalyzer

        path = Path(file_record.file_path)
        if not path.exists():
            logger.error(f"File not found at {path}")
            file_record.processing_status = "Failed"
            await self.db.commit()
            return {}

        raw_bytes = path.read_bytes()

        # 3. Classify
        classifier = FileClassifier()
        classification = classifier.classify(path, raw_bytes)
        file_record.detected_mime = classification.get("mime")
        file_record.file_class = classification.get("file_class")

        # 4. PDF type detection
        pdf_detector = PDFTypeDetector()
        pdf_info = pdf_detector.detect(path, raw_bytes) if "pdf" in (file_record.detected_mime or "") else {}

        # 5. OCR
        file_record.processing_status = "OCR"
        await self.db.commit()

        ocr_engine = OCREngine()
        extracted_text = await ocr_engine.extract(path, raw_bytes, pdf_info)

        # 6. Normalise
        normalizer = DocumentNormalizer()
        normalised = normalizer.normalise(extracted_text, file_record.court_code)

        # 7-9. Layout analysis → structured rows
        layout = LayoutAnalyzer()
        structured_rows = layout.parse_cause_list(normalised.get("text", ""))

        # Persist structured data back to the file record
        file_record.extracted_text = normalised.get("text", "")
        file_record.structured_data = {"rows": structured_rows}
        file_record.processing_status = "AIQueue"
        file_record.processed_at = datetime.utcnow()
        await self.db.commit()

        return {
            "file_id": file_id,
            "row_count": len(structured_rows),
            "structured_rows": structured_rows,
        }

    # ─────────────────────────────────────────────────────────────────────
    # Layers 10-12: AI Extraction → Persist CourtCase + Hearing
    # ─────────────────────────────────────────────────────────────────────
    async def ai_extract_and_persist(self, file_id: str) -> Dict[str, Any]:
        res = await self.db.execute(
            select(DownloadedFile).where(DownloadedFile.id == UUID(file_id))
        )
        file_record: DownloadedFile = res.scalar_one_or_none()
        if not file_record:
            return {}

        structured_rows: List[Dict] = (file_record.structured_data or {}).get("rows", [])
        extracted_text = file_record.extracted_text or ""

        from pipeline.ai_extractor import AIExtractor
        extractor = AIExtractor()
        ai_rows = await extractor.extract_cause_list(
            text=extracted_text,
            pre_parsed=structured_rows,
            court_code=file_record.court_code
        )

        cases_upserted = 0
        hearing_date = file_record.target_date

        for row in ai_rows:
            case_number = row.get("case_number")
            if not case_number:
                continue

            title = f"{row.get('petitioner', 'Unknown')} v. {row.get('respondent', 'Unknown')}"

            # Upsert CourtCase
            existing_case_res = await self.db.execute(
                select(CourtCase).where(
                    CourtCase.court_code == file_record.court_code,
                    CourtCase.case_number == case_number,
                )
            )
            court_case: CourtCase = existing_case_res.scalar_one_or_none()

            if not court_case:
                court_case = CourtCase(
                    court_code=file_record.court_code,
                    case_number=case_number,
                    case_type=row.get("case_type", "Unknown"),
                    case_year=row.get("year", hearing_date.year),
                    title=title,
                    petitioner=row.get("petitioner", "Unknown"),
                    respondent=row.get("respondent", "Unknown"),
                    current_status="Pending",
                    current_bench=row.get("bench"),
                    current_judge=row.get("judge"),
                    next_hearing_date=_parse_date(row.get("next_date")),
                    total_hearings=1,
                )
                self.db.add(court_case)
                await self.db.flush()
            else:
                court_case.current_bench = row.get("bench") or court_case.current_bench
                court_case.current_judge = row.get("judge") or court_case.current_judge
                if row.get("next_date"):
                    court_case.next_hearing_date = _parse_date(row.get("next_date"))
                court_case.last_heard_date = hearing_date
                court_case.total_hearings = (court_case.total_hearings or 0) + 1
                court_case.last_updated_at = datetime.utcnow()

            # Create Hearing record
            hearing = Hearing(
                case_id=court_case.id,
                hearing_date=hearing_date,
                court_number=str(row.get("court_number", "")),
                item_number=row.get("item_number", 0),
                bench=row.get("bench"),
                judge=row.get("judge"),
                stage=row.get("stage", "Unknown"),
                purpose=row.get("purpose"),
                next_date=_parse_date(row.get("next_date")),
                downloaded_file_id=file_record.id,
                ai_extracted=True,
            )
            self.db.add(hearing)
            cases_upserted += 1

            # Upsert SearchIndex
            full_text = f"{case_number} {title} {row.get('stage', '')} {row.get('purpose', '')} {str(hearing_date)}"
            search_entry = SearchIndex(
                case_id=court_case.id,
                index_type="Hearing",
                court_code=file_record.court_code,
                full_text=full_text,
                metadata_json={
                    "case_number": case_number,
                    "hearing_date": str(hearing_date),
                    "bench": row.get("bench"),
                    "stage": row.get("stage"),
                }
            )
            self.db.add(search_entry)

        file_record.processing_status = "Complete"
        await self.db.commit()

        return {"cases": cases_upserted, "hearing_date": str(hearing_date)}

    # ─────────────────────────────────────────────────────────────────────
    # Layer 13: Case Intelligence (AI analytics)
    # ─────────────────────────────────────────────────────────────────────
    async def refresh_case_intelligence(self, case_id: str) -> None:
        from pipeline.ai_extractor import AIExtractor
        extractor = AIExtractor()
        intelligence = await extractor.generate_case_intelligence(UUID(case_id), self.db)

        # Upsert CaseIntelligence
        existing_res = await self.db.execute(
            select(CaseIntelligence).where(CaseIntelligence.case_id == UUID(case_id))
        )
        existing: CaseIntelligence = existing_res.scalar_one_or_none()

        if existing:
            for attr in [
                "total_hearings", "avg_days_between_hearings", "total_orders",
                "adjournment_count", "interim_order_count", "last_substantive_hearing",
                "bench_history", "stage_progression", "ai_case_summary",
                "ai_current_position", "ai_key_directions", "ai_risk_assessment",
                "computed_at"
            ]:
                setattr(existing, attr, getattr(intelligence, attr))
        else:
            self.db.add(intelligence)

        await self.db.commit()

    # ─────────────────────────────────────────────────────────────────────
    # Layer 14-15: Hearing alerts
    # ─────────────────────────────────────────────────────────────────────
    async def dispatch_hearing_alerts(self, target_date: date) -> int:
        from models.cause_list import CaseTracking
        from models.clm import User
        from sqlalchemy.future import select

        # Load all Hearings for target_date with tracked cases
        hearings_res = await self.db.execute(
            select(Hearing, CourtCase)
            .join(CourtCase, Hearing.case_id == CourtCase.id)
            .where(Hearing.hearing_date == target_date)
        )
        hearing_rows = hearings_res.all()

        sent = 0
        for hearing, case in hearing_rows:
            # Load all trackers for this case
            trackers_res = await self.db.execute(
                select(CaseTracking).where(
                    CaseTracking.case_id == case.id,
                    CaseTracking.notify_email == True,
                )
            )
            trackers = trackers_res.scalars().all()

            for tracker in trackers:
                try:
                    # Load user email
                    user_res = await self.db.execute(
                        select(User).where(User.id == tracker.user_id)
                    )
                    user = user_res.scalar_one_or_none()
                    if not user or not user.email:
                        continue

                    subject = f"[Today's Hearing] {case.case_number} — {case.court_code}"
                    html_body = f"""
                    <html><body style="font-family:Arial,sans-serif;color:#1b1b1e;line-height:1.6">
                    <h2 style="color:#031635">Hearing Reminder — {case.court_code}</h2>
                    <p>You have a hearing today:</p>
                    <table style="border-collapse:collapse;width:100%">
                      <tr><td style="padding:6px;font-weight:bold">Case</td>
                          <td style="padding:6px">{case.case_number}</td></tr>
                      <tr><td style="padding:6px;font-weight:bold">Title</td>
                          <td style="padding:6px">{case.title}</td></tr>
                      <tr><td style="padding:6px;font-weight:bold">Date</td>
                          <td style="padding:6px">{target_date.strftime('%d %B %Y')}</td></tr>
                      <tr><td style="padding:6px;font-weight:bold">Court No.</td>
                          <td style="padding:6px">{hearing.court_number}</td></tr>
                      <tr><td style="padding:6px;font-weight:bold">Bench</td>
                          <td style="padding:6px">{hearing.bench or 'N/A'}</td></tr>
                      <tr><td style="padding:6px;font-weight:bold">Stage</td>
                          <td style="padding:6px">{hearing.stage}</td></tr>
                    </table>
                    <hr style="border:0;border-top:1px solid #e4e2e5;margin-top:20px">
                    <p style="font-size:11px;color:#75777f">LexDocx Court Intelligence</p>
                    </body></html>
                    """
                    from services.notifications import NotificationService
                    svc = NotificationService()
                    import asyncio
                    loop = asyncio.get_event_loop()
                    await loop.run_in_executor(
                        None, svc._send_email_sync, [user.email], subject, html_body
                    )
                    tracker.last_notified_at = datetime.utcnow()
                    sent += 1
                except Exception as e:
                    logger.error(f"Alert failed for tracker {tracker.id}: {e}")

        await self.db.commit()
        return sent


# ─── Utilities ────────────────────────────────────────────────────────────────
def _parse_date(val) -> Optional[date]:
    if not val:
        return None
    if isinstance(val, date):
        return val
    try:
        return date.fromisoformat(str(val)[:10])
    except Exception:
        return None
