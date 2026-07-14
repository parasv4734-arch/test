import uuid
from datetime import date as dt_date, datetime, timedelta
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from pydantic import BaseModel

from core.rbac import get_db, get_current_user, RoleChecker
from models.cause_list import (
    CourtRegistry, FirmAdvocateRegistry, CauseListSyncRun, 
    DailyCauseListSync, SyncFailureAlert, SyncTriggerType, SyncRunStatus,
    CourtSyncSettings
)
from models.core import User, Matter
from services.court_api import CourtAPIService

router = APIRouter(tags=["Cause List Tracking Engine"])

court_api_service = CourtAPIService()


# ─── PYDANTIC SCHEMAS ───

class AdvocateCreateSchema(BaseModel):
    full_legal_name: str
    state: str
    court_complexes: List[str]
    is_active: bool = True
    associate_id: Optional[str] = None


class AdvocateUpdateSchema(BaseModel):
    full_legal_name: Optional[str] = None
    state: Optional[str] = None
    court_complexes: Optional[List[str]] = None
    is_active: Optional[bool] = None
    associate_id: Optional[str] = None


class NotificationSettingsSchema(BaseModel):
    daily_digest_time: str
    include_unmatched: bool
    cc_partner: bool


class CourtSyncSettingsSchema(BaseModel):
    email_trigger_time: Optional[str] = None
    additional_recipients: Optional[str] = None
    notification_settings: Optional[NotificationSettingsSchema] = None


class CourtCreateSchema(BaseModel):
    court_name: str
    court_code: str
    scrape_fallback_url: str
    state: str = "Delhi"
    is_supported: bool = True


class CourtUpdateSchema(BaseModel):
    is_supported: Optional[bool] = None
    court_name: Optional[str] = None
    scrape_fallback_url: Optional[str] = None


class SyncTriggerResponseSchema(BaseModel):
    sync_run_id: uuid.UUID
    status: str


# ─── ROUTE HANDLERS ───

