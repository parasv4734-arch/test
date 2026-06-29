import os
import uuid
import asyncio
import logging
from datetime import date, datetime, timedelta
from pytz import timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from models.clm import async_session
from models.cause_list import CauseListSyncRun, SyncTriggerType, SyncRunStatus
from services.cause_list_sync import CauseListSyncService

logger = logging.getLogger("lexdocx.scheduler")

# Timezone set to Asia/Kolkata
kolkata_tz = timezone("Asia/Kolkata")
scheduler = AsyncIOScheduler(timezone=kolkata_tz)

async def scheduled_sync_job():
    """
    Cron job function triggered automatically by APScheduler.
    """
    logger.info("Triggering scheduled daily cause list sync...")
    try:
        # We trigger the sync pipeline for tomorrow's date
        target_date = date.today() + timedelta(days=1)
        await CauseListSyncService.run_full_sync(
            triggered_by="Scheduled",
            target_date=target_date
        )
    except Exception as err:
        logger.error(f"Scheduled sync job failed: {str(err)}", exc_info=True)


async def reschedule_daily_sync():
    """
    Reloads the trigger time from the database and updates the scheduled job.
    """
    from sqlalchemy import select
    from models.cause_list import CourtSyncSettings

    hour = 17
    minute = 0
    try:
        async with async_session() as db:
            stmt = select(CourtSyncSettings).where(CourtSyncSettings.id == "default")
            res = await db.execute(stmt)
            settings = res.scalar_one_or_none()
            if settings and settings.email_trigger_time:
                parts = settings.email_trigger_time.split(":")
                if len(parts) == 2:
                    hour = int(parts[0])
                    minute = int(parts[1])
    except Exception as err:
        logger.error(f"Failed to load sync settings from DB for rescheduling: {str(err)}")
        return

    trigger = CronTrigger(
        hour=hour,
        minute=minute,
        timezone=kolkata_tz
    )
    
    # Reschedule job if it exists, otherwise add it
    job = scheduler.get_job("daily_cause_list_sync")
    if job:
        scheduler.reschedule_job("daily_cause_list_sync", trigger=trigger)
        logger.info(f"Rescheduled daily cause list sync to {hour:02d}:{minute:02d} Asia/Kolkata")
    else:
        scheduler.add_job(
            scheduled_sync_job,
            trigger=trigger,
            id="daily_cause_list_sync",
            name="Scheduled Daily Cause List Sync",
            max_instances=1,
            misfire_grace_time=600,
            replace_existing=True
        )
        logger.info(f"Scheduled daily cause list sync at {hour:02d}:{minute:02d} Asia/Kolkata")


async def start_scheduler():
    """
    Registers the daily cron job and starts the scheduler.
    """
    # Start scheduler first so we can schedule/reschedule jobs
    scheduler.start()
    await reschedule_daily_sync()
    
    # Register nightly research job (2:00 AM IST)
    scheduler.add_job(
        nightly_research_job,
        trigger=CronTrigger(hour=2, minute=0, timezone=kolkata_tz),
        id="nightly_research_kb_analytics",
        name="Nightly Research KB Extraction & Analytics",
        max_instances=1,
        misfire_grace_time=3600,
        replace_existing=True
    )
    logger.info("Registered nightly research KB+analytics job at 02:00 IST.")
    
    # Get and log next run time
    job = scheduler.get_job("daily_cause_list_sync")
    if job and job.next_run_time:
        next_run_time = job.next_run_time.astimezone(kolkata_tz).strftime("%Y-%m-%d %H:%M:%S")
        logger.info(f"Next cause list sync scheduled at: {next_run_time} IST")
    else:
        logger.info("APScheduler started, but daily sync job next run time could not be determined.")



def shutdown_scheduler():
    """
    Gracefully shuts down the background scheduler.
    """
    if scheduler.running:
        scheduler.shutdown()
        logger.info("APScheduler stopped.")


