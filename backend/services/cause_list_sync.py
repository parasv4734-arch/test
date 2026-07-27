import asyncio
import uuid
import logging
from datetime import date, datetime, timedelta
from typing import List, Dict, Any, Optional, Tuple

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from models.clm import async_session
from models.core import User, Matter
from models.cause_list import (
    FirmAdvocateRegistry, CourtRegistry, DailyCauseListSync, 
    CauseListSyncRun, SyncFailureAlert, SyncTriggerType, SyncRunStatus
)
from services.court_api import CourtAPIService, FinalSyncFailure
from services.case_matcher import CaseMatcherService
from services.notifications import NotificationService

logger = logging.getLogger("lexdocx.cause_list_sync")

class CauseListSyncService:
    @staticmethod
    async def run_full_sync(
        triggered_by: str = "Scheduled",
        user_id: Optional[uuid.UUID] = None,
        target_date: Optional[date] = None,
        run_id: Optional[uuid.UUID] = None
    ) -> CauseListSyncRun:
        """
        Main async orchestrator executing cause list sync across all active advocates,
        matching them to firm matters, updating next hearing dates, and sending digests.
        """
        court_api_service = CourtAPIService()
        notification_service = NotificationService()
        
        # If no target date provided, default to tomorrow
        if target_date is None:
            target_date = date.today() + timedelta(days=1)
            
        # a) Create CauseListSyncRun row and commit immediately
        async with async_session() as db:
            sync_run = None
            if run_id:
                sync_run = await db.get(CauseListSyncRun, run_id)
                
            if not sync_run:
                run_id = run_id or uuid.uuid4()
                sync_run = CauseListSyncRun(
                    id=run_id,
                    triggered_at=datetime.utcnow(),
                    triggered_by=SyncTriggerType(triggered_by),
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
            else:
                run_id = sync_run.id
                
        logger.info(f"Starting CauseListSyncService.run_full_sync (ID: {run_id}, target_date: {target_date})")
            
        # b) Load all active FirmAdvocateRegistry rows
        async with async_session() as db:
            stmt = select(FirmAdvocateRegistry).where(FirmAdvocateRegistry.is_active == True)
            res = await db.execute(stmt)
            advocates = res.scalars().all()
            
            # Get supported courts for quick mapping check
            court_stmt = select(CourtRegistry).where(CourtRegistry.is_supported == True)
            court_res = await db.execute(court_stmt)
            supported_court_codes = {c.court_code for c in court_res.scalars().all()}
            
        # Build deduplicated work queue
        work_queue = []
        seen_pairs = set()
        for advocate in advocates:
            for court_code in advocate.court_complexes:
                if court_code not in supported_court_codes:
                    logger.warning(f"Court complex '{court_code}' is not supported. Skipping.")
                    continue
                pair = (advocate, court_code)
                pair_key = (advocate.id, court_code)
                if pair_key not in seen_pairs:
                    seen_pairs.add(pair_key)
                    work_queue.append(pair)
                    
        # c) Concurrent fetch function wrapped with Sync Isolation Guarantee
        async def fetch_unit(advocate: FirmAdvocateRegistry, court_code: str) -> Tuple[uuid.UUID, str, Optional[List[Dict[str, Any]]], Optional[Exception]]:
            async with async_session() as task_db:
                try:
                    logger.info(f"Fetching listings for advocate '{advocate.full_legal_name}' at court '{court_code}'...")
                    if court_code in ("SC", "DHC"):
                        # Neither SC nor DHC have a working eCourts API integration
                        # configured (no ECOURTS_API_KEY / real endpoint), so trying
                        # fetch_with_retry first just burns retries with exponential
                        # backoff before falling back anyway. Go straight to the
                        # real scraper for both.
                        raise FinalSyncFailure(court_code, 0, "Bypassing API for direct SC/DHC scraping.")
                    raw_listings = await court_api_service.fetch_with_retry(
                        court_code, advocate.full_legal_name, target_date, run_id, task_db
                    )
                    court_api_service.save_api_listings_as_markdown(raw_listings, court_code, target_date)
                    return advocate.id, court_code, raw_listings, None
                except FinalSyncFailure as api_err:
                    # Fallback to web scraping scraper
                    try:
                        logger.warning(f"API failed for court '{court_code}', attempting scrape fallback...")
                        raw_listings = await court_api_service.scrape_fallback(
                            court_code, advocate.full_legal_name, target_date, task_db
                        )
                        return advocate.id, court_code, raw_listings, None
                    except Exception as scrape_err:
                        logger.error(f"Scrape fallback failed for court '{court_code}': {str(scrape_err)}")
                        return advocate.id, court_code, None, scrape_err
                except Exception as general_err:
                    logger.error(f"General failure fetching court '{court_code}': {str(general_err)}")
                    return advocate.id, court_code, None, general_err

        # Run concurrently using asyncio.gather
        tasks = [fetch_unit(adv, code) for adv, code in work_queue]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        # Process results
        courts_attempted = set()
        courts_succeeded = set()
        courts_failed = set()
        total_listings_fetched = 0
        error_logs = []

        async with async_session() as db:
            # Re-fetch CauseListSyncRun in this session to update
            sync_run = await db.get(CauseListSyncRun, run_id)
            
            from services.case_matcher import normalize_case_number
            
            # Fetch all existing listings for this date once to prevent duplication
            existing_res = await db.execute(
                select(DailyCauseListSync.court_code, DailyCauseListSync.raw_case_number, DailyCauseListSync.item_number, DailyCauseListSync.court_room_number)
                .where(
                    DailyCauseListSync.sync_date == target_date
                )
            )
            existing_keys = {
                (r[0], normalize_case_number(r[1]), str(r[2]), str(r[3]))
                for r in existing_res.all()
            }
            
            for res in results:
                if isinstance(res, Exception):
                    # Gather caught unhandled exceptions
                    logger.error(f"Unexpected gather exception: {str(res)}")
                    error_logs.append({
                        "court_code": "GLOBAL",
                        "error": f"Unhandled task error: {str(res)}",
                        "timestamp": datetime.utcnow().isoformat()
                    })
                    continue

                advocate_id, court_code, raw_listings, error = res
                courts_attempted.add(court_code)

                if error:
                    courts_failed.add(court_code)
                    error_logs.append({
                        "court_code": court_code,
                        "error": str(error),
                        "timestamp": datetime.utcnow().isoformat()
                    })
                else:
                    courts_succeeded.add(court_code)
                    if raw_listings:
                        for raw in raw_listings:
                            raw_case = normalize_case_number(raw.get("raw_case_number", ""))
                            item_num = str(raw.get("item_number", ""))
                            room_num = str(raw.get("court_room_number", ""))
                            
                            key = (court_code, raw_case, item_num, room_num)
                            if key in existing_keys:
                                continue
                            
                            existing_keys.add(key)
                            
                            # Parse raw listing
                            listing = court_api_service.parse_raw_listing(
                                raw, court_code, advocate_id, run_id, target_date
                            )
                            db.add(listing)
                            total_listings_fetched += 1
            
            # Flush changes to db before matching pass
            await db.flush()
            
            # Save progress so far
            sync_run.courts_attempted = list(courts_attempted)
            sync_run.courts_succeeded = list(courts_succeeded)
            sync_run.courts_failed = list(courts_failed)
            sync_run.total_listings_fetched = total_listings_fetched
            sync_run.error_log = error_logs
            await db.commit()

        # d) After all fetches complete: call _run_matching_pass
        matches_found = 0
        async with async_session() as db:
            sync_run = await db.get(CauseListSyncRun, run_id)
            matches_found = await CauseListSyncService._run_matching_pass(sync_run, db)

        # e) Update CauseListSyncRun final status
        async with async_session() as db:
            sync_run = await db.get(CauseListSyncRun, run_id)
            sync_run.total_matches_found = matches_found
            
            if len(courts_attempted) == 0:
                sync_run.status = SyncRunStatus.Completed
            elif len(courts_failed) == 0:
                sync_run.status = SyncRunStatus.Completed
            elif len(courts_succeeded) > 0:
                sync_run.status = SyncRunStatus.PartialFailure
            else:
                sync_run.status = SyncRunStatus.Failed
                
            sync_run.completed_at = datetime.utcnow()
            await db.commit()

        # Save matched listings to monthly JSON file
        try:
            import json
            import os
            # Build YYYY-MM and YYYY-MM-DD strings
            month_str = target_date.strftime("%Y-%m")
            date_str = target_date.strftime("%Y-%m-%d")
            
            # Target path under backend/data/cause_lists/YYYY-MM/
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            dir_path = os.path.join(base_dir, "data", "cause_lists", month_str)
            os.makedirs(dir_path, exist_ok=True)
            file_path = os.path.join(dir_path, f"{date_str}.json")
            
            async with async_session() as db:
                stmt_listings = select(DailyCauseListSync).where(
                    DailyCauseListSync.sync_date == target_date,
                    DailyCauseListSync.matched_matter_id.isnot(None)
                )
                res_listings = await db.execute(stmt_listings)
                listings_to_save = res_listings.scalars().all()
                
                json_data = []
                for item in listings_to_save:
                    json_data.append({
                        "id": str(item.id),
                        "sync_date": str(item.sync_date),
                        "advocate_id": str(item.advocate_id),
                        "court_code": item.court_code,
                        "serial_number": item.serial_number,
                        "court_room_number": item.court_room_number,
                        "presiding_judge": item.presiding_judge,
                        "item_number": item.item_number,
                        "case_category": item.case_category,
                        "petitioner": item.petitioner,
                        "respondent": item.respondent,
                        "raw_case_number": item.raw_case_number,
                        "matched_matter_id": item.matched_matter_id,
                        "match_confidence": item.match_confidence
                    })
                
                with open(file_path, "w", encoding="utf-8") as f:
                    json.dump(json_data, f, indent=4)
                logger.info(f"Saved {len(json_data)} matched listings to JSON database file: {file_path}")
        except Exception as file_err:
            logger.error(f"Failed to write matched listings to JSON file: {str(file_err)}")

        # f) Call NotificationService.dispatch_daily_digest(sync_run)
        # and g) dispatch_failure_alert(sync_run) if courts failed
        async with async_session() as db:
            sync_run = await db.get(CauseListSyncRun, run_id)
            try:
                await notification_service.dispatch_daily_digest(sync_run, db)
                sync_run.email_dispatched = True
                sync_run.email_dispatched_at = datetime.utcnow()
                await db.commit()
            except Exception as notify_err:
                logger.error(f"Failed to dispatch daily digest: {str(notify_err)}")
                
            if sync_run.courts_failed:
                try:
                    await notification_service.dispatch_failure_alert(sync_run, db)
                except Exception as alert_err:
                    logger.error(f"Failed to dispatch failure alert email: {str(alert_err)}")

        # Re-fetch and return completed CauseListSyncRun
        async with async_session() as db:
            sync_run = await db.get(CauseListSyncRun, run_id)
            return sync_run

    @staticmethod
    async def _run_matching_pass(sync_run: CauseListSyncRun, db: AsyncSession) -> int:
        """
        Queries all DailyCauseListSync rows for sync_run that are not yet matched,
        attempts to match them to Case/Matter records, and updates matter hearing dates.
        """
        # Query unmatched listings
        stmt = select(DailyCauseListSync).where(
            DailyCauseListSync.sync_run_id == sync_run.id,
            DailyCauseListSync.matched_matter_id.is_(None)
        )
        res = await db.execute(stmt)
        unmatched_listings = res.scalars().all()
        
        matches_count = 0
        for listing in unmatched_listings:
            matter, confidence = await CaseMatcherService.match_listing_to_matter(listing, db)
            if matter and confidence >= 0.70:
                # Associate listing and matter (already populated in match_listing_to_matter)
                # Update next hearing date on Matter and create/update calendar event
                await CaseMatcherService.update_matter_hearing_date(
                    matter, listing.sync_date, db, listing
                )
                matches_count += 1
                
        # Bulk commit all modified listings and calendar events
        await db.commit()
        return matches_count
