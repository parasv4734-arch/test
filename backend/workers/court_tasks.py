"""
court_tasks.py
Celery task definitions for the Court Intelligence Pipeline.
"""

import logging
import asyncio
from datetime import date, timedelta
from typing import List, Optional
from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded

from workers.celery_app import celery_app

logger = logging.getLogger("lexdocx.workers.court_tasks")


def _run(coro):
    """Run an async coroutine in a Celery worker (synchronous context)."""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


# ─────────────────────────────────────────────────────────────────────────────
# 1. Download a single court file URL
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.download_court_file",
    bind=True,
    max_retries=3,
    default_retry_delay=60,
    queue="downloads",
)
def download_court_file(self, court_code: str, url: str, file_type: str = "cause_list",
                        target_date: Optional[str] = None, job_id: Optional[str] = None):
    """
    Download a single cause-list or order file.
    Saves metadata to DownloadedFile; queues process_downloaded_file on success.
    """
    try:
        async def _inner():
            from services.court_pipeline import CourtPipelineService
            from models.clm import async_session
            async with async_session() as db:
                service = CourtPipelineService(db)
                file_record = await service.download_file(
                    court_code=court_code,
                    url=url,
                    file_type=file_type,
                    target_date=date.fromisoformat(target_date) if target_date else date.today(),
                    job_id=job_id,
                )
                return file_record.id if file_record else None

        file_id = _run(_inner())
        if file_id:
            process_downloaded_file.apply_async(args=[str(file_id)], queue="processing")
        return {"status": "downloaded", "file_id": str(file_id) if file_id else None}

    except SoftTimeLimitExceeded:
        logger.warning(f"Soft time limit exceeded downloading {url}")
        raise
    except Exception as exc:
        logger.error(f"download_court_file failed for {url}: {exc}")
        raise self.retry(exc=exc)


# ─────────────────────────────────────────────────────────────────────────────
# 2. OCR + normalise a downloaded file
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.process_downloaded_file",
    bind=True,
    max_retries=2,
    default_retry_delay=120,
    queue="processing",
)
def process_downloaded_file(self, file_id: str):
    """
    Runs the full processing pipeline (classify → OCR → normalise → layout)
    for a DownloadedFile record. Queues run_ai_extraction on success.
    """
    try:
        async def _inner():
            from services.court_pipeline import CourtPipelineService
            from models.clm import async_session
            async with async_session() as db:
                service = CourtPipelineService(db)
                result = await service.process_file(file_id)
                return result

        result = _run(_inner())
        if result and result.get("structured_rows"):
            run_ai_extraction.apply_async(args=[file_id], queue="ai")
        return {"status": "processed", "file_id": file_id, "rows": result.get("row_count", 0)}

    except SoftTimeLimitExceeded:
        logger.warning(f"Soft time limit exceeded processing file {file_id}")
        raise
    except Exception as exc:
        logger.error(f"process_downloaded_file failed for {file_id}: {exc}")
        raise self.retry(exc=exc)


# ─────────────────────────────────────────────────────────────────────────────
# 3. AI extraction of cause-list rows → CourtCase + Hearing records
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.run_ai_extraction",
    bind=True,
    max_retries=2,
    default_retry_delay=180,
    queue="ai",
)
def run_ai_extraction(self, file_id: str):
    """
    Calls AIExtractor.extract_cause_list on the normalised text from a file,
    then upserts CourtCase + Hearing rows and enqueues send_hearing_alerts.
    """
    try:
        async def _inner():
            from services.court_pipeline import CourtPipelineService
            from models.clm import async_session
            async with async_session() as db:
                service = CourtPipelineService(db)
                result = await service.ai_extract_and_persist(file_id)
                return result

        result = _run(_inner())
        if result:
            send_hearing_alerts.apply_async(
                args=[result.get("hearing_date")],
                queue="notifications"
            )
        return {"status": "extracted", "file_id": file_id, "cases_upserted": result.get("cases", 0)}

    except SoftTimeLimitExceeded:
        raise
    except Exception as exc:
        logger.error(f"run_ai_extraction failed for {file_id}: {exc}")
        raise self.retry(exc=exc)


