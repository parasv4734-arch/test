import json
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, field_validator
from sqlmodel import Session
from .models import CalendarEvent, EventReminder, Case, CaseTeamAssignment, Associate, EventType

class AICourtEventPayload(BaseModel):
    case_number: str = Field(..., description="Matter reference ID or case number in YYYY-XXXX format")
    title: str = Field(..., description="Actionable title of the court event")
    description: str = Field(..., description="Details of the court filing or hearing context")
    event_type: str = Field(..., description="Classification of the event (court, discovery, consult, meeting)")
    start_time_iso: str = Field(..., description="ISO 8601 representation of start time")
    end_time_iso: Optional[str] = Field(None, description="ISO 8601 representation of end time")
    location: Optional[str] = Field(None, description="Court room, physical address, or video link")

    @field_validator("start_time_iso")
    def validate_iso_start(cls, v):
        try:
            datetime.fromisoformat(v.replace("Z", "+00:00"))
            return v
        except ValueError:
            raise ValueError("Start time must be a valid ISO 8601 timestamp")

class CourtDateAggregatorService:
    def __init__(self, db_session: Session):
        self.session = db_session

    def process_ai_extraction(self, gemini_raw_json: str, default_associate_id: str = "a1") -> Optional[CalendarEvent]:
        """
        Validates the extracted JSON data, resolves the Case, Client, and Assignees,
        and saves the event to the database.
        """
        try:
            # Parse & validate JSON payload
            data = json.loads(gemini_raw_json)
            payload = AICourtEventPayload(**data)
            
            # Resolve Case
            case_obj = self.session.query(Case).filter(Case.caseNumber == payload.case_number).first()
            if not case_obj:
                print(f"[AI Aggregator] Warning: Case {payload.case_number} not found. Skipping extraction.")
                return None
            
            # Parse datetime
            start_dt = datetime.fromisoformat(payload.start_time_iso.replace("Z", "+00:00"))
            
            # Format date as YYYY-MM-DD
            date_str = start_dt.strftime("%Y-%m-%d")
            
            # Format time as HH:MM AM/PM
            # Note: strip leading zero for compatibility (e.g. "09:00 AM" -> "09:00 AM" or "9:00 AM")
            time_str = start_dt.strftime("%I:%M %p").lstrip("0")
            if not time_str.startswith("10") and not time_str.startswith("11") and not time_str.startswith("12"):
                # if single digit hour, keep it clean or keep standard formatting
                time_str = start_dt.strftime("%I:%M %p")
                # Remove leading 0 if present (e.g., "09:00 AM" -> "09:00 AM" or "9:00 AM" based on UI format)
                # Next.js uses standard select options: "09:00 AM", "10:00 AM", etc.
                # So we should use %I:%M %p which preserves "09:00 AM" or similar.
                # Let's keep "09:00 AM" format.
            time_str = start_dt.strftime("%I:%M %p")
            
            # Resolve Associate (Prefer Team Assignment first, then default_associate_id)
            assignment = self.session.query(CaseTeamAssignment).filter(CaseTeamAssignment.caseId == case_obj.id).first()
            associate_id = assignment.associateId if assignment else default_associate_id
            
            # Ensure the associate exists in DB
            assoc = self.session.query(Associate).filter(Associate.id == associate_id).first()
            if not assoc:
                # Fallback to any associate
                any_assoc = self.session.query(Associate).first()
                if any_assoc:
                    associate_id = any_assoc.id
                else:
                    print("[AI Aggregator] Error: No associate found in database to assign.")
                    return None

            # Instantiate database event
            new_event = CalendarEvent(
                title=payload.title,
                description=payload.description,
                eventType=payload.event_type,
                date=date_str,
                time=time_str,
                location=payload.location,
                caseId=case_obj.id,
                associateId=associate_id,
                clientId=case_obj.clientId
            )
            
            self.session.add(new_event)
            self.session.commit()
            self.session.refresh(new_event)
            
            # Add tiered reminders (1 week, 1 day, and 2 hours for court/filing events)
            if payload.event_type in [EventType.COURT_HEARING, EventType.FILING_DEADLINE, "court", "discovery"]:
                reminders = [
                    EventReminder(eventId=new_event.id, triggerMinutesBefore=10080),  # 1 week
                    EventReminder(eventId=new_event.id, triggerMinutesBefore=1440),   # 1 day
                    EventReminder(eventId=new_event.id, triggerMinutesBefore=120)      # 2 hours
                ]
                self.session.add_all(reminders)
                self.session.commit()
                self.session.refresh(new_event)
            
            print(f"[AI Aggregator] Success: Extracted event '{new_event.title}' saved for Case {payload.case_number}.")
            return new_event
            
        except Exception as e:
            self.session.rollback()
            print(f"[AI Aggregator] Error processing AI notice: {str(e)}")
            return None