async def nightly_research_job():
    """
    Nightly job to:
      1. Extract unprocessed research outputs into the Knowledge Base.
      2. Aggregate daily analytics for the ResearchAnalytics table.
    """
    logger.info("Starting nightly research KB extraction + analytics aggregation...")
    try:
        from sqlalchemy.future import select
        from sqlalchemy import func, and_
        from models.legal_research import (
            ResearchOutput, ResearchAnalytics, ResearchMessage, ResearchDocument
        )

        async with async_session() as db:
            # ── 1. Extract unprocessed outputs ──────────────────────────
            from services.knowledge_base import KnowledgeBaseService
            unprocessed_q = select(ResearchOutput).where(ResearchOutput.kb_extracted == False)
            res = await db.execute(unprocessed_q)
            unprocessed = res.scalars().all()
            extracted_count = 0
            for output in unprocessed:
                try:
                    await KnowledgeBaseService.extract_from_output(output.id, db)
                    extracted_count += 1
                except Exception as e:
                    logger.warning(f"KB extraction failed for output {output.id}: {e}")
            logger.info(f"Extracted {extracted_count} outputs to KB.")

            # ── 2. Aggregate daily analytics ─────────────────────────────
            today = date.today()
            existing_q = select(ResearchAnalytics).where(ResearchAnalytics.period_date == today)
            existing_res = await db.execute(existing_q)
            existing = existing_res.scalar_one_or_none()

            from models.legal_research import ResearchSession, TrainingFeedback, LegalKnowledgeBase, TrainingPair
            from datetime import datetime, timedelta

            start_of_day = datetime.combine(today, datetime.min.time())
            end_of_day = start_of_day + timedelta(days=1)

            total_sessions_q = await db.execute(
                select(func.count(ResearchSession.id)).where(
                    and_(ResearchSession.created_at >= start_of_day, ResearchSession.created_at < end_of_day)
                )
            )
            total_messages_q = await db.execute(
                select(func.count(ResearchMessage.id)).where(
                    and_(ResearchMessage.created_at >= start_of_day, ResearchMessage.created_at < end_of_day)
                )
            )
            total_docs_q = await db.execute(
                select(func.count(ResearchDocument.id)).where(
                    and_(ResearchDocument.created_at >= start_of_day, ResearchDocument.created_at < end_of_day)
                )
            )
            avg_accuracy_q = await db.execute(
                select(func.avg(TrainingFeedback.accuracy_rating)).where(
                    and_(TrainingFeedback.created_at >= start_of_day, TrainingFeedback.created_at < end_of_day)
                )
            )
            kb_count_q = await db.execute(
                select(func.count(LegalKnowledgeBase.id)).where(
                    and_(LegalKnowledgeBase.created_at >= start_of_day, LegalKnowledgeBase.created_at < end_of_day)
                )
            )
            pairs_count_q = await db.execute(
                select(func.count(TrainingPair.id)).where(
                    and_(TrainingPair.created_at >= start_of_day, TrainingPair.created_at < end_of_day)
                )
            )

            if existing:
                existing.total_sessions = total_sessions_q.scalar() or 0
                existing.total_messages = total_messages_q.scalar() or 0
                existing.total_documents_processed = total_docs_q.scalar() or 0
                existing.avg_accuracy_rating = avg_accuracy_q.scalar()
                existing.knowledge_base_entries_added = kb_count_q.scalar() or 0
                existing.training_pairs_generated = pairs_count_q.scalar() or 0
                existing.updated_at = datetime.utcnow()
            else:
                import uuid as _uuid
                record = ResearchAnalytics(
                    id=_uuid.uuid4(),
                    period_date=today,
                    total_sessions=total_sessions_q.scalar() or 0,
                    total_messages=total_messages_q.scalar() or 0,
                    total_documents_processed=total_docs_q.scalar() or 0,
                    avg_accuracy_rating=avg_accuracy_q.scalar(),
                    citations_flagged=0,
                    knowledge_base_entries_added=kb_count_q.scalar() or 0,
                    training_pairs_generated=pairs_count_q.scalar() or 0,
                    created_at=datetime.utcnow()
                )
                db.add(record)
            await db.commit()
            logger.info(f"Analytics aggregated for {today}.")

    except Exception as e:
        logger.error(f"Nightly research job failed: {e}", exc_info=True)



from typing import Union, Optional

async def trigger_manual_sync(user_id: Union[uuid.UUID, str], target_date: Optional[date] = None) -> CauseListSyncRun:
    """
    Manually triggers a sync run.
    Creates a CauseListSyncRun with status=Running in the DB immediately,
    spawns run_full_sync in a background task, and returns the sync run.
    """
    run_id = uuid.uuid4()
    if target_date is None:
        target_date = date.today() + timedelta(days=1)
    
    async with async_session() as db:
        sync_run = CauseListSyncRun(
            id=run_id,
            triggered_at=datetime.utcnow(),
            triggered_by=SyncTriggerType.Manual,
            triggered_by_user_id=str(user_id) if user_id else None,
            status=SyncRunStatus.Running,
            courts_attempted=[],
            courts_succeeded=[],
            courts_failed=[],
            total_listings_fetched=0,
            total_matches_found=0,
            error_log=[]
        )
        db.add(sync_run)
        await db.commit()
        
        # Load and refresh to get relationship references
        await db.refresh(sync_run)
        
    # Spawn the sync process in a fire-and-forget background asyncio task
    asyncio.create_task(
        CauseListSyncService.run_full_sync(
            triggered_by="Manual",
            user_id=user_id,
            target_date=target_date,
            run_id=run_id
        )
    )
    
    return sync_run
