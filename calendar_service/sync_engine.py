import os
import re
import asyncio
from datetime import datetime
from typing import Optional
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.backends import default_backend
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from sqlmodel import Session
import httpx
from .models import CalendarEvent, EventReminder, Case, Associate, EmailSettings

# Key setup matching Next.js crypto.ts (d3b90fb19f72b9a764d1f2e62a1c0d4e9f78310c14a2754659b8d234c8c22d71 is the fallback key)
RAW_KEY = os.getenv("DB_TOKEN_CRYPTO_KEY", "d3b90fb19f72b9a764d1f2e62a1c0d4e9f78310c14a2754659b8d234c8c22d71")
KEY_BYTES = bytes.fromhex(RAW_KEY)

def encrypt_token(text: str) -> str:
    if not text:
        return ""
    iv = os.urandom(16)
    pad_len = 16 - (len(text) % 16)
    padded_text = text.encode('utf-8') + bytes([pad_len] * pad_len)
    
    cipher = Cipher(algorithms.AES(KEY_BYTES), modes.CBC(iv), backend=default_backend())
    encryptor = cipher.encryptor()
    encrypted_bytes = encryptor.update(padded_text) + encryptor.finalize()
    return iv.hex() + ":" + encrypted_bytes.hex()

def decrypt_token(encrypted_text: str) -> str:
    if not encrypted_text:
        return ""
    try:
        parts = encrypted_text.split(":")
        if len(parts) != 2:
            return ""
        iv = bytes.fromhex(parts[0])
        encrypted_bytes = bytes.fromhex(parts[1])
        
        cipher = Cipher(algorithms.AES(KEY_BYTES), modes.CBC(iv), backend=default_backend())
        decryptor = cipher.decryptor()
        padded_text = decryptor.update(encrypted_bytes) + decryptor.finalize()
        
        pad_len = padded_text[-1]
        if pad_len < 1 or pad_len > 16:
            return ""
        return padded_text[:-pad_len].decode('utf-8')
    except Exception as e:
        print(f"[Crypto Python] Decryption failed: {e}")
        return ""

