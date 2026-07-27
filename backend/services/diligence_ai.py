import os
import uuid
import json
import logging
import asyncio
import re
from datetime import datetime, date
from decimal import Decimal
from groq import AsyncGroq
from core.resilience import groq_retry, DiligenceProcessingError
from sqlalchemy import update, func
from sqlalchemy.future import select
from sqlalchemy.ext.asyncio import AsyncSession

# ReportLab imports for PDF generation
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.pdfgen import canvas

logger = logging.getLogger("lexdocx.diligence_ai")

from core.config import GROQ_API_KEY
groq_client = AsyncGroq(api_key=GROQ_API_KEY)
MODEL = "openai/gpt-oss-120b"

def clean_float(val) -> float | None:
    if val is None or str(val).strip().lower() in ('null', 'none', ''):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = re.sub(r'[^\d.-]', '', str(val).strip())
    try:
        return float(cleaned)
    except ValueError:
        return None

def get_value(dict_obj, key_options, default=None):
    if not dict_obj or not isinstance(dict_obj, dict):
        return default
    # Try exact matches first
    for key in key_options:
        if key in dict_obj:
            return dict_obj[key]
    # Try case-insensitive / clean matches
    for key in key_options:
        cleaned_k = key.lower().replace("_", "").replace("-", "")
        for dict_k, v in dict_obj.items():
            if dict_k.lower().replace("_", "").replace("-", "") == cleaned_k:
                return v
    return default

SYSTEM_PROMPT = """You are a strict M&A audit attorney performing due diligence.
Analyze the contract text provided. Return ONLY valid JSON — no 
preamble, no markdown. Schema:
{
  "risks": [
    {
      "severity": "Critical|Medium|Informational",
      "category": "ChangeOfControl|OnerousIndemnities|
                   RestrictiveCovenants|NonCompete|
                   RegulatoryEncumbrance|Other",
      "title": "short headline",
      "extracted_text": "exact quoted clause verbatim",
      "page_number": integer or null,
      "statutory_reference": "string or null",
      "ai_recommendation": "single actionable sentence"
    }
  ],
  "chunk_summary": "2-sentence summary of this text block"
}
If no risks found, return {"risks": [], "chunk_summary": "..."}"""

@groq_retry(max_attempts=4, base_delay=2.0)
async def analyze_chunk(chunk: dict, document_id: uuid.UUID) -> list[dict]:
    """
    Sends a text chunk to Groq GPT-OSS 120B for risk extraction.
    Retries once with correction instruction if the response is malformed JSON.
    """
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": chunk["text"]}
    ]

    response = await groq_client.chat.completions.create(
        model=MODEL,
        messages=messages,
        response_format={"type": "json_object"},
        temperature=0.1,
        max_tokens=2048
    )

    content = response.choices[0].message.content
    try:
        parsed = json.loads(content)
        if "risks" not in parsed:
            raise ValueError("Missing 'risks' key in JSON response")
        return parsed["risks"]
    except Exception as parse_err:
        logger.warning(f"Malformed JSON from Groq for document {document_id}, retrying with correction: {parse_err}")
        
        # Retry once with correction instruction appended
        correction_messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": chunk["text"]},
            {"role": "assistant", "content": content},
            {"role": "user", "content": f"The response was not valid JSON or was missing the 'risks' key. Error: {str(parse_err)}. Please correct it and output ONLY the valid JSON matching the schema."}
        ]

        retry_response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=correction_messages,
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=2048
        )
        retry_content = retry_response.choices[0].message.content
        parsed = json.loads(retry_content)
        if "risks" not in parsed:
            raise ValueError("Missing 'risks' key in corrected JSON response")
        return parsed["risks"]


async def ensure_markdown_text(doc, session) -> str:
    """
    Checks if doc has a markdown_path and if the file exists on disk.
    If not, converts the document to markdown format, saves the file,
    updates the markdown_path in the DB, and commits.
    """
    if doc.markdown_path and os.path.isfile(doc.markdown_path):
        try:
            with open(doc.markdown_path, "r", encoding="utf-8") as f:
                return f.read()
        except Exception as e:
            logger.warning(f"Failed to read markdown file {doc.markdown_path}, will re-convert: {e}")

    # Convert to markdown
    from services.document_chunker import DocumentChunker
    try:
        md_content = DocumentChunker.convert_to_markdown(doc.file_path)
    except Exception as e:
        logger.error(f"Failed to convert {doc.file_path} to markdown: {e}")
        raise e

    # Generate markdown file path alongside original file
    md_path = os.path.splitext(doc.file_path)[0] + ".md"
    try:
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(md_content)
    except Exception as e:
        logger.error(f"Failed to write markdown file {md_path}: {e}")
        raise e

    # Save to DB
    doc.markdown_path = md_path
    await session.commit()
    
    return md_content


async def analyze_document(document_id: uuid.UUID, db: AsyncSession = None) -> None:
    """
    Orchestration process to analyze a document:
    a) Load DiligenceDocument, extract + chunk file via DocumentChunker
    b) Update status=Chunking, total_chunks=N
    c) Process chunks in parallel batches of 5:
       asyncio.gather(*[analyze_chunk(c, document_id) for c in batch])
       After each batch: commit DiscoveredRiskItem rows, increment chunks_processed, update status=Analyzing
    d) After all chunks: compute aggregate_risk_score, set critical_flag_count, status=Complete
    e) Call _fire_completion_notifications(document_id, db)
    """
    from models.clm import async_session
    # We always use a fresh session to avoid closed connection errors from request lifetime
    async with async_session() as session:
        try:
            from models.diligence import DiligenceDocument, DiscoveredRiskItem
            from services.document_chunker import DocumentChunker

            # a) Load DiligenceDocument
            doc_query = select(DiligenceDocument).where(DiligenceDocument.id == document_id)
            doc_res = await session.execute(doc_query)
            document = doc_res.scalar_one_or_none()
            if not document:
                logger.error(f"DiligenceDocument {document_id} not found.")
                return

            document.status = DocumentStatus = "Chunking"
            document.processing_started_at = datetime.utcnow()
            await session.commit()

            # Extract & chunk text
            try:
                text = await ensure_markdown_text(document, session)
                chunks = DocumentChunker.chunk_text(text, chunk_size=350, overlap=50)
            except Exception as chunk_err:
                document.status = "Failed"
                document.error_message = f"Text extraction/chunking failed: {str(chunk_err)}"
                await session.commit()
                return

            # b) Update status=Chunking, total_chunks=N
            document.total_chunks = len(chunks)
            await session.commit()

            if not chunks:
                document.status = "Complete"
                document.processing_completed_at = datetime.utcnow()
                document.aggregate_risk_score = 0.0
                document.critical_flag_count = 0
                await session.commit()
                await _fire_completion_notifications(document_id, session)
                return

            # c) Process chunks sequentially to respect Groq TPM rate limits
            batch_size = 1
            for i in range(0, len(chunks), batch_size):
                batch = chunks[i:i+batch_size]

                # Run sequential analysis on the chunk
                batch_results = await asyncio.gather(*[
                    analyze_chunk(c, document_id) for c in batch
                ])
                await asyncio.sleep(4.0)

                # Commit DiscoveredRiskItem rows
                for chunk, risks in zip(batch, batch_results):
                    for risk in risks:
                        sev = risk.get("severity", "Informational")
                        if sev not in ("Critical", "Medium", "Informational"):
                            sev = "Informational"

                        cat = risk.get("category", "Other")
                        valid_cats = ("ChangeOfControl", "OnerousIndemnities", "RestrictiveCovenants", "NonCompete", "RegulatoryEncumbrance", "Other")
                        if cat not in valid_cats:
                            cat = "Other"

                        risk_item = DiscoveredRiskItem(
                            id=uuid.uuid4(),
                            document_id=document_id,
                            severity=sev,
                            category=cat,
                            title=risk.get("title", "Untitled Risk"),
                            extracted_text=risk.get("extracted_text", ""),
                            page_number=risk.get("page_number") if risk.get("page_number") is not None else chunk["page_hint"],
                            statutory_reference=risk.get("statutory_reference"),
                            ai_recommendation=risk.get("ai_recommendation", ""),
                            chunk_index=chunk["index"]
                        )
                        session.add(risk_item)

                # Increment chunks_processed, update status=Analyzing
                document.chunks_processed += len(batch)
                document.status = "Analyzing"
                await session.commit()

            # d) Compute aggregate_risk_score: (Critical×3 + Medium×1) / total_risks, capped at 10.0
            risks_stmt = select(DiscoveredRiskItem).where(DiscoveredRiskItem.document_id == document_id)
            risks_res = await session.execute(risks_stmt)
            all_risks = risks_res.scalars().all()

            total_risks = len(all_risks)
            critical_count = sum(1 for r in all_risks if r.severity == "Critical")
            medium_count = sum(1 for r in all_risks if r.severity == "Medium")

            if total_risks > 0:
                score = (critical_count * 3.0 + medium_count * 1.0) / total_risks
                if score > 10.0:
                    score = 10.0
            else:
                score = 0.0

            document.aggregate_risk_score = score
            document.critical_flag_count = critical_count
            document.status = "Complete"
            document.processing_completed_at = datetime.utcnow()
            await session.commit()

            # e) Call completion notifications
            await _fire_completion_notifications(document_id, session)

        except Exception as err:
            logger.exception(f"Unhandled error in analyze_document for {document_id}")
            try:
                # Refresh or fetch to ensure session handles rollback
                stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id)
                res = await session.execute(stmt)
                doc = res.scalar_one_or_none()
                if doc:
                    doc.status = "Failed"
                    doc.error_message = f"Diligence analysis process failed: {str(err)}"
                    await session.commit()
            except Exception as db_err:
                logger.error(f"Failed to set document status to Failed: {db_err}")


