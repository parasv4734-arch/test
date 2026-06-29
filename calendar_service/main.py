import os
import asyncio
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, Request
from sqlmodel import Session, create_engine
from pydantic import BaseModel

from .models import SQLModel, CalendarEvent
from .aggregator import CourtDateAggregatorService
from .sync_engine import GoogleCalendarSyncService
from .notification import NotificationService

# SQLite database file path matching Prisma
DATABASE_URL = "sqlite:///prisma/dev.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

app = FastAPI(title="LEXDOCX Premium Legal Calendar Service")

def get_db():
    with Session(engine) as session:
        yield session

class SyncOutboundPayload(BaseModel):
    eventId: str
    isDelete: bool = False
    deletedGoogleEventId: Optional[str] = None

class NotifyPayload(BaseModel):
    eventId: str
    updateType: str = "create"

@app.post("/api/calendar/extract")
async def extract_court_date(
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    """
    Endpoint for Google Gemini AI Court Date Extraction.
    Accepts raw JSON output from GeminiAIService.
    """
    body_bytes = await request.body()
    gemini_raw_json = body_bytes.decode("utf-8")

    aggregator = CourtDateAggregatorService(db)
    # default_associate_id "a1" corresponds to Senior Partner Marcus Thorne in the seed database
    event = aggregator.process_ai_extraction(gemini_raw_json, default_associate_id="a1")
    
    if not event:
        raise HTTPException(
            status_code=400,
            detail="Failed to extract or validate court date from the provided JSON notice."
        )

    # 1. Asynchronously broadcast invitations to Managing Partner, Associate, and Client
    notification_service = NotificationService(db)
    background_tasks.add_task(
        notification_service.broadcast_event_change,
        event_id=event.id,
        update_type="create"
    )

    # 2. Asynchronously sync outbound to Google Calendar
    sync_service = GoogleCalendarSyncService(db)
    background_tasks.add_task(
        sync_service.sync_outbound,
        event_id=event.id
    )

    return {
        "success": True,
        "event": {
            "id": event.id,
            "title": event.title,
            "date": event.date,
            "time": event.time,
            "type": event.eventType,
            "location": event.location,
            "description": event.description,
            "caseId": event.caseId,
            "associateId": event.associateId,
            "clientId": event.clientId
        }
    }

@app.post("/api/calendar/webhook")
async def inbound_webhook_reconciliation(
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    """
    Processes inbound webhooks from Google Calendar. Reconciles external changes back into local SQLite.
    Supports both Google Webhook headers and test JSON payloads.
    """
    goog_channel_id = request.headers.get("x-goog-channel-id")
    goog_resource_state = request.headers.get("x-goog-resource-state")
    
    google_event_payload = {}
    
    try:
        google_event_payload = await request.json()
    except Exception:
        pass

    # If it is a test/simulated payload (e.g. from tests or mock webhook dispatcher)
    # we inspect if it has a nested event structure
    event_data = google_event_payload.get("event") or google_event_payload

    sync_service = GoogleCalendarSyncService(db)
    # Background processing to return quickly to webhook sender
    background_tasks.add_task(
        sync_service.sync_inbound_webhook,
        google_event_payload=event_data,
        default_associate_id="a1"
    )

    return {"success": True, "message": "Webhook queued for inbound sync."}

@app.post("/api/calendar/sync")
async def trigger_outbound_sync(
    payload: SyncOutboundPayload,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    """
    Triggers outbound synchronization of a local event to Google Calendar.
    """
    sync_service = GoogleCalendarSyncService(db)
    background_tasks.add_task(
        sync_service.sync_outbound,
        event_id=payload.eventId,
        is_delete=payload.isDelete,
        deleted_google_event_id=payload.deletedGoogleEventId
    )
    return {"success": True, "message": "Outbound sync task queued."}

@app.post("/api/calendar/notify")
async def trigger_notification(
    payload: NotifyPayload,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    """
    Triggers asynchronous SMTP notifications via the NotificationService.
    """
    notification_service = NotificationService(db)
    background_tasks.add_task(
        notification_service.broadcast_event_change,
        event_id=payload.eventId,
        update_type=payload.updateType
    )
    return {"success": True, "message": "Notification task queued."}

@app.post("/api/calendar/sync-inbound")
async def trigger_inbound_sync_pull(
    db: Session = Depends(get_db)
):
    """
    Pulls all events from Google Calendar and reconciles them locally.
    """
    sync_service = GoogleCalendarSyncService(db)
    result = await sync_service.sync_inbound_pull()
    if not result:
        raise HTTPException(
            status_code=400,
            detail="Google Calendar integration is not active or connected."
        )
    return result