class GoogleCalendarSyncService:
    def __init__(self, db_session: Session):
        self.session = db_session
        self.client_id = os.getenv("GOOGLE_CLIENT_ID", "mock-client-id")
        self.client_secret = os.getenv("GOOGLE_CLIENT_SECRET", "mock-client-secret")

    def _get_settings(self) -> Optional[EmailSettings]:
        return self.session.query(EmailSettings).filter(EmailSettings.id == "default").first()

    async def refresh_access_token(self, settings: EmailSettings) -> str:
        """Refreshes the Google OAuth2 access token and updates the database."""
        refresh_token = decrypt_token(settings.gmailRefreshToken)
        if not refresh_token:
            raise ValueError("No refresh token available")

        async with httpx.AsyncClient() as client:
            res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "refresh_token": refresh_token,
                    "grant_type": "refresh_token",
                }
            )

        if res.status_code != 200:
            raise Exception(f"Failed to refresh Google token: {res.text}")

        data = res.json()
        new_access_token = data["access_token"]
        
        settings.gmailAccessToken = encrypt_token(new_access_token)
        self.session.add(settings)
        self.session.commit()
        self.session.refresh(settings)
        
        return new_access_token

    def _get_api_service(self, access_token: str, refresh_token: str):
        """Builds an authenticated Google Calendar API client."""
        creds = Credentials(
            token=access_token,
            refresh_token=refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=self.client_id,
            client_secret=self.client_secret
        )
        return build("calendar", "v3", credentials=creds)

    async def get_authenticated_service(self):
        """Resolves active settings and returns an authenticated calendar API client."""
        settings = self._get_settings()
        if not settings or not settings.gmailConnected:
            print("[Google Calendar Sync] Sync skipped: account not connected.")
            return None

        access_token = decrypt_token(settings.gmailAccessToken)
        refresh_token = decrypt_token(settings.gmailRefreshToken)
        
        try:
            # Quick check if access token works or refresh it
            creds = Credentials(
                token=access_token,
                refresh_token=refresh_token,
                token_uri="https://oauth2.googleapis.com/token",
                client_id=self.client_id,
                client_secret=self.client_secret
            )
            # Use creds.refresh to verify
            # (In production, we can refresh when building or catch 401 exceptions)
            return build("calendar", "v3", credentials=creds)
        except Exception as e:
            print(f"[Google Calendar Sync] Error building service, attempting refresh: {e}")
            try:
                new_access_token = await self.refresh_access_token(settings)
                return self._get_api_service(new_access_token, refresh_token)
            except Exception as ref_err:
                print(f"[Google Calendar Sync] Token refresh failed: {ref_err}")
                return None

    def _parse_date_time_iso(self, date_str: str, time_str: Optional[str]) -> dict:
        """Converts YYYY-MM-DD and HH:MM AM/PM to ISO format dict for Google Calendar."""
        if not time_str:
            # All day events
            return {
                "start": {"date": date_str},
                "end": {"date": date_str}
            }
        
        # Parse time (e.g. "10:00 AM" or "02:30 PM")
        match = re.match(r"^(\d{1,2}):(\d{2})\s*(AM|PM)$", time_str, re.IGNORECASE)
        hours = 9
        minutes = 0
        if match:
            hours = int(match.group(1))
            minutes = int(match.group(2))
            ampm = match.group(3).upper()
            if ampm == "PM" and hours < 12:
                hours += 12
            if ampm == "AM" and hours == 12:
                hours = 0
                
        # Format string
        start_dt = datetime.fromisoformat(f"{date_str}T{hours:02d}:{minutes:02d}:00")
        # Default end time is 1 hour after start
        from datetime import timedelta
        end_dt = start_dt + timedelta(hours=1)
        
        return {
            "start": {"dateTime": start_dt.isoformat() + "Z", "timeZone": "UTC"},
            "end": {"dateTime": end_dt.isoformat() + "Z", "timeZone": "UTC"}
        }

    async def sync_outbound(self, event_id: str, is_delete: bool = False, deleted_google_event_id: Optional[str] = None):
        """Pushes updates made within LEXDOCX out to Google Calendar."""
        service = await self.get_authenticated_service()
        if not service:
            return

        if is_delete:
            if deleted_google_event_id:
                print(f"[Outbound Sync] Deleting Google Calendar event: {deleted_google_event_id}")
                try:
                    await asyncio.to_thread(
                        service.events().delete(calendarId="primary", eventId=deleted_google_event_id).execute
                    )
                except Exception as e:
                    print(f"[Outbound Sync] Deletion failed or already removed: {e}")
            return

        event = self.session.query(CalendarEvent).filter(CalendarEvent.id == event_id).first()
        if not event:
            return

        times = self._parse_date_time_iso(event.date, event.time)
        g_event_body = {
            "summary": event.title,
            "description": f"Matter: {event.case.name if event.case else 'N/A'}\nAssigned Associate: {event.associate.name if event.associate else 'No Primary Associate'}\n\n{event.description or ''}",
            "start": times["start"],
            "end": times["end"],
            "location": event.location or ""
        }

        try:
            if event.googleEventId:
                print(f"[Outbound Sync] Updating Google Calendar event: {event.googleEventId}")
                await asyncio.to_thread(
                    service.events().update(calendarId="primary", eventId=event.googleEventId, body=g_event_body).execute
                )
            else:
                print("[Outbound Sync] Inserting new Google Calendar event")
                created_g_event = await asyncio.to_thread(
                    service.events().insert(calendarId="primary", body=g_event_body).execute
                )
                event.googleEventId = created_g_event.get("id")
                self.session.add(event)
                self.session.commit()
                print(f"[Outbound Sync] Successfully bound Google Event ID: {event.googleEventId}")
        except Exception as e:
            print(f"[Outbound Sync] Error: {str(e)}")

    async def sync_inbound_webhook(self, google_event_payload: dict, default_associate_id: str = "a1"):
        """Processes Google Calendar webhook notifications and updates LEXDOCX database."""
        g_id = google_event_payload.get("id")
        status = google_event_payload.get("status")
        
        event = self.session.query(CalendarEvent).filter(CalendarEvent.googleEventId == g_id).first()
        
        if status == "cancelled":
            if event:
                self.session.delete(event)
                self.session.commit()
                print(f"[Inbound Sync] Deleted canceled event: {g_id}")
            return

        # Parse times from Google
        start_data = google_event_payload.get("start", {})
        end_data = google_event_payload.get("end", {})
        
        start_iso = start_data.get("dateTime") or start_data.get("date")
        if not start_iso:
            print("[Inbound Sync] Error: Invalid start time in Google event payload.")
            return

        # Normalize start_iso (e.g. 2026-06-12T10:00:00Z -> parse to datetime)
        # Handle timezone offsets in python datetime fromisoformat (replacing Z with +00:00)
        dt = datetime.fromisoformat(start_iso.replace("Z", "+00:00"))
        date_str = dt.strftime("%Y-%m-%d")
        
        time_str = None
        if "dateTime" in start_data:
            # Format time as e.g. "10:00 AM"
            time_str = dt.strftime("%I:%M %p")

        title = google_event_payload.get("summary", "(No Title)")
        description = google_event_payload.get("description", "")
        location = google_event_payload.get("location", "")

        # ─── Loop Prevention Signature Check ───
        if event:
            is_identical = (
                event.title == title and
                event.date == date_str and
                event.time == time_str and
                (event.location or "") == (location or "") and
                (event.description or "").strip() == (description or "").strip()
            )
            if is_identical:
                print(f"[Inbound Sync] Ignored identical update for '{title}' to prevent feedback loops.")
                return

        # ─── Case Auto-Linking Logic ───
        case_id = event.caseId if event else None
        client_id = event.clientId if event else None

        if not case_id:
            # Scan title and description for a case number (e.g. "2024-0892")
            case_num_match = re.search(r"\b\d{4}-\d{4}\b", f"{title} {description}")
            if case_num_match:
                matched_case = self.session.query(Case).filter(Case.caseNumber == case_num_match.group(0)).first()
                if matched_case:
                    case_id = matched_case.id
                    client_id = matched_case.clientId
                    print(f"[Inbound Sync] Auto-linked event '{title}' to Case {matched_case.caseNumber}")

        associate_id = event.associateId if event else default_associate_id
        
        # Verify associate exists
        assoc_check = self.session.query(Associate).filter(Associate.id == associate_id).first()
        if not assoc_check:
            any_assoc = self.session.query(Associate).first()
            associate_id = any_assoc.id if any_assoc else default_associate_id

        if event:
            # Update local event
            event.title = title
            event.description = description
            event.date = date_str
            event.time = time_str
            event.location = location
            event.caseId = case_id
            event.clientId = client_id
            event.updatedAt = datetime.utcnow()
            print(f"[Inbound Sync] Updated local event: '{title}'")
        else:
            # Create new local event
            event = CalendarEvent(
                title=title,
                description=description or "Synced from Google Calendar directly",
                eventType="meeting",  # Default category
                date=date_str,
                time=time_str,
                location=location or None,
                googleEventId=g_id,
                caseId=case_id,
                clientId=client_id,
                associateId=associate_id
            )
            print(f"[Inbound Sync] Created new local event: '{title}'")
            
        self.session.add(event)
        self.session.commit()
        self.session.refresh(event)

    async def sync_inbound_pull(self, default_associate_id: str = "a1"):
        """Pulls all events from Google Calendar and reconciles them in local SQLite."""
        service = await self.get_authenticated_service()
        if not service:
            return None

        try:
            # List events from Google
            events_result = await asyncio.to_thread(
                service.events().list(calendarId="primary").execute
            )
            g_events = events_result.get("items", [])
            g_event_ids = [e.get("id") for e in g_events if e.get("id")]

            # Get all local events with googleEventId
            local_events = self.session.query(CalendarEvent).filter(CalendarEvent.googleEventId != None).all()
            local_events_by_gid = {e.googleEventId: e for e in local_events}

            created_count = 0
            updated_count = 0
            deleted_count = 0

            # Reconcile Google events to local DB
            for g_event in g_events:
                g_id = g_event.get("id")
                status = g_event.get("status")
                is_cancelled = status == "cancelled"

                local_event = local_events_by_gid.get(g_id)

                if is_cancelled:
                    if local_event:
                        self.session.delete(local_event)
                        deleted_count += 1
                    continue

                title = g_event.get("summary", "(No Title)")
                description = g_event.get("description", "")
                location = g_event.get("location", "")

                start_data = g_event.get("start", {})
                start_iso = start_data.get("dateTime") or start_data.get("date")
                if not start_iso:
                    continue

                dt = datetime.fromisoformat(start_iso.replace("Z", "+00:00"))
                date_str = dt.strftime("%Y-%m-%d")
                
                time_str = None
                if "dateTime" in start_data:
                    time_str = dt.strftime("%I:%M %p")

                # Case auto-linking
                case_id = local_event.caseId if local_event else None
                client_id = local_event.clientId if local_event else None

                if not case_id:
                    case_num_match = re.search(r"\b\d{4}-\d{4}\b", f"{title} {description}")
                    if case_num_match:
                        matched_case = self.session.query(Case).filter(Case.caseNumber == case_num_match.group(0)).first()
                        if matched_case:
                            case_id = matched_case.id
                            client_id = matched_case.clientId

                associate_id = local_event.associateId if local_event else default_associate_id
                assoc_check = self.session.query(Associate).filter(Associate.id == associate_id).first()
                if not assoc_check:
                    any_assoc = self.session.query(Associate).first()
                    associate_id = any_assoc.id if any_assoc else default_associate_id

                if local_event:
                    # Check if identical to prevent feedback loop
                    is_identical = (
                        local_event.title == title and
                        local_event.date == date_str and
                        local_event.time == time_str and
                        (local_event.location or "") == (location or "") and
                        (local_event.description or "").strip() == (description or "").strip()
                    )
                    if not is_identical:
                        local_event.title = title
                        local_event.description = description
                        local_event.date = date_str
                        local_event.time = time_str
                        local_event.location = location
                        local_event.caseId = case_id
                        local_event.clientId = client_id
                        local_event.updatedAt = datetime.utcnow()
                        self.session.add(local_event)
                        updated_count += 1
                else:
                    new_event = CalendarEvent(
                        title=title,
                        description=description or "Synced from Google Calendar",
                        eventType="meeting",
                        date=date_str,
                        time=time_str,
                        location=location or None,
                        googleEventId=g_id,
                        caseId=case_id,
                        clientId=client_id,
                        associateId=associate_id
                    )
                    self.session.add(new_event)
                    created_count += 1

            # Delete local events that were removed from Google Calendar
            for local_event in local_events:
                if local_event.googleEventId not in g_event_ids:
                    self.session.delete(local_event)
                    deleted_count += 1

            self.session.commit()
            return {
                "success": True,
                "createdCount": created_count,
                "updatedCount": updated_count,
                "deletedCount": deleted_count
            }

        except Exception as e:
            self.session.rollback()
            print(f"[Google Calendar Sync] Error in sync_inbound_pull: {e}")
            return {"success": False, "error": str(e)}