async def _fire_completion_notifications(document_id: uuid.UUID, db: AsyncSession) -> None:
    """
    Notifies Admin users + matter's assigned associates of diligence completion.
    Includes a digest HTML table of the top 5 Critical risks.
    """
    from models.diligence import DiligenceDocument, DiligenceProject, DiscoveredRiskItem
    from models.clm import User, Matter
    from services.notifications import NotificationService

    # Load project -> matter
    doc_res = await db.execute(select(DiligenceDocument).where(DiligenceDocument.id == document_id))
    doc = doc_res.scalar_one_or_none()
    if not doc:
        return

    notification_service = NotificationService()
    subject = f"[LexDocx Diligence] Analysis Complete: {doc.filename}"
    if not doc:
        return

    proj_res = await db.execute(select(DiligenceProject).where(DiligenceProject.id == doc.project_id))
    project = proj_res.scalar_one_or_none()
    if not project:
        return

    matter_res = await db.execute(select(Matter).where(Matter.id == project.matter_id))
    matter = matter_res.scalar_one_or_none()
    if not matter:
        return

    # Load recipients: all Admin users + assigned associates
    admins_res = await db.execute(select(User).where(User.role.in_(["ADMIN", "Admin"])))
    admins = admins_res.scalars().all()

    recipient_emails = [admin.email for admin in admins if admin.email]

    if matter.assigned_associate_id:
        assoc_res = await db.execute(select(User).where(User.id == matter.assigned_associate_id))
        assoc = assoc_res.scalar_one_or_none()
        if assoc and assoc.email:
            recipient_emails.append(assoc.email)

    recipient_emails = list(set(recipient_emails))
    if not recipient_emails:
        logger.warning("No recipient emails configured to receive diligence completion notifications.")
        return

    # Load top 5 Critical risks
    risks_stmt = select(DiscoveredRiskItem).where(
        DiscoveredRiskItem.document_id == document_id,
        DiscoveredRiskItem.severity == "Critical"
    ).limit(5)
    risks_res = await db.execute(risks_stmt)
    top_critical = risks_res.scalars().all()

    # Build digest HTML table rows
    table_rows = ""
    for idx, risk in enumerate(top_critical):
        text_truncated = risk.extracted_text[:200] + "..." if len(risk.extracted_text) > 200 else risk.extracted_text
        table_rows += f"""
        <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">{idx + 1}</td>
            <td style="border: 1px solid #ddd; padding: 8px;"><b>{risk.title}</b></td>
            <td style="border: 1px solid #ddd; padding: 8px; font-style: italic;">"{text_truncated}"</td>
            <td style="border: 1px solid #ddd; padding: 8px;">{risk.ai_recommendation}</td>
        </tr>
        """

    if not table_rows:
        table_rows = """
        <tr>
            <td colspan="4" style="border: 1px solid #ddd; padding: 8px; text-align: center; color: #666;">
                No Critical risks identified.
            </td>
        </tr>
        """

    score_formatted = f"{doc.aggregate_risk_score:.1f}" if doc.aggregate_risk_score is not None else "0.0"

    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
            <h2 style="color: #031635; border-bottom: 2px solid #031635; padding-bottom: 8px;">LEXDOCX Due Diligence Red-Flag Digest</h2>
            <p>Due Diligence analysis has completed for document: <b>{doc.filename}</b></p>
            <table style="border-collapse: collapse; width: 100%; margin-bottom: 20px;">
                <tr>
                    <td style="padding: 6px 0; width: 200px;"><b>Project Title:</b></td>
                    <td>{project.title}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0;"><b>Matter Case Ref:</b></td>
                    <td>{matter.caseNumber} ({matter.name})</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; color: #d9534f;"><b>Aggregate Risk Score:</b></td>
                    <td style="color: #d9534f; font-weight: bold;">{score_formatted} / 10.0</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; color: #d9534f;"><b>Critical Flags:</b></td>
                    <td style="color: #d9534f; font-weight: bold;">{doc.critical_flag_count}</td>
                </tr>
            </table>

            <h3 style="color: #031635; margin-top: 20px;">Top Critical Risks</h3>
            <table style="border-collapse: collapse; width: 100%; font-size: 13px;">
                <thead>
                    <tr style="background-color: #031635; color: white;">
                        <th style="border: 1px solid #031635; padding: 8px; text-align: left; width: 40px;">No.</th>
                        <th style="border: 1px solid #031635; padding: 8px; text-align: left; width: 200px;">Risk Headline</th>
                        <th style="border: 1px solid #031635; padding: 8px; text-align: left;">Extracted Contract Clause (Truncated)</th>
                        <th style="border: 1px solid #031635; padding: 8px; text-align: left; width: 250px;">AI Recommendation</th>
                    </tr>
                </thead>
                <tbody>
                    {table_rows}
                </tbody>
            </table>

            <p style="font-size: 12px; color: #777; margin-top: 30px; border-top: 1px solid #eee; padding-top: 8px;">
                LexDocx Due Diligence Automated Notifications System
            </p>
        </body>
    </html>
    """

    for email in recipient_emails:
        await notification_service._send_email(email, subject, html_body)


# ─── NumberedCanvas for PDF Reports ───
class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_decorations(self, page_count):
        if self._pageNumber == 1:
            # Skip header/footer on cover page
            return
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(HexColor("#64748b"))
        
        # Header (Letterhead on every page)
        self.drawString(54, 750, "LEXDOCX LEGAL PARTNERS")
        self.drawRightString(558, 750, "M&A Due Diligence Report")
        self.setStrokeColor(HexColor("#cbd5e1"))
        self.setLineWidth(0.5)
        self.line(54, 742, 558, 742)
        
        # Footer
        footer_text = f"CONFIDENTIAL — LEXDOCX | Firm: LexDocx Partners | Date: {datetime.utcnow().strftime('%Y-%m-%d')}"
        self.drawString(54, 36, footer_text)
        self.drawRightString(558, 36, f"Page {self._pageNumber} of {page_count}")
        self.line(54, 48, 558, 48)
        
        self.restoreState()


# ─── Section Extractor Helper ───
def extract_section_by_title(md_text: str, title: str) -> str:
    escaped_title = re.escape(title)
    # Check for exact matches first
    pattern = rf"^(#+)\s*({escaped_title})\s*$"
    match = re.search(pattern, md_text, re.MULTILINE | re.IGNORECASE)
    if not match:
        # Substring heading match
        pattern = rf"^(#+)\s*.*({escaped_title}).*$"
        match = re.search(pattern, md_text, re.MULTILINE | re.IGNORECASE)
        
    if not match:
        return ""
        
    header_hashes = match.group(1)
    level = len(header_hashes)
    remaining_text = md_text[match.end():]
    
    # Find next header of same or higher level (<= hashes count)
    next_header_pattern = rf"^(#{{1,{level}}})\s"
    next_header_match = re.search(next_header_pattern, remaining_text, re.MULTILINE)
    
    if next_header_match:
        content = remaining_text[:next_header_match.start()]
    else:
        content = remaining_text
        
    return match.group(0) + "\n" + content.strip()


# ─── AI Service 1: Compare Clauses ───
async def compare_clauses(project_id: uuid.UUID, doc_a_id: uuid.UUID, doc_b_id: uuid.UUID, clause_title: str):
    from models.clm import async_session
    from models.diligence import DiligenceDocument, ClauseComparison, RiskDelta
    
    async with async_session() as session:
        doc_a = (await session.execute(select(DiligenceDocument).where(DiligenceDocument.id == doc_a_id))).scalar_one()
        doc_b = (await session.execute(select(DiligenceDocument).where(DiligenceDocument.id == doc_b_id))).scalar_one()
        
        md_a = await ensure_markdown_text(doc_a, session)
        md_b = await ensure_markdown_text(doc_b, session)
            
        text_a = extract_section_by_title(md_a, clause_title) or md_a[:5000]
        text_b = extract_section_by_title(md_b, clause_title) or md_b[:5000]
        
        system_prompt = (
            "You are an M&A contract comparison specialist. "
            "Compare these two clause texts. Return JSON:\n"
            "{\n"
            "  \"similarity_score\": float 0-1,\n"
            "  \"deviation_summary\": \"what materially differs\",\n"
            "  \"risk_delta\": \"Escalated|Neutral|Improved\",\n"
            "  \"key_differences\": [\"point1\",\"point2\",...],\n"
            "  \"recommended_action\": \"single sentence\"\n"
            "}"
        )
        user_content = f"CLAUSE FROM DOC A:\n{text_a}\n\nCLAUSE FROM DOC B:\n{text_b}"
        
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=2048
        )
        
        parsed = json.loads(response.choices[0].message.content)
        
        delta = parsed.get("risk_delta", "Neutral")
        if delta not in ("Escalated", "Neutral", "Improved"):
            delta = "Neutral"
            
        comparison = ClauseComparison(
            id=uuid.uuid4(),
            project_id=project_id,
            clause_title=clause_title,
            document_a_id=doc_a_id,
            document_b_id=doc_b_id,
            text_a=text_a,
            text_b=text_b,
            similarity_score=float(parsed.get("similarity_score", 0.5)),
            deviation_summary=parsed.get("deviation_summary", ""),
            risk_delta=RiskDelta(delta),
            created_at=datetime.utcnow()
        )
        session.add(comparison)
        await session.commit()
        
        stmt = select(ClauseComparison).where(ClauseComparison.id == comparison.id)
        res = await session.execute(stmt)
        return res.scalar_one()


# ─── AI Service 2: Match Reports ───
def split_markdown_into_sections(md_text: str) -> list[dict]:
    lines = md_text.splitlines()
    sections = []
    current_heading = "Introduction"
    current_lines = []
    
    for line in lines:
        match = re.match(r"^(##|###)\s+(.+)$", line)
        if match:
            if current_lines:
                sections.append({
                    "heading": current_heading,
                    "content": "\n".join(current_lines).strip()
                })
            current_heading = match.group(2).strip()
            current_lines = [line]
        else:
            current_lines.append(line)
            
    if current_lines:
        sections.append({
            "heading": current_heading,
            "content": "\n".join(current_lines).strip()
        })
        
    return [s for s in sections if s["content"]]

def find_best_matches(sections_a, sections_b):
    pairs = []
    def word_set(s):
        return set(re.findall(r"\w+", s.lower()))
        
    for sa in sections_a:
        set_a = word_set(sa["heading"])
        best_sb = None
        best_score = -1.0
        for sb in sections_b:
            set_b = word_set(sb["heading"])
            intersection = len(set_a.intersection(set_b))
            union = len(set_a.union(set_b))
            score = intersection / union if union > 0 else 0.0
            if score > best_score:
                best_score = score
                best_sb = sb
        if best_sb:
            pairs.append((sa, best_sb))
    return pairs

async def compare_section_pair(sec_a, sec_b):
    system_prompt = (
        "Compare these two contract sections. Return JSON:\n"
        "{\n"
        "  \"match_type\": \"Duplicate|PartialOverlap|Contradiction|Complementary\",\n"
        "  \"score\": float 0-1,\n"
        "  \"contradiction_detail\": \"string or null\"\n"
        "}"
    )
    user_content = (
        f"SECTION A (Heading: {sec_a['heading']}):\n{sec_a['content']}\n\n"
        f"SECTION B (Heading: {sec_b['heading']}):\n{sec_b['content']}"
    )
    try:
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=1024
        )
        parsed = json.loads(response.choices[0].message.content)
        return {
            "section_a": sec_a["heading"],
            "section_b": sec_b["heading"],
            "match_type": parsed.get("match_type", "Complementary"),
            "score": float(parsed.get("score", 0.5)),
            "contradiction_detail": parsed.get("contradiction_detail")
        }
    except Exception as e:
        logger.error(f"Error comparing section pair: {e}")
        return {
            "section_a": sec_a["heading"],
            "section_b": sec_b["heading"],
            "match_type": "Complementary",
            "score": 0.5,
            "contradiction_detail": None
        }

async def match_reports(project_id: uuid.UUID, doc_a_id: uuid.UUID, doc_b_id: uuid.UUID):
    from models.clm import async_session
    from models.diligence import DiligenceDocument, ReportMatch, MatchType
    
    async with async_session() as session:
        doc_a = (await session.execute(select(DiligenceDocument).where(DiligenceDocument.id == doc_a_id))).scalar_one()
        doc_b = (await session.execute(select(DiligenceDocument).where(DiligenceDocument.id == doc_b_id))).scalar_one()
        
        md_a = await ensure_markdown_text(doc_a, session)
        md_b = await ensure_markdown_text(doc_b, session)
            
        sections_a = split_markdown_into_sections(md_a)
        sections_b = split_markdown_into_sections(md_b)
        
        if not sections_a:
            sections_a = [{"heading": "Full Document", "content": md_a}]
        if not sections_b:
            sections_b = [{"heading": "Full Document", "content": md_b}]
            
        pairs = find_best_matches(sections_a, sections_b)
        unique_pairs = []
        seen = set()
        for sa, sb in pairs:
            key = (sa["heading"], sb["heading"])
            if key not in seen:
                seen.add(key)
                unique_pairs.append((sa, sb))
                
        if not unique_pairs:
            unique_pairs = [(sections_a[0], sections_b[0])]
            
        results = await asyncio.gather(*[compare_section_pair(sa, sb) for sa, sb in unique_pairs])
        
        if results:
            overall_match_score = sum(r["score"] for r in results) / len(results)
        else:
            overall_match_score = 0.0
            
        contradictions = [r["contradiction_detail"] for r in results if r["match_type"] == "Contradiction" and r["contradiction_detail"]]
        contradiction_summary = "; ".join(contradictions) if contradictions else None
        
        if contradictions:
            overall_type = "Contradiction"
        elif overall_match_score > 0.9:
            overall_type = "Duplicate"
        elif overall_match_score > 0.5:
            overall_type = "PartialOverlap"
        else:
            overall_type = "Complementary"
            
        report_match = ReportMatch(
            id=uuid.uuid4(),
            project_id=project_id,
            source_document_id=doc_a_id,
            target_document_id=doc_b_id,
            match_type=MatchType(overall_type),
            matched_sections=results,
            contradiction_summary=contradiction_summary,
            overall_match_score=overall_match_score,
            created_at=datetime.utcnow()
        )
        session.add(report_match)
        await session.commit()
        
        stmt = select(ReportMatch).where(ReportMatch.id == report_match.id)
        res = await session.execute(stmt)
        return res.scalar_one()


@groq_retry(max_attempts=4, base_delay=2.0)
async def extract_invoice(document_id: uuid.UUID):
    from models.clm import async_session
    from models.diligence import DiligenceDocument, Invoice, PaymentStatus
    
    async with async_session() as session:
        doc = (await session.execute(select(DiligenceDocument).where(DiligenceDocument.id == document_id))).scalar_one()
        
        md_text = await ensure_markdown_text(doc, session)
            
        system_prompt = (
            "Extract all invoices found in the text. Return a JSON object containing a list of invoices under the 'invoices' key:\n"
            "{\n"
            "  \"invoices\": [\n"
            "    {\n"
            "      \"invoice_number\": str,\n"
            "      \"vendor_name\": str,\n"
            "      \"invoice_date\": \"YYYY-MM-DD\",\n"
            "      \"due_date\": \"YYYY-MM-DD or null\",\n"
            "      \"currency\": str,\n"
            "      \"total_amount\": float,\n"
            "      \"tax_amount\": float or null,\n"
            "      \"line_items\": [\n"
            "        {\"description\": str, \"qty\": float, \"unit_price\": float, \"total\": float}\n"
            "      ]\n"
            "    }\n"
            "  ]\n"
            "}"
        )
        
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": md_text}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=4096
        )
        
        content = response.choices[0].message.content
        try:
            parsed = json.loads(content)
        except Exception as e:
            logger.warning(f"Failed to parse invoice json: {e}, retrying with correction...")
            correction_response = await groq_client.chat.completions.create(
                model=MODEL,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": md_text},
                    {"role": "assistant", "content": content},
                    {"role": "user", "content": f"The response was not valid JSON: {str(e)}. Correct it and return valid JSON matching schema."}
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
                max_tokens=4096
            )
            parsed = json.loads(correction_response.choices[0].message.content)

        # Handle different response wrappers to extract a list of invoices
        invoices_list = []
        if isinstance(parsed, list):
            invoices_list = parsed
        elif isinstance(parsed, dict):
            if "invoices" in parsed:
                inv_val = parsed["invoices"]
                if isinstance(inv_val, list):
                    invoices_list = inv_val
                elif isinstance(inv_val, dict):
                    invoices_list = [inv_val]
            elif "invoice" in parsed:
                inv_val = parsed["invoice"]
                if isinstance(inv_val, list):
                    invoices_list = inv_val
                elif isinstance(inv_val, dict):
                    invoices_list = [inv_val]
            else:
                # Fallback to checking if it is a single invoice dict
                if any(k in parsed for k in ("invoice_number", "vendor_name", "total_amount", "invoice_date")):
                    invoices_list = [parsed]

        def parse_date(date_str):
            if not date_str or str(date_str).lower() in ('null', 'none', ''):
                return None
            date_str = str(date_str).strip().strip('"').strip("'")
            for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%d/%m/%Y", "%m/%d/%Y"):
                try:
                    return datetime.strptime(date_str, fmt).date()
                except ValueError:
                    continue
            return None

        saved_invoices = []
        for parsed_inv in invoices_list:
            inv_date = parse_date(get_value(parsed_inv, ["invoice_date", "date", "inv_date", "billing_date"])) or datetime.utcnow().date()
            due_dt = parse_date(get_value(parsed_inv, ["due_date", "due", "payment_due", "pay_by"]))
            
            total_amount = clean_float(get_value(parsed_inv, ["total_amount", "total", "amount", "grand_total", "invoice_total", "total_due"])) or 0.0
            tax_amount = clean_float(get_value(parsed_inv, ["tax_amount", "tax", "tax_total", "gst", "vat"]))
            
            inv_num = get_value(parsed_inv, ["invoice_number", "invoice_num", "invoice_no", "invoice", "number", "inv_num", "inv_no"])
            vendor = get_value(parsed_inv, ["vendor_name", "vendor", "vendorName", "supplier", "supplier_name", "company", "biller"])
            currency = get_value(parsed_inv, ["currency", "curr"])
            line_items = get_value(parsed_inv, ["line_items", "items", "details"])
            
            invoice = Invoice(
                id=uuid.uuid4(),
                project_id=doc.project_id,
                document_id=document_id,
                invoice_number=str(inv_num) if inv_num is not None else "UNKNOWN",
                vendor_name=str(vendor) if vendor is not None else "UNKNOWN",
                invoice_date=inv_date,
                due_date=due_dt,
                currency=str(currency) if currency is not None else "INR",
                total_amount=total_amount,
                tax_amount=tax_amount,
                line_items=line_items if isinstance(line_items, list) else [],
                payment_status=PaymentStatus.Unpaid,
                extracted_at=datetime.utcnow()
            )
            session.add(invoice)
            saved_invoices.append(invoice)
            
        if not saved_invoices:
            # Fallback if no invoices were parsed
            fallback_invoice = Invoice(
                id=uuid.uuid4(),
                project_id=doc.project_id,
                document_id=document_id,
                invoice_number="UNKNOWN",
                vendor_name="UNKNOWN",
                invoice_date=datetime.utcnow().date(),
                due_date=None,
                currency="INR",
                total_amount=0.0,
                tax_amount=None,
                line_items=[],
                payment_status=PaymentStatus.Unpaid,
                extracted_at=datetime.utcnow()
            )
            session.add(fallback_invoice)
            saved_invoices.append(fallback_invoice)

        await session.commit()
        return saved_invoices


# ─── AI Service 4: Extract Bank Statement ───
@groq_retry(max_attempts=4, base_delay=2.0)
async def extract_bank_statement(document_id: uuid.UUID):
    from models.clm import async_session
    from models.diligence import DiligenceDocument, BankTransaction, ReconciliationStatus
    
    async with async_session() as session:
        doc = (await session.execute(select(DiligenceDocument).where(DiligenceDocument.id == document_id))).scalar_one()
        
        md_text = await ensure_markdown_text(doc, session)
            
        system_prompt = (
            "Extract all bank transactions. Return JSON only:\n"
            "{\n"
            "  \"transactions\": [\n"
            "    {\n"
            "      \"transaction_date\": \"YYYY-MM-DD\",\n"
            "      \"value_date\": \"YYYY-MM-DD or null\",\n"
            "      \"description\": str,\n"
            "      \"debit\": float or null,\n"
            "      \"credit\": float or null,\n"
            "      \"balance\": float or null,\n"
            "      \"reference_number\": str or null\n"
            "    }\n"
            "  ]\n"
            "}"
        )
        
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": md_text}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=4096
        )
        
        content = response.choices[0].message.content
        try:
            parsed = json.loads(content)
        except Exception as e:
            logger.warning(f"Failed to parse bank statement json: {e}, retrying with correction...")
            correction_response = await groq_client.chat.completions.create(
                model=MODEL,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": md_text},
                    {"role": "assistant", "content": content},
                    {"role": "user", "content": f"The response was not valid JSON: {str(e)}. Correct it and return valid JSON matching schema."}
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
                max_tokens=4096
            )
            parsed = json.loads(correction_response.choices[0].message.content)

        # Handle different response wrappers
        if isinstance(parsed, list):
            transactions_data = parsed
        elif isinstance(parsed, dict):
            transactions_data = parsed.get("transactions", [])
            if not transactions_data and "transaction" in parsed:
                transactions_data = parsed["transaction"]
                if not isinstance(transactions_data, list):
                    transactions_data = [transactions_data]
        else:
            transactions_data = []

        def parse_date(date_str):
            if not date_str or str(date_str).lower() in ('null', 'none', ''):
                return None
            date_str = str(date_str).strip().strip('"').strip("'")
            for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%d/%m/%Y", "%m/%d/%Y"):
                try:
                    return datetime.strptime(date_str, fmt).date()
                except ValueError:
                    continue
            return None
                
        transactions = []
        for item in transactions_data:
            if not isinstance(item, dict):
                continue
            tx_date = parse_date(get_value(item, ["transaction_date", "date", "tx_date"])) or datetime.utcnow().date()
            val_date = parse_date(get_value(item, ["value_date", "val_date"]))
            
            debit = clean_float(get_value(item, ["debit", "dr", "withdrawal", "amount_debit"]))
            credit = clean_float(get_value(item, ["credit", "cr", "deposit", "amount_credit"]))
            balance = clean_float(get_value(item, ["balance", "bal", "amount_balance"]))
            desc = get_value(item, ["description", "desc", "particulars", "details"], "")
            ref_num = get_value(item, ["reference_number", "ref_num", "reference", "ref", "ref_no", "cheque_no"])
            
            tx = BankTransaction(
                id=uuid.uuid4(),
                project_id=doc.project_id,
                document_id=document_id,
                transaction_date=tx_date,
                value_date=val_date,
                description=str(desc),
                debit=debit,
                credit=credit,
                balance=balance,
                reference_number=str(ref_num) if ref_num is not None else None,
                matched_invoice_id=None,
                reconciliation_status=ReconciliationStatus.Unmatched,
                extracted_at=datetime.utcnow()
            )
            session.add(tx)
            transactions.append(tx)
            
        await session.commit()
        return transactions


# ─── AI Service 5: Reconcile Invoices with Bank Statement ───
def check_reference_overlap(inv_num: str, ref_num: str, desc: str) -> bool:
    if not inv_num:
        return False
    inv_num_clean = re.sub(r'\W+', '', inv_num).lower()
    if not inv_num_clean:
        return False
        
    ref_num_clean = re.sub(r'\W+', '', ref_num or '').lower()
    desc_clean = re.sub(r'\W+', '', desc or '').lower()
    
    # 1. Check exact clean substring match
    if inv_num_clean in ref_num_clean or inv_num_clean in desc_clean:
        return True
        
    # 2. Check if the description or reference contains the invoice number as-is
    inv_num_lower = inv_num.lower()
    if (ref_num and inv_num_lower in ref_num.lower()) or (desc and inv_num_lower in desc.lower()):
        return True
        
    # 3. Check individual components of the invoice number (excluding short or very common words)
    parts = [p for p in re.split(r'\W+', inv_num) if len(p) >= 3]
    common_words = {'inv', 'invoice', 'num', 'no', 'number', 'for'}
    important_parts = [p.lower() for p in parts if p.lower() not in common_words]
    
    if important_parts:
        for part in important_parts:
            if (ref_num and part in ref_num.lower()) or (desc and part in desc.lower()):
                return True
                
    return False

async def reconcile_invoices_with_bank(project_id: uuid.UUID):
    from models.clm import async_session
    from models.diligence import Invoice, BankTransaction, ReconciliationReport, PaymentStatus, ReconciliationStatus
    
    async with async_session() as session:
        invoices_res = await session.execute(select(Invoice).where(Invoice.project_id == project_id))
        invoices = invoices_res.scalars().all()
        
        txs_res = await session.execute(select(BankTransaction).where(BankTransaction.project_id == project_id))
        transactions = txs_res.scalars().all()
        
        from models.clm import User
        admin_res = await session.execute(select(User).where(User.role.in_(["ADMIN", "Admin"])))
        admin = admin_res.scalars().first()
        generated_by_id = admin.id if admin else "a1"
        
        matched_pairs = []
        matched_invoice_ids = set()
        matched_tx_ids = set()
        
        # 1. Exact matches
        for inv in invoices:
            for tx in transactions:
                if tx.id in matched_tx_ids:
                    continue
                tx_amount = float(tx.credit) if tx.credit is not None else (float(tx.debit) if tx.debit is not None else 0.0)
                if tx_amount <= 0:
                    continue
                date_diff = abs((inv.invoice_date - tx.transaction_date).days)
                if date_diff <= 5 and abs(float(inv.total_amount) - tx_amount) < 0.01:
                    if check_reference_overlap(inv.invoice_number, tx.reference_number or "", tx.description or ""):
                        matched_pairs.append({
                            "invoice_id": str(inv.id),
                            "invoice_number": inv.invoice_number,
                            "vendor_name": inv.vendor_name,
                            "total_amount": float(inv.total_amount),
                            "transaction_id": str(tx.id),
                            "transaction_date": tx.transaction_date.isoformat(),
                            "status": "Matched",
                            "confidence": 1.0,
                            "variance": 0.0
                        })
                        matched_invoice_ids.add(inv.id)
                        matched_tx_ids.add(tx.id)
                        
                        tx.reconciliation_status = ReconciliationStatus.Matched
                        tx.matched_invoice_id = inv.id
                        inv.payment_status = PaymentStatus.Paid
                        break
                        
        # 2. Amount-only matches
        for inv in invoices:
            if inv.id in matched_invoice_ids:
                continue
            for tx in transactions:
                if tx.id in matched_tx_ids:
                    continue
                tx_amount = float(tx.credit) if tx.credit is not None else (float(tx.debit) if tx.debit is not None else 0.0)
                if tx_amount <= 0:
                    continue
                date_diff = abs((inv.invoice_date - tx.transaction_date).days)
                if date_diff <= 15 and abs(float(inv.total_amount) - tx_amount) < 0.01:
                    matched_pairs.append({
                        "invoice_id": str(inv.id),
                        "invoice_number": inv.invoice_number,
                        "vendor_name": inv.vendor_name,
                        "total_amount": float(inv.total_amount),
                        "transaction_id": str(tx.id),
                        "transaction_date": tx.transaction_date.isoformat(),
                        "status": "PartialMatch",
                        "confidence": 0.75,
                        "variance": 0.0
                    })
                    matched_invoice_ids.add(inv.id)
                    matched_tx_ids.add(tx.id)
                    
                    tx.reconciliation_status = ReconciliationStatus.PartialMatch
                    tx.matched_invoice_id = inv.id
                    inv.payment_status = PaymentStatus.PartiallyPaid
                    break
                    
        # 3. Fuzzy matches
        for inv in invoices:
            if inv.id in matched_invoice_ids:
                continue
            for tx in transactions:
                if tx.id in matched_tx_ids:
                    continue
                tx_amount = float(tx.credit) if tx.credit is not None else (float(tx.debit) if tx.debit is not None else 0.0)
                if tx_amount <= 0:
                    continue
                date_diff = abs((inv.invoice_date - tx.transaction_date).days)
                if date_diff <= 30:
                    total = float(inv.total_amount)
                    if total > 0:
                        diff_pct = abs(total - tx_amount) / total
                        if diff_pct < 0.02:
                            matched_pairs.append({
                                "invoice_id": str(inv.id),
                                "invoice_number": inv.invoice_number,
                                "vendor_name": inv.vendor_name,
                                "total_amount": total,
                                "transaction_id": str(tx.id),
                                "transaction_date": tx.transaction_date.isoformat(),
                                "status": "PartialMatch",
                                "confidence": 0.60,
                                "variance": total - tx_amount
                            })
                            matched_invoice_ids.add(inv.id)
                            matched_tx_ids.add(tx.id)
                            
                            tx.reconciliation_status = ReconciliationStatus.PartialMatch
                            tx.matched_invoice_id = inv.id
                            inv.payment_status = PaymentStatus.PartiallyPaid
                            break
                            
        for inv in invoices:
            if inv.id not in matched_invoice_ids:
                inv.payment_status = PaymentStatus.Unpaid
        for tx in transactions:
            if tx.id not in matched_tx_ids:
                tx.reconciliation_status = ReconciliationStatus.Unmatched
                
        total_invoiced = sum(float(inv.total_amount) for inv in invoices)
        total_banked = sum(float(tx.credit) if tx.credit is not None else float(tx.debit or 0.0) for tx in transactions)
        variance = total_invoiced - total_banked
        
        unmatched_invoice_count = len(invoices) - len(matched_invoice_ids)
        unmatched_transaction_count = len(transactions) - len(matched_tx_ids)
        disputed_count = sum(1 for tx in transactions if tx.reconciliation_status == ReconciliationStatus.Disputed)
        
        recon_summary_text = (
            f"Total Invoices: {len(invoices)} (Total Value: INR {total_invoiced:.2f})\n"
            f"Total Transactions: {len(transactions)} (Total Money In: INR {total_banked:.2f})\n"
            f"Matched Pairs: {len(matched_pairs)}\n"
            f"Unmatched Invoices: {unmatched_invoice_count}\n"
            f"Unmatched Transactions: {unmatched_transaction_count}\n"
            f"Net Variance: INR {variance:.2f}\n\n"
            "Suspicious Unmatched Transactions:\n"
        )
        for tx in transactions:
            if tx.id not in matched_tx_ids and tx.credit and tx.credit > 100000:
                recon_summary_text += f"- Date: {tx.transaction_date}, Desc: {tx.description}, Amount: {tx.credit:.2f}, Ref: {tx.reference_number}\n"
                
        try:
            response = await groq_client.chat.completions.create(
                model=MODEL,
                messages=[
                    {"role": "system", "content": "Summarize this reconciliation for a senior partner. Flag any suspicious unmatched transactions > ₹1,00,000. Return JSON: {\"narrative\": \"string\", \"red_flags\": [\"string\"]}"},
                    {"role": "user", "content": recon_summary_text}
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
                max_tokens=1024
            )
            narrative_data = json.loads(response.choices[0].message.content)
        except Exception as e:
            logger.error(f"Error in Groq narrative for reconciliation: {e}")
            narrative_data = {
                "narrative": "Reconciliation narrative could not be generated.",
                "red_flags": []
            }
            
        summary_json = {
            "narrative": narrative_data.get("narrative", ""),
            "red_flags": narrative_data.get("red_flags", []),
            "matched_pairs": matched_pairs,
            "unmatched_invoices": [
                {
                    "invoice_id": str(inv.id),
                    "invoice_number": inv.invoice_number,
                    "vendor_name": inv.vendor_name,
                    "total_amount": float(inv.total_amount),
                    "date": inv.invoice_date.isoformat()
                } for inv in invoices if inv.id not in matched_invoice_ids
            ],
            "unmatched_transactions": [
                {
                    "transaction_id": str(tx.id),
                    "date": tx.transaction_date.isoformat(),
                    "description": tx.description,
                    "amount": float(tx.credit or tx.debit or 0.0)
                } for tx in transactions if tx.id not in matched_tx_ids
            ]
        }
        
        ledger_list = []
        for pair in matched_pairs:
            inv = next(x for x in invoices if str(x.id) == pair["invoice_id"])
            tx = next(x for x in transactions if str(x.id) == pair["transaction_id"])
            ledger_list.append({
                "invoice_number": inv.invoice_number,
                "vendor_name": inv.vendor_name,
                "amount": float(inv.total_amount),
                "status": pair["status"],
                "notes": f"Matched with transaction on {tx.transaction_date.strftime('%Y-%m-%d')}: {tx.description[:40]}"
            })
            
        for inv in invoices:
            if inv.id not in matched_invoice_ids:
                ledger_list.append({
                    "invoice_number": inv.invoice_number,
                    "vendor_name": inv.vendor_name,
                    "amount": float(inv.total_amount),
                    "status": "Unmatched",
                    "notes": "No matching bank transaction found."
                })
                
        for tx in transactions:
            if tx.id not in matched_tx_ids:
                ledger_list.append({
                    "invoice_number": "N/A",
                    "vendor_name": "N/A",
                    "amount": float(tx.credit or tx.debit or 0.0),
                    "status": "Unmatched",
                    "notes": f"Bank transaction on {tx.transaction_date.strftime('%Y-%m-%d')}: {tx.description[:40]}"
                })
                
        report = ReconciliationReport(
            id=uuid.uuid4(),
            project_id=project_id,
            generated_at=datetime.utcnow(),
            generated_by=generated_by_id,
            total_invoices=len(invoices),
            total_transactions=len(transactions),
            matched_count=len(matched_pairs),
            unmatched_invoice_count=unmatched_invoice_count,
            unmatched_transaction_count=unmatched_transaction_count,
            disputed_count=disputed_count,
            total_invoiced=Decimal(str(round(total_invoiced, 2))),
            total_banked=Decimal(str(round(total_banked, 2))),
            variance=Decimal(str(round(variance, 2))),
            summary_json=ledger_list,
            pdf_path=None
        )
        session.add(report)
        await session.commit()
        
        media_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "media"))
        project_media_dir = os.path.join(media_root, "diligence", str(project_id))
        os.makedirs(project_media_dir, exist_ok=True)
        
        pdf_filename = f"reconciliation_{report.id}.pdf"
        pdf_path = os.path.join(project_media_dir, pdf_filename)
        
        story = []
        styles = getSampleStyleSheet()
        
        title_style = ParagraphStyle(
            'ReportTitle', parent=styles['Heading1'], fontSize=20, textColor=HexColor("#0f172a"), spaceAfter=15
        )
        h2_style = ParagraphStyle(
            'SectionHeader', parent=styles['Heading2'], fontSize=14, textColor=HexColor("#1e293b"), spaceBefore=12, spaceAfter=8
        )
        body_style = ParagraphStyle(
            'ReportBody', parent=styles['Normal'], fontSize=10, leading=14, textColor=HexColor("#334155")
        )
        cell_style = ParagraphStyle(
            'TableCell', parent=styles['Normal'], fontSize=8, leading=10, textColor=HexColor("#334155")
        )
        
        story.append(Paragraph("LexDocx Due Diligence: Reconciliation Report", title_style))
        story.append(Paragraph(f"Date Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')}", body_style))
        story.append(Spacer(1, 15))
        
        story.append(Paragraph("Executive Narrative", h2_style))
        story.append(Paragraph(summary_json["narrative"], body_style))
        story.append(Spacer(1, 10))
        
        if summary_json["red_flags"]:
            story.append(Paragraph("Red Flags / Discrepancies Flagged by AI", h2_style))
            for flag in summary_json["red_flags"]:
                story.append(Paragraph(f"🚨 {flag}", body_style))
            story.append(Spacer(1, 10))
            
        story.append(Paragraph("Reconciliation Summary Statistics", h2_style))
        stats_data = [
            ["Metric", "Value"],
            ["Total Invoiced", f"INR {total_invoiced:,.2f}"],
            ["Total Banked (Money In)", f"INR {total_banked:,.2f}"],
            ["Variance", f"INR {variance:,.2f}"],
            ["Total Invoices", str(len(invoices))],
            ["Total Bank Transactions", str(len(transactions))],
            ["Matched Counts", str(len(matched_pairs))],
            ["Unmatched Invoices", str(unmatched_invoice_count)],
            ["Unmatched Transactions", str(unmatched_transaction_count)]
        ]
        t_stats = Table(stats_data, colWidths=[200, 200])
        t_stats.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), HexColor("#1e293b")),
            ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
            ('BOTTOMPADDING', (0,0), (-1,-1), 6),
            ('GRID', (0,0), (-1,-1), 0.5, HexColor("#cbd5e1")),
            ('BACKGROUND', (0,1), (-1,-1), HexColor("#f8fafc"))
        ]))
        story.append(t_stats)
        story.append(Spacer(1, 15))
        
        story.append(Paragraph("Reconciliation Ledger Details", h2_style))
        ledger_data = [
            ["Invoice No", "Vendor", "Inv Amount", "Matched Transaction", "Date", "Status", "Variance"]
        ]
        
        row_colors = []
        idx = 1
        
        for pair in matched_pairs:
            inv = next(x for x in invoices if str(x.id) == pair["invoice_id"])
            tx = next(x for x in transactions if str(x.id) == pair["transaction_id"])
            
            ledger_data.append([
                Paragraph(inv.invoice_number, cell_style),
                Paragraph(inv.vendor_name, cell_style),
                f"INR {float(inv.total_amount):,.2f}",
                Paragraph(tx.description[:40], cell_style),
                tx.transaction_date.strftime("%Y-%m-%d"),
                pair["status"],
                f"INR {pair['variance']:,.2f}"
            ])
            color = HexColor("#d1fae5") if pair["status"] == "Matched" else HexColor("#fef3c7")
            row_colors.append(('BACKGROUND', (0, idx), (-1, idx), color))
            idx += 1
            
        for inv in invoices:
            if inv.id not in matched_invoice_ids:
                ledger_data.append([
                    Paragraph(inv.invoice_number, cell_style),
                    Paragraph(inv.vendor_name, cell_style),
                    f"INR {float(inv.total_amount):,.2f}",
                    "No match",
                    "-",
                    "Unmatched",
                    f"INR {float(inv.total_amount):,.2f}"
                ])
                row_colors.append(('BACKGROUND', (0, idx), (-1, idx), HexColor("#fee2e2")))
                idx += 1
                
        for tx in transactions:
            if tx.id not in matched_tx_ids:
                ledger_data.append([
                    "-",
                    "-",
                    "-",
                    Paragraph(tx.description[:40], cell_style),
                    tx.transaction_date.strftime("%Y-%m-%d"),
                    "Unmatched",
                    f"INR {float(tx.credit or 0.0):,.2f}"
                ])
                row_colors.append(('BACKGROUND', (0, idx), (-1, idx), HexColor("#fee2e2")))
                idx += 1
                
        t_ledger = Table(ledger_data, colWidths=[65, 75, 65, 120, 60, 60, 59])
        table_style_commands = [
            ('BACKGROUND', (0,0), (-1,0), HexColor("#0f172a")),
            ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
            ('BOTTOMPADDING', (0,0), (-1,-1), 4),
            ('TOPPADDING', (0,0), (-1,-1), 4),
            ('GRID', (0,0), (-1,-1), 0.5, HexColor("#94a3b8"))
        ] + row_colors
        
        t_ledger.setStyle(TableStyle(table_style_commands))
        story.append(t_ledger)
        
        build_pdf_file = lambda fname, st: SimpleDocTemplate(
            fname,
            pagesize=letter,
            leftMargin=54, rightMargin=54, topMargin=54, bottomMargin=54
        ).build(st, canvasmaker=NumberedCanvas)
        
        build_pdf_file(pdf_path, story)
        
        rel_pdf_path = f"/media/diligence/{project_id}/{pdf_filename}"
        report.pdf_path = rel_pdf_path
        await session.commit()
        
        stmt = select(ReconciliationReport).where(ReconciliationReport.id == report.id)
        res = await session.execute(stmt)
        return res.scalar_one()


# ─── AI Service 6: Generate Full Report ───
async def generate_full_report(project_id: uuid.UUID, report_type: str, requested_by_user_id: str):
    from models.clm import async_session, User, Matter
    from models.diligence import (
        DiligenceProject, DiligenceDocument, DiscoveredRiskItem, 
        ClauseComparison, ReportMatch, ReconciliationReport, 
        DiligenceChecklistItem, DiligenceReport, ReportType, ChecklistCategory
    )
    
    async with async_session() as session:
        project = (await session.execute(select(DiligenceProject).where(DiligenceProject.id == project_id))).scalar_one()
        matter = (await session.execute(select(Matter).where(Matter.id == project.matter_id))).scalar_one()
        
        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()
        
        doc_ids = [d.id for d in documents]
        if doc_ids:
            risks_res = await session.execute(select(DiscoveredRiskItem).where(DiscoveredRiskItem.document_id.in_(doc_ids)))
            risks = risks_res.scalars().all()
        else:
            risks = []
            
        comp_res = await session.execute(select(ClauseComparison).where(ClauseComparison.project_id == project_id))
        comparisons = comp_res.scalars().all()
        
        match_res = await session.execute(select(ReportMatch).where(ReportMatch.project_id == project_id))
        matches = match_res.scalars().all()
        
        recon_res = await session.execute(
            select(ReconciliationReport)
            .where(ReconciliationReport.project_id == project_id)
            .order_by(ReconciliationReport.generated_at.desc())
        )
        recon_report = recon_res.scalars().first()
        
        check_res = await session.execute(select(DiligenceChecklistItem).where(DiligenceChecklistItem.project_id == project_id))
        checklist_items = check_res.scalars().all()
        
        requester = (await session.execute(select(User).where(User.id == requested_by_user_id))).scalar_one()
        
        risk_summary_text = ""
        for r in risks:
            risk_summary_text += f"- Document: {r.document.filename if r.document else 'Unknown'}, Severity: {r.severity.value if hasattr(r.severity, 'value') else str(r.severity)}, Category: {r.category.value if hasattr(r.category, 'value') else str(r.category)}, Title: {r.title}, Rec: {r.ai_recommendation}\n"
            
        if not risk_summary_text:
            risk_summary_text = "No risks identified in the uploaded agreements."
            
        try:
            response = await groq_client.chat.completions.create(
                model=MODEL,
                messages=[
                    {"role": "system", "content": "You are a senior M&A due diligence partner. Summarize all document risks into exactly 3 professional paragraphs for a board-level reader. Write a cohesive executive narrative. Return raw paragraph text only; do not include markdown headers or JSON wrappers."},
                    {"role": "user", "content": f"List of project risks:\n{risk_summary_text}"}
                ],
                temperature=0.3,
                max_tokens=1024
            )
            exec_summary = response.choices[0].message.content.strip()
        except Exception as e:
            logger.error(f"Error generating executive summary: {e}")
            exec_summary = "Executive summary generation failed due to service interruption. Please refer directly to the Red Flag Register and Risk Ledger sections below for complete details of discovered liabilities."
            
        critical_count = sum(1 for r in risks if (r.severity.value if hasattr(r.severity, "value") else str(r.severity)) == "Critical")
        medium_count = sum(1 for r in risks if (r.severity.value if hasattr(r.severity, "value") else str(r.severity)) == "Medium")
        informational_count = sum(1 for r in risks if (r.severity.value if hasattr(r.severity, "value") else str(r.severity)) == "Informational")
        
        total_risks = len(risks)
        risk_score_snapshot = 0.0
        if total_risks > 0:
            risk_score_snapshot = (critical_count * 3.0 + medium_count * 1.0) / total_risks
            if risk_score_snapshot > 10.0:
                risk_score_snapshot = 10.0
                
        # ─── BUILD MARKDOWN ───
        md_lines = []
        
        if report_type in ("Full", "Executive", "Reconciliation"):
            md_lines.append("# DUE DILIGENCE REPORT")
            md_lines.append(f"**PROJECT TITLE:** {project.title}")
            md_lines.append(f"**CASE MATTER:** {matter.name} (Ref: {matter.caseNumber})")
            md_lines.append(f"**DATE GENERATED:** {datetime.utcnow().strftime('%Y-%m-%d')}")
            md_lines.append(f"**GENERATED BY:** {requester.firstName} {requester.lastName}")
            md_lines.append(f"**FIRM:** LexDocx Partners")
            md_lines.append("\n---\n")
            
        if report_type in ("Full", "Executive"):
            md_lines.append("## Executive Summary\n")
            md_lines.append(exec_summary)
            md_lines.append("\n---\n")
            
        if report_type in ("Full", "Executive", "RiskOnly"):
            md_lines.append("## Risk Score Overview\n")
            md_lines.append(f"- **Aggregate Risk Score:** {risk_score_snapshot:.1f} / 10.0")
            md_lines.append(f"- **Critical Risk Flags:** {critical_count}")
            md_lines.append(f"- **Medium Risk Flags:** {medium_count}")
            md_lines.append(f"- **Informational Flags:** {informational_count}")
            md_lines.append("\n---\n")
            
        if report_type in ("Full", "Executive", "RiskOnly"):
            md_lines.append("## Red Flag Register\n")
            md_lines.append("| No. | Category | Headline | Document | Recommendation |")
            md_lines.append("|---|---|---|---|---|")
            criticals = [r for r in risks if (r.severity.value if hasattr(r.severity, "value") else str(r.severity)) == "Critical"]
            for idx, r in enumerate(criticals):
                doc_name = r.document.filename if r.document else "Unknown"
                cat_label = r.category.value if hasattr(r.category, "value") else str(r.category)
                md_lines.append(f"| {idx+1} | {cat_label} | {r.title} | {doc_name} | {r.ai_recommendation} |")
            md_lines.append("\n---\n")
            
        if report_type in ("Full", "RiskOnly"):
            md_lines.append("## Full Risk Ledger\n")
            cats = set(r.category for r in risks)
            for cat in sorted(list(cats), key=lambda x: str(x)):
                cat_label = cat.value if hasattr(cat, "value") else str(cat)
                md_lines.append(f"### Category: {cat_label}\n")
                cat_risks = [r for r in risks if r.category == cat]
                for r in cat_risks:
                    doc_name = r.document.filename if r.document else "Unknown"
                    sev_label = r.severity.value if hasattr(r.severity, "value") else str(r.severity)
                    md_lines.append(f"#### [{sev_label}] {r.title}")
                    md_lines.append(f"- **Document:** {doc_name}")
                    md_lines.append(f"- **Page:** {r.page_number or 'N/A'}")
                    md_lines.append(f"- **Extracted Clause:** `{r.extracted_text}`")
                    md_lines.append(f"- **Recommendation:** {r.ai_recommendation}\n")
            md_lines.append("\n---\n")
            
        if report_type in ("Full",):
            md_lines.append("## Clause Comparison Matrix\n")
            for comp in comparisons:
                doc_a_name = comp.document_a.filename if comp.document_a else "Doc A"
                doc_b_name = comp.document_b.filename if comp.document_b else "Doc B"
                delta_label = comp.risk_delta.value if hasattr(comp.risk_delta, "value") else str(comp.risk_delta)
                md_lines.append(f"### Clause: {comp.clause_title}")
                md_lines.append(f"- **Doc A ({doc_a_name}):** {comp.text_a[:200]}...")
                md_lines.append(f"- **Doc B ({doc_b_name}):** {comp.text_b[:200]}...")
                md_lines.append(f"- **Similarity Score:** {comp.similarity_score:.2f}")
                md_lines.append(f"- **Risk Delta:** {delta_label}")
                md_lines.append(f"- **Deviation Summary:** {comp.deviation_summary}\n")
            md_lines.append("\n---\n")
            
        if report_type in ("Full",):
            md_lines.append("## Document Cross-Match Analysis\n")
            for match in matches:
                doc_src = match.source_document.filename if match.source_document else "Source"
                doc_tgt = match.target_document.filename if match.target_document else "Target"
                m_type = match.match_type.value if hasattr(match.match_type, "value") else str(match.match_type)
                md_lines.append(f"### {doc_src} vs {doc_tgt}")
                md_lines.append(f"- **Match Type:** {m_type}")
                md_lines.append(f"- **Overall Match Score:** {match.overall_match_score:.2f}")
                if match.contradiction_summary:
                    md_lines.append(f"- **Contradictions Flagged:** {match.contradiction_summary}")
                md_lines.append("\n")
            md_lines.append("\n---\n")
            
        if report_type in ("Full", "Reconciliation"):
            md_lines.append("## Financial Reconciliation\n")
            if recon_report:
                md_lines.append(recon_report.summary_json.get("narrative", ""))
                md_lines.append(f"\n- **Total Invoiced:** INR {float(recon_report.total_invoiced):,.2f}")
                md_lines.append(f"- **Total Banked:** INR {float(recon_report.total_banked):,.2f}")
                md_lines.append(f"- **Net Variance:** INR {float(recon_report.variance):,.2f}\n")
            else:
                md_lines.append("No financial reconciliation data generated for this project.")
            md_lines.append("\n---\n")
            
        if report_type in ("Full",):
            md_lines.append("## Due Diligence Checklist Status\n")
            for cat in ChecklistCategory:
                cat_items = [item for item in checklist_items if item.category == cat]
                if not cat_items:
                    continue
                md_lines.append(f"### Category: {cat.value}")
                for item in cat_items:
                    status_label = item.status.value if hasattr(item.status, "value") else str(item.status)
                    md_lines.append(f"- [{status_label}] {item.item_label}")
                md_lines.append("\n")
            md_lines.append("\n---\n")
            
        if report_type in ("Full", "Reconciliation"):
            md_lines.append("## Document Index\n")
            md_lines.append("| Filename | Size (KB) | Status | Risk Score |")
            md_lines.append("|---|---|---|---|")
            for d in documents:
                score_str = f"{d.aggregate_risk_score:.1f}" if d.aggregate_risk_score is not None else "N/A"
                status_label = d.status.value if hasattr(d.status, "value") else str(d.status)
                md_lines.append(f"| {d.filename} | {d.file_size_kb} | {status_label} | {score_str} |")
            md_lines.append("\n---\n")
            
        if report_type in ("Full",):
            md_lines.append("## Annexures: Critical Risk Clauses\n")
            for idx, r in enumerate(criticals):
                doc_name = r.document.filename if r.document else "Unknown"
                md_lines.append(f"### Annexure {idx+1}: {r.title}")
                md_lines.append(f"- **Source Agreement:** {doc_name}")
                md_lines.append(f"- **Clause Excerpt:**\n> {r.extracted_text}\n")
                
        markdown_content = "\n".join(md_lines)
        
        media_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "media"))
        project_media_dir = os.path.join(media_root, "diligence", str(project_id))
        os.makedirs(project_media_dir, exist_ok=True)
        
        report_id = uuid.uuid4()
        md_filename = f"report_{report_id}.md"
        md_path = os.path.join(project_media_dir, md_filename)
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(markdown_content)
            
        pdf_filename = f"report_{report_id}.pdf"
        pdf_path = os.path.join(project_media_dir, pdf_filename)
        
        story = []
        styles = getSampleStyleSheet()
        
        title_style = ParagraphStyle(
            'ReportTitle', parent=styles['Heading1'], fontSize=22, textColor=HexColor("#0f172a"), spaceAfter=20, alignment=1
        )
        subtitle_style = ParagraphStyle(
            'ReportSubtitle', parent=styles['Normal'], fontSize=12, textColor=HexColor("#475569"), spaceAfter=30, alignment=1
        )
        h1_style = ParagraphStyle(
            'H1Header', parent=styles['Heading1'], fontSize=16, textColor=HexColor("#0f172a"), spaceBefore=18, spaceAfter=10, keepWithNext=True
        )
        h2_style = ParagraphStyle(
            'H2Header', parent=styles['Heading2'], fontSize=12, textColor=HexColor("#1e293b"), spaceBefore=14, spaceAfter=8, keepWithNext=True
        )
        body_style = ParagraphStyle(
            'ReportBody', parent=styles['Normal'], fontSize=10, leading=14, textColor=HexColor("#334155"), spaceAfter=8
        )
        italic_body = ParagraphStyle(
            'ItalicBody', parent=styles['Normal'], fontSize=9, leading=12, textColor=HexColor("#475569"), fontName="Helvetica-Oblique", spaceAfter=6
        )
        cell_style = ParagraphStyle(
            'CellText', parent=styles['Normal'], fontSize=8, leading=10, textColor=HexColor("#334155")
        )
        cell_bold = ParagraphStyle(
            'CellBoldText', parent=styles['Normal'], fontSize=8, leading=10, textColor=HexColor("#1e293b"), fontName="Helvetica-Bold"
        )
        
        if report_type in ("Full", "Executive", "Reconciliation"):
            story.append(Spacer(1, 100))
            story.append(Paragraph("LexDocx Legal Partners", subtitle_style))
            story.append(Paragraph("DUE DILIGENCE MEMORANDUM", title_style))
            story.append(Spacer(1, 20))
            
            project_info_data = [
                [Paragraph("Project Title:", cell_bold), Paragraph(project.title, cell_style)],
                [Paragraph("Case Reference:", cell_bold), Paragraph(f"{matter.name} (Ref: {matter.caseNumber})", cell_style)],
                [Paragraph("Report Category:", cell_bold), Paragraph(report_type, cell_style)],
                [Paragraph("Generation Date:", cell_bold), Paragraph(datetime.utcnow().strftime('%B %d, %Y'), cell_style)],
                [Paragraph("Requested By:", cell_bold), Paragraph(f"{requester.firstName} {requester.lastName} (Associate)", cell_style)]
            ]
            t_info = Table(project_info_data, colWidths=[150, 250])
            t_info.setStyle(TableStyle([
                ('ALIGN', (0,0), (-1,-1), 'LEFT'),
                ('VALIGN', (0,0), (-1,-1), 'TOP'),
                ('BOTTOMPADDING', (0,0), (-1,-1), 8),
                ('LINEBELOW', (0,0), (-1,-1), 0.5, HexColor("#f1f5f9"))
            ]))
            story.append(t_info)
            story.append(PageBreak())
            
        if report_type in ("Full", "Executive"):
            story.append(Paragraph("1. Executive Summary", h1_style))
            story.append(Paragraph(exec_summary, body_style))
            story.append(Spacer(1, 10))
            
        if report_type in ("Full", "Executive", "RiskOnly"):
            story.append(Paragraph("2. Risk Score Overview", h1_style))
            score_data = [
                ["Risk Parameter", "Score / Count"],
                ["Aggregate Project Risk Score", f"{risk_score_snapshot:.1f} / 10.0"],
                ["Critical Severities Found", str(critical_count)],
                ["Medium Severities Found", str(medium_count)],
                ["Informational Warnings", str(informational_count)]
            ]
            t_score = Table(score_data, colWidths=[250, 150])
            t_score.setStyle(TableStyle([
                ('BACKGROUND', (0,0), (-1,0), HexColor("#1e293b")),
                ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
                ('ALIGN', (0,0), (-1,-1), 'LEFT'),
                ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
                ('BOTTOMPADDING', (0,0), (-1,-1), 6),
                ('GRID', (0,0), (-1,-1), 0.5, HexColor("#cbd5e1")),
                ('BACKGROUND', (0,1), (-1,-1), HexColor("#f8fafc"))
            ]))
            story.append(t_score)
            story.append(Spacer(1, 15))
            
        if report_type in ("Full", "Executive", "RiskOnly"):
            story.append(Paragraph("3. Red Flag Register (Critical Risks Only)", h1_style))
            flag_headers = ["No", "Category", "Headline / Risk", "Source Document", "AI Recommendation"]
            flag_data = [flag_headers]
            for idx, r in enumerate(criticals):
                doc_name = r.document.filename if r.document else "Unknown"
                cat_label = r.category.value if hasattr(r.category, "value") else str(r.category)
                flag_data.append([
                    str(idx+1),
                    Paragraph(cat_label, cell_style),
                    Paragraph(r.title, cell_style),
                    Paragraph(doc_name, cell_style),
                    Paragraph(r.ai_recommendation, cell_style)
                ])
            t_flags = Table(flag_data, colWidths=[25, 80, 110, 85, 150])
            t_flags.setStyle(TableStyle([
                ('BACKGROUND', (0,0), (-1,0), HexColor("#b91c1c")),
                ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
                ('ALIGN', (0,0), (-1,-1), 'LEFT'),
                ('VALIGN', (0,0), (-1,-1), 'TOP'),
                ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
                ('BOTTOMPADDING', (0,0), (-1,-1), 4),
                ('TOPPADDING', (0,0), (-1,-1), 4),
                ('GRID', (0,0), (-1,-1), 0.5, HexColor("#fca5a5")),
                ('BACKGROUND', (0,1), (-1,-1), HexColor("#fee2e2"))
            ]))
            story.append(t_flags)
            story.append(Spacer(1, 15))
            
        if report_type in ("Full", "RiskOnly"):
            story.append(Paragraph("4. Full Risk Ledger", h1_style))
            if not risks:
                story.append(Paragraph("No risk items have been flagged in this project.", body_style))
            else:
                cats_set = sorted(list(set(r.category for r in risks)))
                for cat in cats_set:
                    cat_label = cat.value if hasattr(cat, "value") else str(cat)
                    story.append(Paragraph(f"Category: {cat_label}", h2_style))
                    cat_risks = [r for r in risks if r.category == cat]
                    for idx, r in enumerate(cat_risks):
                        doc_name = r.document.filename if r.document else "Unknown"
                        sev = r.severity.value if hasattr(r.severity, "value") else str(r.severity)
                        story.append(Paragraph(f"<b>{idx+1}. [{sev}] {r.title}</b>", body_style))
                        story.append(Paragraph(f"Source Document: {doc_name} | Page: {r.page_number or 'N/A'}", italic_body))
                        story.append(Paragraph(f"<b>Extracted Clause:</b> <i>\"{r.extracted_text}\"</i>", cell_style))
                        story.append(Paragraph(f"<b>Recommendation:</b> {r.ai_recommendation}", cell_style))
                        story.append(Spacer(1, 6))
            story.append(Spacer(1, 10))
            
        if report_type in ("Full",):
            story.append(Paragraph("5. Clause Comparison Matrix", h1_style))
            if not comparisons:
                story.append(Paragraph("No clause comparisons have been run for this project.", body_style))
            else:
                for comp in comparisons:
                    doc_a_name = comp.document_a.filename if comp.document_a else "Doc A"
                    doc_b_name = comp.document_b.filename if comp.document_b else "Doc B"
                    delta_label = comp.risk_delta.value if hasattr(comp.risk_delta, "value") else str(comp.risk_delta)
                    story.append(Paragraph(f"<b>Clause Subject: {comp.clause_title}</b>", h2_style))
                    comp_table_data = [
                        [Paragraph(f"<b>Doc A: {doc_a_name}</b>", cell_bold), Paragraph(f"<b>Doc B: {doc_b_name}</b>", cell_bold)],
                        [Paragraph(comp.text_a[:400] + ("..." if len(comp.text_a) > 400 else ""), cell_style),
                         Paragraph(comp.text_b[:400] + ("..." if len(comp.text_b) > 400 else ""), cell_style)],
                        [Paragraph(f"<b>Similarity Score:</b> {comp.similarity_score:.2f}", cell_style),
                         Paragraph(f"<b>Risk Delta:</b> {delta_label}", cell_style)]
                    ]
                    t_comp = Table(comp_table_data, colWidths=[225, 225])
                    t_comp.setStyle(TableStyle([
                        ('BACKGROUND', (0,0), (-1,0), HexColor("#e2e8f0")),
                        ('GRID', (0,0), (-1,-1), 0.5, HexColor("#cbd5e1")),
                        ('VALIGN', (0,0), (-1,-1), 'TOP'),
                        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
                        ('TOPPADDING', (0,0), (-1,-1), 5)
                    ]))
                    story.append(t_comp)
                    story.append(Paragraph(f"<b>Deviation Summary:</b> {comp.deviation_summary}", body_style))
                    story.append(Spacer(1, 10))
            story.append(Spacer(1, 10))
            
        if report_type in ("Full",):
            story.append(Paragraph("6. Document Cross-Match Analysis", h1_style))
            if not matches:
                story.append(Paragraph("No report matches computed.", body_style))
            else:
                for match in matches:
                    doc_src = match.source_document.filename if match.source_document else "Source"
                    doc_tgt = match.target_document.filename if match.target_document else "Target"
                    m_type = match.match_type.value if hasattr(match.match_type, "value") else str(match.match_type)
                    story.append(Paragraph(f"<b>Comparison: {doc_src} vs {doc_tgt}</b>", h2_style))
                    story.append(Paragraph(f"- Overall Match Score: <b>{match.overall_match_score * 100:.1f}%</b> | Match Category: <b>{m_type}</b>", body_style))
                    if match.contradiction_summary:
                        story.append(Paragraph(f"⚠️ <b>Contradiction Details:</b> {match.contradiction_summary}", body_style))
                    story.append(Spacer(1, 6))
            story.append(Spacer(1, 10))
            
        if report_type in ("Full", "Reconciliation"):
            story.append(Paragraph("7. Financial Reconciliation Summary", h1_style))
            if not recon_report:
                story.append(Paragraph("No bank reconciliation has been generated for this matter.", body_style))
            else:
                story.append(Paragraph(recon_report.summary_json.get("narrative", ""), body_style))
                story.append(Spacer(1, 5))
                fin_summary_data = [
                    ["Financial Metric", "Value"],
                    ["Total Invoiced Amount", f"INR {float(recon_report.total_invoiced):,.2f}"],
                    ["Total Banked (Deposited)", f"INR {float(recon_report.total_banked):,.2f}"],
                    ["Reconciliation Variance", f"INR {float(recon_report.variance):,.2f}"]
                ]
                t_fin = Table(fin_summary_data, colWidths=[200, 200])
                t_fin.setStyle(TableStyle([
                    ('BACKGROUND', (0,0), (-1,0), HexColor("#0f172a")),
                    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
                    ('GRID', (0,0), (-1,-1), 0.5, HexColor("#cbd5e1")),
                    ('BOTTOMPADDING', (0,0), (-1,-1), 6),
                    ('ALIGN', (0,0), (-1,-1), 'LEFT')
                ]))
                story.append(t_fin)
            story.append(Spacer(1, 10))
            
        if report_type in ("Full",):
            story.append(Paragraph("8. Checklist Category Completion Status", h1_style))
            checklist_headers = ["Category", "Requirement Label", "Current Status"]
            checklist_data = [checklist_headers]
            row_styles = []
            c_idx = 1
            for item in checklist_items:
                cat_label = item.category.value if hasattr(item.category, "value") else str(item.category)
                status_label = item.status.value if hasattr(item.status, "value") else str(item.status)
                checklist_data.append([
                    Paragraph(cat_label, cell_style),
                    Paragraph(item.item_label, cell_style),
                    Paragraph(status_label, cell_style)
                ])
                if status_label == "Complete":
                    row_styles.append(('BACKGROUND', (2, c_idx), (2, c_idx), HexColor("#d1fae5")))
                elif status_label == "Flagged":
                    row_styles.append(('BACKGROUND', (2, c_idx), (2, c_idx), HexColor("#fee2e2")))
                c_idx += 1
            t_check = Table(checklist_data, colWidths=[100, 250, 100])
            t_check_style = [
                ('BACKGROUND', (0,0), (-1,0), HexColor("#334155")),
                ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
                ('GRID', (0,0), (-1,-1), 0.5, HexColor("#cbd5e1")),
                ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
                ('BOTTOMPADDING', (0,0), (-1,-1), 4),
                ('TOPPADDING', (0,0), (-1,-1), 4)
            ] + row_styles
            t_check.setStyle(TableStyle(t_check_style))
            story.append(t_check)
            story.append(Spacer(1, 10))
            
        if report_type in ("Full", "Reconciliation"):
            story.append(Paragraph("9. Document Processing Ledger", h1_style))
            index_headers = ["Document Filename", "Size (KB)", "Risk Index Score", "Processing State"]
            index_data = [index_headers]
            for d in documents:
                score_str = f"{d.aggregate_risk_score:.1f}" if d.aggregate_risk_score is not None else "N/A"
                status_label = d.status.value if hasattr(d.status, "value") else str(d.status)
                index_data.append([
                    Paragraph(d.filename, cell_style),
                    str(d.file_size_kb),
                    score_str,
                    status_label
                ])
            t_idx = Table(index_data, colWidths=[200, 60, 90, 100])
            t_idx.setStyle(TableStyle([
                ('BACKGROUND', (0,0), (-1,0), HexColor("#475569")),
                ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
                ('GRID', (0,0), (-1,-1), 0.5, HexColor("#cbd5e1")),
                ('BOTTOMPADDING', (0,0), (-1,-1), 5),
                ('ALIGN', (0,0), (-1,-1), 'LEFT')
            ]))
            story.append(t_idx)
            story.append(Spacer(1, 10))
            
        if report_type in ("Full",):
            story.append(Paragraph("10. Annexures: Verbatim Risk Excerpts", h1_style))
            for idx, r in enumerate(criticals):
                doc_name = r.document.filename if r.document else "Unknown"
                story.append(Paragraph(f"<b>Annexure {idx+1}: {r.title} (Source: {doc_name})</b>", h2_style))
                story.append(Paragraph(r.extracted_text.replace("\n", "<br/>"), body_style))
                story.append(Spacer(1, 6))
                
        build_pdf_file = lambda fname, st: SimpleDocTemplate(
            fname,
            pagesize=letter,
            leftMargin=54, rightMargin=54, topMargin=54, bottomMargin=54
        ).build(st, canvasmaker=NumberedCanvas)
        
        build_pdf_file(pdf_path, story)
        
        rel_pdf_path = f"/media/diligence/{project_id}/{pdf_filename}"
        rel_md_path = f"/media/diligence/{project_id}/{md_filename}"
        r_type = ReportType(report_type)
        
        existing_report_res = await session.execute(select(DiligenceReport).where(DiligenceReport.project_id == project_id))
        existing_report = existing_report_res.scalar_one_or_none()
        if existing_report:
            await session.delete(existing_report)
            await session.commit()
            
        report_row = DiligenceReport(
            id=report_id,
            project_id=project_id,
            generated_at=datetime.utcnow(),
            generated_by=requested_by_user_id,
            report_type=r_type,
            pdf_path=rel_pdf_path,
            markdown_path=rel_md_path,
            risk_score_snapshot=risk_score_snapshot,
            critical_count=critical_count,
            medium_count=medium_count,
            informational_count=informational_count,
            section_json={
                "sections": [
                    {"title": "Cover Page", "page": 1},
                    {"title": "Executive Summary", "page": 2 if report_type in ("Full", "Executive") else 1}
                ]
            },
            is_signed=False,
            signed_at=None,
            signed_by_id=None
        )
        session.add(report_row)
        await session.commit()
        
        stmt = select(DiligenceReport).where(DiligenceReport.id == report_row.id)
        res = await session.execute(stmt)
        return res.scalar_one()


# ─── Master Orchestrator: runs every new intelligence engine in sequence ───
async def run_full_diligence_suite(project_id: uuid.UUID, db: AsyncSession = None):
    """
    Runs the full corporate / regulatory / financial / insolvency / risk-scoring
    suite for a project. Intended to be called as a background task after all
    documents in a project have finished uploading (mirrors how analyze_document
    is already fired via asyncio.create_task from the router layer).
    """
    from models.clm import async_session, User, Matter
    from models.diligence import DiligenceProject, DiligenceDocument
    from services.rag_engine import build_chunk_index
    from services.corporate_engine import extract_corporate_profile, detect_share_irregularities
    from services.regulatory_engine import scan_documents_for_regulatory_alerts
    from services.financial_engine import extract_financials, detect_financial_red_flags
    from services.insolvency_engine import extract_insolvency_profile, detect_avoidance_transactions
    from services.risk_scoring import compute_full_scorecard
    from services.notifications import NotificationService

    async with async_session() as session:
        project_res = await session.execute(select(DiligenceProject).where(DiligenceProject.id == project_id))
        project = project_res.scalar_one_or_none()
        if not project:
            logger.error(f"DiligenceProject {project_id} not found; cannot run full diligence suite.")
            return None

        docs_res = await session.execute(select(DiligenceDocument).where(DiligenceDocument.project_id == project_id))
        documents = docs_res.scalars().all()

    # Step 1: Build the RAG chunk index first — every other engine reads document
    # text via ensure_markdown_text() directly rather than the RAG index, but the
    # chat feature depends on this being built before anyone can query it.
    try:
        await build_chunk_index(project_id, db=None)
    except Exception as e:
        logger.error(f"RAG chunk indexing failed for project {project_id}: {e}")

    # Step 2: Corporate profile and financials are independent of each other —
    # run them concurrently.
    results = await asyncio.gather(
        extract_corporate_profile(project_id, db=None),
        extract_financials(project_id, db=None),
        return_exceptions=True
    )
    for r in results:
        if isinstance(r, Exception):
            logger.error(f"Diligence suite step failed for project {project_id}: {r}")

    # Step 3: Share irregularities depend on the corporate profile just extracted;
    # regulatory scan depends on the corporate profile's entity list.
    try:
        await detect_share_irregularities(project_id, db=None)
    except Exception as e:
        logger.error(f"Share irregularity detection failed for project {project_id}: {e}")
    try:
        await scan_documents_for_regulatory_alerts(project_id, db=None)
    except Exception as e:
        logger.error(f"Regulatory alert scan failed for project {project_id}: {e}")

    # Step 4: Financial red flags depend on extract_financials having run above.
    try:
        from models.diligence import FinancialRiskProfile
        async with async_session() as session:
            fin_res = await session.execute(select(FinancialRiskProfile).where(FinancialRiskProfile.project_id == project_id))
            fin_profile = fin_res.scalar_one_or_none()
        if fin_profile:
            await detect_financial_red_flags(fin_profile.id, db=None)
    except Exception as e:
        logger.error(f"Financial red flag detection failed for project {project_id}: {e}")

    # Step 5: Insolvency analysis only if CIRP-related documents were uploaded.
    cirp_keywords = ["cirp", "nclt", "insolvency", "resolution professional", "liquidation", "moratorium"]
    has_cirp_docs = any(
        any(k in (d.filename or "").lower() for k in cirp_keywords)
        for d in documents
    )
    if has_cirp_docs:
        try:
            await extract_insolvency_profile(project_id, db=None)
            await detect_avoidance_transactions(project_id, db=None)
        except Exception as e:
            logger.error(f"Insolvency analysis failed for project {project_id}: {e}")

    # Step 6: Compute the final scorecard from everything above.
    try:
        scorecard = await compute_full_scorecard(project_id, db=None)
    except Exception as e:
        logger.error(f"Risk scorecard computation failed for project {project_id}: {e}")
        return None

    # Step 7: Notify admins + assigned associate, following the same pattern as
    # _fire_completion_notifications (there is no NotificationService.dispatch_
    # diligence_complete method in this codebase — that was an incorrect
    # assumption in the original spec).
    try:
        async with async_session() as session:
            matter_res = await session.execute(select(Matter).where(Matter.id == project.matter_id))
            matter = matter_res.scalar_one_or_none()

            admins_res = await session.execute(select(User).where(User.role.in_(["ADMIN", "Admin"])))
            admins = admins_res.scalars().all()
            recipient_emails = [a.email for a in admins if a.email]
            if project.assigned_associate_id:
                assoc_res = await session.execute(select(User).where(User.id == project.assigned_associate_id))
                assoc = assoc_res.scalar_one_or_none()
                if assoc and assoc.email:
                    recipient_emails.append(assoc.email)
            recipient_emails = list(set(recipient_emails))

            if recipient_emails:
                classification = scorecard.risk_classification.value if hasattr(scorecard.risk_classification, "value") else str(scorecard.risk_classification)
                subject = f"[LexDocx Diligence] Full Suite Complete: {project.title}"
                html_body = f"""
                <html><body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
                    <h2 style="color: #031635; border-bottom: 2px solid #031635; padding-bottom: 8px;">LEXDOCX Due Diligence — Full Suite Complete</h2>
                    <p>The full corporate, regulatory, financial, and insolvency intelligence suite has completed for project: <b>{project.title}</b>{f' (Matter: {matter.name})' if matter else ''}.</p>
                    <table style="border-collapse: collapse; width: 100%; margin-bottom: 20px;">
                        <tr><td style="padding: 6px 0; width: 220px;"><b>Overall Risk Score:</b></td><td>{scorecard.overall_risk_score:.1f} / 100</td></tr>
                        <tr><td style="padding: 6px 0;"><b>Risk Classification:</b></td><td style="font-weight: bold;">{classification}</td></tr>
                        <tr><td style="padding: 6px 0;"><b>Critical Findings:</b></td><td>{scorecard.critical_count}</td></tr>
                        <tr><td style="padding: 6px 0;"><b>Data Completeness:</b></td><td>{scorecard.data_completeness:.0f}%</td></tr>
                    </table>
                    <p style="font-size: 12px; color: #777; margin-top: 30px; border-top: 1px solid #eee; padding-top: 8px;">LexDocx Due Diligence Automated Notifications System</p>
                </body></html>
                """
                notification_service = NotificationService()
                for email in recipient_emails:
                    await notification_service._send_email(email, subject, html_body)
    except Exception as e:
        logger.error(f"Failed to dispatch full-suite completion notification for project {project_id}: {e}")

    return scorecard