@router.get("/court-settings", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def get_court_settings(db: AsyncSession = Depends(get_db)):
    """
    Returns the daily cause list settings (email trigger time, additional recipients).
    """
    stmt = select(CourtSyncSettings).where(CourtSyncSettings.id == "default")
    res = await db.execute(stmt)
    settings = res.scalar_one_or_none()
    if not settings:
        settings = CourtSyncSettings(id="default", email_trigger_time="17:00", additional_recipients="")
        db.add(settings)
        await db.commit()
        await db.refresh(settings)
    return {
        "email_trigger_time": settings.email_trigger_time,
        "additional_recipients": settings.additional_recipients or "",
        "notification_settings": {
            "daily_digest_time": settings.daily_digest_time or "07:00",
            "include_unmatched": settings.include_unmatched or False,
            "cc_partner": settings.cc_partner or False
        }
    }


@router.patch("/court-settings", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def update_court_settings(payload: CourtSyncSettingsSchema, db: AsyncSession = Depends(get_db)):
    """
    Updates the daily cause list settings.
    """
    stmt = select(CourtSyncSettings).where(CourtSyncSettings.id == "default")
    res = await db.execute(stmt)
    settings = res.scalar_one_or_none()
    if not settings:
        settings = CourtSyncSettings(id="default", email_trigger_time="17:00", additional_recipients="")
        db.add(settings)
    
    if payload.email_trigger_time is not None:
        settings.email_trigger_time = payload.email_trigger_time
    if payload.additional_recipients is not None:
        settings.additional_recipients = payload.additional_recipients
        
    if payload.notification_settings is not None:
        settings.daily_digest_time = payload.notification_settings.daily_digest_time
        settings.include_unmatched = payload.notification_settings.include_unmatched
        settings.cc_partner = payload.notification_settings.cc_partner

    settings.updated_at = datetime.utcnow()
    
    await db.commit()
    await db.refresh(settings)

    # Dynamic rescheduling
    try:
        from workers.scheduler import reschedule_daily_sync
        await reschedule_daily_sync()
    except Exception as sched_err:
        import logging
        logging.getLogger("lexdocx.cause_list").error(f"Failed to reschedule: {str(sched_err)}")

    return {
        "email_trigger_time": settings.email_trigger_time,
        "additional_recipients": settings.additional_recipients or "",
        "notification_settings": {
            "daily_digest_time": settings.daily_digest_time,
            "include_unmatched": settings.include_unmatched,
            "cc_partner": settings.cc_partner
        }
    }


@router.get("/associates/", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def get_associates(db: AsyncSession = Depends(get_db)):
    """
    Returns a list of all active associates/users.
    """
    stmt = select(User).order_by(User.firstName)
    res = await db.execute(stmt)
    users = res.scalars().all()
    return [
        {
            "id": u.id,
            "email": u.email,
            "firstName": u.firstName,
            "lastName": u.lastName,
            "role": u.role,
            "is_active": u.is_active
        }
        for u in users
    ]


@router.get("/cause-list/sync-runs", dependencies=[Depends(RoleChecker(["ADMIN", "ASSOCIATE"]))])
async def get_sync_runs(limit: int = 30, db: AsyncSession = Depends(get_db)):
    """
    Returns last CauseListSyncRun records up to limit.
    Auto-resolves stale 'Running' runs (older than 10 minutes) to 'Failed'.
    RBAC: Admin & Associate.
    """
    from datetime import timezone
    STALE_THRESHOLD_MINUTES = 10

    stmt = select(CauseListSyncRun).order_by(desc(CauseListSyncRun.triggered_at)).limit(limit)
    res = await db.execute(stmt)
    runs = res.scalars().all()

    now = datetime.utcnow()
    for run in runs:
        if run.status == SyncRunStatus.Running:
            age_minutes = (now - run.triggered_at).total_seconds() / 60
            if age_minutes > STALE_THRESHOLD_MINUTES:
                run.status = SyncRunStatus.Failed
                run.completed_at = now
                if not run.error_log:
                    run.error_log = []
                run.error_log = list(run.error_log) + [{
                    "court_code": "SYSTEM",
                    "error": f"Run auto-resolved as Failed after {STALE_THRESHOLD_MINUTES} minutes with no completion.",
                    "timestamp": now.isoformat()
                }]
    await db.commit()

    return [
        {
            "id": run.id,
            "triggered_at": run.triggered_at,
            "status": run.status,
            "courts_attempted": run.courts_attempted or [],
            "courts_succeeded": run.courts_succeeded or [],
            "courts_failed": run.courts_failed or [],
            "total_listings_fetched": run.total_listings_fetched,
            "total_matches_found": run.total_matches_found,
            "email_dispatched": run.email_dispatched,
            "completed_at": run.completed_at,
            "error_log": run.error_log or []
        }
        for run in runs
    ]


@router.get("/cause-list/sync-runs/{run_id}", dependencies=[Depends(RoleChecker(["ADMIN", "ASSOCIATE"]))])
async def get_sync_run_detail(run_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """
    Full detail of one sync run including error_log and failure alerts.
    Auto-resolves stale 'Running' runs (older than 10 minutes) to 'Failed'.
    RBAC: Admin only.
    """
    stmt = select(CauseListSyncRun).where(CauseListSyncRun.id == run_id).options(
        selectinload(CauseListSyncRun.failure_alerts)
    )
    res = await db.execute(stmt)
    run = res.scalar_one_or_none()

    if not run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sync run with ID '{run_id}' not found"
        )

    # Auto-resolve stale Running runs so the frontend polling loop terminates
    STALE_THRESHOLD_MINUTES = 10
    if run.status == SyncRunStatus.Running:
        now = datetime.utcnow()
        age_minutes = (now - run.triggered_at).total_seconds() / 60
        if age_minutes > STALE_THRESHOLD_MINUTES:
            run.status = SyncRunStatus.Failed
            run.completed_at = now
            if not run.error_log:
                run.error_log = []
            run.error_log = list(run.error_log) + [{
                "court_code": "SYSTEM",
                "error": f"Run auto-resolved as Failed after {STALE_THRESHOLD_MINUTES} minutes with no completion.",
                "timestamp": now.isoformat()
            }]
            await db.commit()

    return {
        "id": run.id,
        "triggered_at": run.triggered_at,
        "triggered_by": run.triggered_by,
        "triggered_by_user_id": run.triggered_by_user_id,
        "status": run.status,
        "courts_attempted": run.courts_attempted or [],
        "courts_succeeded": run.courts_succeeded or [],
        "courts_failed": run.courts_failed or [],
        "total_listings_fetched": run.total_listings_fetched,
        "total_matches_found": run.total_matches_found,
        "error_log": run.error_log or [],
        "email_dispatched": run.email_dispatched,
        "email_dispatched_at": run.email_dispatched_at,
        "completed_at": run.completed_at,
        "failure_alerts": [
            {
                "id": alert.id,
                "court_code": alert.court_code,
                "failure_type": alert.failure_type,
                "error_detail": alert.error_detail,
                "retry_count": alert.retry_count,
                "resolved": alert.resolved,
                "alerted_admin": alert.alerted_admin,
                "occurred_at": alert.occurred_at
            }
            for alert in run.failure_alerts
        ]
    }


@router.post("/cause-list/sync/trigger", response_model=SyncTriggerResponseSchema, dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def trigger_sync_run(
    date: Optional[str] = None,
    current_user: User = Depends(get_current_user)
):
    """
    Manually triggers a sync run.
    Creates a CauseListSyncRun with triggered_by=Manual.
    Dispatches the background sync task (returns immediately with run_id).
    RBAC: Admin only.
    """
    from workers.scheduler import trigger_manual_sync
    
    target_date = None
    if date:
        try:
            target_date = datetime.strptime(date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid date format. Expected YYYY-MM-DD."
            )
            
    sync_run = await trigger_manual_sync(current_user.id, target_date=target_date)
    
    return {
        "sync_run_id": sync_run.id,
        "status": "Running"
    }


@router.get("/advocates/", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def get_advocates(db: AsyncSession = Depends(get_db)):
    """
    List all FirmAdvocateRegistry rows.
    RBAC: Admin only.
    """
    stmt = select(FirmAdvocateRegistry).options(selectinload(FirmAdvocateRegistry.associate)).order_by(FirmAdvocateRegistry.full_legal_name)
    res = await db.execute(stmt)
    advocates = res.scalars().all()
    return [
        {
            "id": a.id,
            "full_legal_name": a.full_legal_name,
            "state": a.state,
            "court_complexes": a.court_complexes,
            "is_active": a.is_active,
            "associate_id": a.associate_id,
            "associate_name": f"{a.associate.firstName} {a.associate.lastName}" if a.associate else None,
            "associate_email": a.associate.email if a.associate else None
        }
        for a in advocates
    ]


@router.post("/advocates/", status_code=status.HTTP_201_CREATED, dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def create_advocate(
    payload: AdvocateCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Create a new FirmAdvocateRegistry entry.
    Validate that all court_complexes values exist in CourtRegistry.court_code.
    RBAC: Admin only.
    """
    # Validate court_complexes
    stmt = select(CourtRegistry.court_code)
    res = await db.execute(stmt)
    valid_court_codes = set(res.scalars().all())

    for court_code in payload.court_complexes:
        if court_code not in valid_court_codes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid court_code: '{court_code}' is not supported by the Court Registry."
            )

    advocate = FirmAdvocateRegistry(
        id=uuid.uuid4(),
        full_legal_name=payload.full_legal_name,
        state=payload.state,
        court_complexes=payload.court_complexes,
        is_active=payload.is_active,
        associate_id=payload.associate_id,
        created_by=current_user.id,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    db.add(advocate)
    await db.commit()
    await db.refresh(advocate)
    
    stmt = select(FirmAdvocateRegistry).options(selectinload(FirmAdvocateRegistry.associate)).where(FirmAdvocateRegistry.id == advocate.id)
    res = await db.execute(stmt)
    a = res.scalar_one()
    return {
        "id": a.id,
        "full_legal_name": a.full_legal_name,
        "state": a.state,
        "court_complexes": a.court_complexes,
        "is_active": a.is_active,
        "associate_id": a.associate_id,
        "associate_name": f"{a.associate.firstName} {a.associate.lastName}" if a.associate else None,
        "associate_email": a.associate.email if a.associate else None
    }


@router.patch("/advocates/{id}", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def update_advocate(
    id: uuid.UUID,
    payload: AdvocateUpdateSchema,
    db: AsyncSession = Depends(get_db)
):
    """
    Update full_legal_name, state, court_complexes, or is_active.
    RBAC: Admin only.
    """
    stmt = select(FirmAdvocateRegistry).where(FirmAdvocateRegistry.id == id)
    res = await db.execute(stmt)
    advocate = res.scalar_one_or_none()

    if not advocate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Advocate with ID '{id}' not found"
        )

    # Validate court_complexes if updated
    if payload.court_complexes is not None:
        stmt_courts = select(CourtRegistry.court_code)
        res_courts = await db.execute(stmt_courts)
        valid_court_codes = set(res_courts.scalars().all())

        for court_code in payload.court_complexes:
            if court_code not in valid_court_codes:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid court_code: '{court_code}' is not supported by the Court Registry."
                )
        advocate.court_complexes = payload.court_complexes

    if payload.full_legal_name is not None:
        advocate.full_legal_name = payload.full_legal_name
    if payload.state is not None:
        advocate.state = payload.state
    if payload.is_active is not None:
        advocate.is_active = payload.is_active
    if payload.associate_id is not None:
        advocate.associate_id = payload.associate_id

    advocate.updated_at = datetime.utcnow()
    await db.commit()
    
    stmt = select(FirmAdvocateRegistry).options(selectinload(FirmAdvocateRegistry.associate)).where(FirmAdvocateRegistry.id == id)
    res = await db.execute(stmt)
    a = res.scalar_one()
    return {
        "id": a.id,
        "full_legal_name": a.full_legal_name,
        "state": a.state,
        "court_complexes": a.court_complexes,
        "is_active": a.is_active,
        "associate_id": a.associate_id,
        "associate_name": f"{a.associate.firstName} {a.associate.lastName}" if a.associate else None,
        "associate_email": a.associate.email if a.associate else None
    }


@router.delete("/advocates/{id}", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def delete_advocate(id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """
    Delete a FirmAdvocateRegistry entry.
    RBAC: Admin only.
    """
    stmt = select(FirmAdvocateRegistry).where(FirmAdvocateRegistry.id == id)
    res = await db.execute(stmt)
    advocate = res.scalar_one_or_none()

    if not advocate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Advocate with ID '{id}' not found"
        )

    await db.delete(advocate)
    await db.commit()
    return {"status": "success", "message": "Advocate deleted successfully."}


@router.get("/courts/", dependencies=[Depends(RoleChecker(["ADMIN", "ASSOCIATE"]))])
async def get_courts(db: AsyncSession = Depends(get_db)):
    """
    List all CourtRegistry rows where is_supported=True.
    RBAC: All.
    """
    stmt = select(CourtRegistry).where(CourtRegistry.is_supported == True).order_by(CourtRegistry.court_name)
    res = await db.execute(stmt)
    courts = res.scalars().all()
    return courts


@router.post("/courts/", status_code=status.HTTP_201_CREATED, dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def create_court(
    payload: CourtCreateSchema,
    db: AsyncSession = Depends(get_db)
):
    """
    Create a new CourtRegistry entry.
    RBAC: Admin only.
    """
    # Check if court_code already exists
    stmt = select(CourtRegistry).where(CourtRegistry.court_code == payload.court_code)
    res = await db.execute(stmt)
    existing = res.scalar_one_or_none()
    if existing:
        if not existing.is_supported:
            existing.is_supported = True
            existing.court_name = payload.court_name
            existing.scrape_fallback_url = payload.scrape_fallback_url
            existing.state = payload.state
            existing.last_verified_at = datetime.utcnow()
            await db.commit()
            await db.refresh(existing)
            return existing
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Court with code '{payload.court_code}' already exists."
            )

    court = CourtRegistry(
        id=uuid.uuid4(),
        court_code=payload.court_code,
        court_name=payload.court_name,
        state=payload.state,
        ecourts_state_code="UD",  # User Defined
        api_endpoint_override=None,
        scrape_fallback_url=payload.scrape_fallback_url,
        is_supported=payload.is_supported,
        last_verified_at=datetime.utcnow()
    )
    db.add(court)
    await db.commit()
    await db.refresh(court)
    return court


@router.patch("/courts/{court_code}", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def update_court(
    court_code: str,
    payload: CourtUpdateSchema,
    db: AsyncSession = Depends(get_db)
):
    """
    Update court configuration.
    RBAC: Admin only.
    """
    stmt = select(CourtRegistry).where(CourtRegistry.court_code == court_code)
    res = await db.execute(stmt)
    court = res.scalar_one_or_none()

    if not court:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Court with code '{court_code}' not found"
        )

    if payload.is_supported is not None:
        court.is_supported = payload.is_supported
    if payload.court_name is not None:
        court.court_name = payload.court_name
    if payload.scrape_fallback_url is not None:
        court.scrape_fallback_url = payload.scrape_fallback_url

    court.last_verified_at = datetime.utcnow()
    await db.commit()
    await db.refresh(court)
    return court