# ─────────────────────────────────────────────────────────────────────────────
# 4. Generate CaseIntelligence for a tracked case
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.generate_case_intelligence_task",
    bind=True,
    max_retries=1,
    queue="ai",
)
def generate_case_intelligence_task(self, case_id: str):
    """Generates and saves AI case intelligence for a specific case UUID."""
    try:
        async def _inner():
            from services.court_pipeline import CourtPipelineService
            from models.clm import async_session
            async with async_session() as db:
                service = CourtPipelineService(db)
                await service.refresh_case_intelligence(case_id)

        _run(_inner())
        return {"status": "intelligence_generated", "case_id": case_id}

    except SoftTimeLimitExceeded:
        raise
    except Exception as exc:
        logger.error(f"generate_case_intelligence_task failed for {case_id}: {exc}")
        raise self.retry(exc=exc)


# ─────────────────────────────────────────────────────────────────────────────
# 5. Send hearing alerts to all subscribed users
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.send_hearing_alerts",
    bind=True,
    max_retries=2,
    queue="notifications",
)
def send_hearing_alerts(self, hearing_date: Optional[str] = None):
    """
    Sends email/push notifications to advocates whose tracked cases
    have hearings on hearing_date (default: today).
    """
    try:
        async def _inner():
            from services.court_pipeline import CourtPipelineService
            from models.clm import async_session
            target = date.fromisoformat(hearing_date) if hearing_date else date.today()
            async with async_session() as db:
                service = CourtPipelineService(db)
                sent = await service.dispatch_hearing_alerts(target)
                return sent

        sent = _run(_inner())
        return {"status": "alerts_sent", "count": sent}

    except SoftTimeLimitExceeded:
        raise
    except Exception as exc:
        logger.error(f"send_hearing_alerts failed: {exc}")
        raise self.retry(exc=exc)


# ─────────────────────────────────────────────────────────────────────────────
# 6. Sync all courts (top-level daily orchestrator)
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.sync_all_courts",
    bind=True,
    max_retries=1,
    queue="downloads",
)
def sync_all_courts(self, target_date: Optional[str] = None):
    """
    Triggered by Celery Beat (or scheduler.py).
    Discovers all active CourtRegistry entries and dispatches
    per-court sync tasks.
    """
    try:
        async def _inner():
            from models.cause_list import CourtRegistry
            from models.clm import async_session
            from sqlalchemy.future import select
            async with async_session() as db:
                res = await db.execute(select(CourtRegistry).where(CourtRegistry.is_supported == True))
                courts = res.scalars().all()
                return [c.court_code for c in courts]

        court_codes = _run(_inner())
        for code in court_codes:
            sync_court_cause_list.apply_async(
                args=[code, target_date],
                queue="downloads"
            )
        return {"dispatched": len(court_codes), "courts": court_codes}

    except Exception as exc:
        logger.error(f"sync_all_courts failed: {exc}")
        raise self.retry(exc=exc)


# ─────────────────────────────────────────────────────────────────────────────
# 7. Sync a single court's cause list for a given date
# ─────────────────────────────────────────────────────────────────────────────
@celery_app.task(
    name="workers.court_tasks.sync_court_cause_list",
    bind=True,
    max_retries=2,
    default_retry_delay=300,
    queue="downloads",
)
def sync_court_cause_list(self, court_code: str, target_date: Optional[str] = None):
    """
    Uses the appropriate CourtAdapter to discover and download
    all cause-list URLs for court_code on target_date.
    """
    try:
        async def _inner():
            from adapters.base_adapter import get_adapter
            from models.cause_list import AdapterConfig
            from models.clm import async_session
            from sqlalchemy.future import select
            async with async_session() as db:
                config_res = await db.execute(
                    select(AdapterConfig).where(
                        AdapterConfig.court_code == court_code,
                        AdapterConfig.is_active == True,
                    )
                )
                config = config_res.scalar_one_or_none()
                if not config:
                    logger.warning(f"No AdapterConfig for court_code={court_code}")
                    return []
                try:
                    adapter = get_adapter(court_code, config)
                except ValueError as e:
                    logger.warning(str(e))
                    return []
                t = date.fromisoformat(target_date) if target_date else date.today()
                urls = await adapter.get_cause_list_urls(t)
                return urls

        urls = _run(_inner())
        for url in urls:
            download_court_file.apply_async(
                args=[court_code, url, "cause_list", target_date],
                queue="downloads"
            )
        return {"court_code": court_code, "urls_dispatched": len(urls)}

    except SoftTimeLimitExceeded:
        raise
    except Exception as exc:
        logger.error(f"sync_court_cause_list failed for {court_code}: {exc}")
        raise self.retry(exc=exc)
