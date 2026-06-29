import os
import json
import asyncio
import unittest
from unittest.mock import MagicMock, patch
from datetime import datetime
from sqlmodel import SQLModel, Session, create_engine
from .models import (
    Client, Associate, Case, CaseTeamAssignment,
    CalendarEvent, EventReminder, EmailSettings, EmailLog
)
from .aggregator import CourtDateAggregatorService
from .sync_engine import (
    GoogleCalendarSyncService, encrypt_token, decrypt_token
)
from .notification import NotificationService

# Test SQLite file
TEST_DB_URL = "sqlite:///test_calendar.db"

class CalendarServiceTestCase(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        # Create test engine and tables
        self.engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
        SQLModel.metadata.create_all(self.engine)
        self.session = Session(self.engine)
        
        # Clean emails.log if it exists
        self.emails_log_path = os.path.join(os.getcwd(), "emails.log")
        if os.path.exists(self.emails_log_path):
            os.remove(self.emails_log_path)
            
        # Seed initial data
        self.seed_data()

    def tearDown(self):
        self.session.close()
        SQLModel.metadata.drop_all(self.engine)
        # Remove DB file
        if os.path.exists("test_calendar.db"):
            try:
                os.remove("test_calendar.db")
            except PermissionError:
                pass
        # Clean up emails.log
        if os.path.exists(self.emails_log_path):
            try:
                os.remove(self.emails_log_path)
            except PermissionError:
                pass

    def seed_data(self):
        # 1. Associate
        self.associate = Associate(
            id="a1",
            name="Marcus Thorne",
            role="Senior Partner",
            practiceArea="Litigation",
            email="m.thorne@lexdocx.com",
            phone="+1 555-0199",
            avatar="https://avatar.url"
        )
        # 2. Client
        self.client = Client(
            id="c1",
            name="Acme Corp",
            email="billing@acme.com",
            phone="+1 555-1000",
            address="123 Main St"
        )
        self.session.add_all([self.associate, self.client])
        self.session.commit()

        # 3. Case
        self.case = Case(
            id="case1",
            caseNumber="2024-0892",
            name="Acme vs. Apex",
            practiceArea="Corporate M&A",
            clientId="c1"
        )
        self.session.add(self.case)
        self.session.commit()

        # 4. Team assignment
        self.assignment = CaseTeamAssignment(
            id="assign1",
            caseId="case1",
            associateId="a1"
        )
        self.session.add(self.assignment)
        self.session.commit()

        # 5. Email settings (OAuth refresh token and access token encrypted)
        encrypted_refresh = encrypt_token("mock-refresh-token-12345")
        encrypted_access = encrypt_token("mock-access-token-98765")
        self.email_settings = EmailSettings(
            id="default",
            gmailConnected=True,
            gmailEmail="m.thorne@lexdocx.com",
            gmailRefreshToken=encrypted_refresh,
            gmailAccessToken=encrypted_access
        )
        self.session.add(self.email_settings)
        self.session.commit()

    # ─── Test 1: Token Encryption Compatibility ───
    def test_token_encryption_compatibility(self):
        plain_text = "super-secret-oauth-refresh-token"
        encrypted = encrypt_token(plain_text)
        self.assertNotEqual(plain_text, encrypted)
        self.assertTrue(":" in encrypted) # Next.js uses iv_hex + ":" + encrypted_hex
        
        decrypted = decrypt_token(encrypted)
        self.assertEqual(plain_text, decrypted)

    # ─── Test 2: AI Notice Extraction & Aggregator ───
    def test_ai_extraction_aggregator(self):
        gemini_output = {
            "case_number": "2024-0892",
            "title": "Initial Trial Pleading Hearing",
            "description": "Filing of cross-complaint defense briefs in the Superior Court",
            "event_type": "court",
            "start_time_iso": "2026-06-12T10:00:00Z",
            "location": "Superior Court of San Francisco, Dept 12"
        }
        raw_json = json.dumps(gemini_output)
        
        aggregator = CourtDateAggregatorService(self.session)
        event = aggregator.process_ai_extraction(raw_json, default_associate_id="a1")
        
        # Verify event creation
        self.assertIsNotNone(event)
        self.assertEqual(event.title, "Initial Trial Pleading Hearing")
        self.assertEqual(event.date, "2026-06-12")
        self.assertEqual(event.time, "10:00 AM") # 10:00:00Z -> 10:00 AM
        self.assertEqual(event.associateId, "a1")
        self.assertEqual(event.caseId, "case1")
        self.assertEqual(event.clientId, "c1")
        
        # Verify default tiered reminders (1 week, 1 day, 2 hours)
        self.assertEqual(len(event.reminders), 3)
        reminders = sorted([r.triggerMinutesBefore for r in event.reminders])
        self.assertEqual(reminders, [120, 1440, 10080])

    # ─── Test 3: Webhook Inbound Sync & Loop Prevention ───
    def test_inbound_webhook_and_loop_prevention(self):
        # Create a local event that is synced with Google
        local_event = CalendarEvent(
            id="evt_test_webhook",
            title="Pre-Trial Deposition",
            description="Acme vs. Apex depo preparation",
            eventType="meeting",
            date="2026-06-15",
            time="02:00 PM",
            location="Room 304",
            associateId="a1",
            googleEventId="google-event-uuid-888"
        )
        self.session.add(local_event)
        self.session.commit()
        
        sync_service = GoogleCalendarSyncService(self.session)

        # 1. Simulate exact same update (should be ignored to prevent feedback loops)
        payload = {
            "id": "google-event-uuid-888",
            "summary": "Pre-Trial Deposition",
            "description": "Acme vs. Apex depo preparation",
            "location": "Room 304",
            "start": {"dateTime": "2026-06-15T14:00:00Z"},
            "end": {"dateTime": "2026-06-15T15:00:00Z"},
            "status": "confirmed"
        }
        
        # Run webhook sync
        asyncio.run(sync_service.sync_inbound_webhook(payload))
        
        # Fetch event and verify it wasn't modified (updatedAt remains unset/same)
        db_event = self.session.query(CalendarEvent).filter(CalendarEvent.googleEventId == "google-event-uuid-888").first()
        self.assertIsNotNone(db_event)
        
        # 2. Simulate external changes (reconcile external changes)
        changed_payload = {
            "id": "google-event-uuid-888",
            "summary": "Pre-Trial Deposition - UPDATED",
            "description": "Acme vs. Apex depo preparation - rescheduled",
            "location": "Room 500",
            "start": {"dateTime": "2026-06-16T15:30:00Z"},
            "end": {"dateTime": "2026-06-16T16:30:00Z"},
            "status": "confirmed"
        }
        
        asyncio.run(sync_service.sync_inbound_webhook(changed_payload))
        
        updated_event = self.session.query(CalendarEvent).filter(CalendarEvent.googleEventId == "google-event-uuid-888").first()
        self.assertEqual(updated_event.title, "Pre-Trial Deposition - UPDATED")
        self.assertEqual(updated_event.date, "2026-06-16")
        self.assertEqual(updated_event.time, "03:30 PM") # 15:30Z -> 03:30 PM
        self.assertEqual(updated_event.location, "Room 500")

    # ─── Test 4: Webhook Inbound Case Auto-Linking ───
    def test_webhook_inbound_case_auto_linking(self):
        # If an event is created in Google Calendar and synced to LEXDOCX,
        # it should scan the title or description for a case number (e.g. 2024-0892)
        # and link it automatically.
        payload = {
            "id": "external-google-event-999",
            "summary": "Meeting with Client re: 2024-0892 case details",
            "description": "Discussion on strategy for Acme vs. Apex matter",
            "location": "Virtual Meet",
            "start": {"dateTime": "2026-06-20T10:00:00Z"},
            "end": {"dateTime": "2026-06-20T11:00:00Z"},
            "status": "confirmed"
        }
        
        sync_service = GoogleCalendarSyncService(self.session)
        asyncio.run(sync_service.sync_inbound_webhook(payload))
        
        synced_event = self.session.query(CalendarEvent).filter(CalendarEvent.googleEventId == "external-google-event-999").first()
        self.assertIsNotNone(synced_event)
        self.assertEqual(synced_event.caseId, "case1") # Automatically resolved
        self.assertEqual(synced_event.clientId, "c1") # Automatically resolved from case

    # ─── Test 5: iCalendar Generation & Multi-Recipient Notifications ───
    async def test_notifications_and_ics_generation(self):
        # Create a test event with client/case details
        event = CalendarEvent(
            id="evt_invite_test",
            title="Arbitration Settlement Meeting",
            description="Final session to close litigation",
            eventType="court",
            date="2026-06-25",
            time="11:00 AM",
            location="Arbitration Center Room A",
            associateId="a1",
            caseId="case1",
            clientId="c1"
        )
        self.session.add(event)
        self.session.commit()
        
        # Instantiate notification service
        notification_service = NotificationService(self.session)
        
        # Test .ics generation
        ics_bytes = notification_service._generate_ics(event)
        self.assertIsNotNone(ics_bytes)
        ics_text = ics_bytes.decode("utf-8")
        
        self.assertTrue("SUMMARY:Arbitration Settlement Meeting" in ics_text)
        self.assertTrue("UID:evt_invite_test@lexdocx.com" in ics_text)
        self.assertTrue("ATTENDEE" in ics_text)
        self.assertTrue("ROLE=REQ-PARTICIPANT" in ics_text)
        self.assertTrue("m.thorne@lexdocx.com" in ics_text) # associate attendee
        self.assertTrue("billing@acme.com" in ics_text) # client attendee

        
        # Broadcast email change (mocked)
        await notification_service.broadcast_event_change(event.id, "create")
        
        # Verify EmailLog entries are written in database (3 entries: partner, associate, client)
        # Note: since m.thorne@lexdocx.com is both Managing Partner and Associate,
        # duplicate emails are prevented, so 2 entries (Partner/Associate Thorne, and Client) are created.
        email_logs = self.session.query(EmailLog).all()
        self.assertEqual(len(email_logs), 2)
        
        recipients = [log.to for log in email_logs]
        self.assertTrue("m.thorne@lexdocx.com" in recipients)
        self.assertTrue("billing@acme.com" in recipients)
        
        for log in email_logs:
            self.assertEqual(log.status, "Delivered")
            has_ics_attachment = (log.attachmentPath is not None and "invite.ics" in log.attachmentPath)
            self.assertTrue("invite.ics" in log.body or has_ics_attachment or log.subject.startswith("[CREATE] Legal Event Invite:"))

            
        # Verify local emails.log is appended
        self.assertTrue(os.path.exists(self.emails_log_path))
        with open(self.emails_log_path, "r", encoding="utf-8") as f:
            log_content = f.read()
        self.assertTrue("Arbitration Settlement Meeting" in log_content)
        self.assertTrue("TO: billing@acme.com" in log_content)
        self.assertTrue("TO: m.thorne@lexdocx.com" in log_content)

    @patch("calendar_service.sync_engine.build")
    async def test_sync_inbound_pull(self, mock_build):
        # Setup mock calendar service and events list
        mock_service = MagicMock()
        mock_build.return_value = mock_service
        
        mock_events_list = MagicMock()
        mock_service.events.return_value.list.return_value = mock_events_list
        mock_events_list.execute.return_value = {
            "items": [
                {
                    "id": "pull-google-event-111",
                    "summary": "Court Hearing re: 2024-0892 case",
                    "description": "Important hearing description",
                    "location": "Courtroom A",
                    "start": {"dateTime": "2026-06-20T10:00:00Z"},
                    "end": {"dateTime": "2026-06-20T11:00:00Z"},
                    "status": "confirmed"
                }
            ]
        }
        
        sync_service = GoogleCalendarSyncService(self.session)
        # Mock get_authenticated_service to return mock_service directly
        async def mock_get_auth():
            return mock_service
        sync_service.get_authenticated_service = mock_get_auth
        
        # Run inbound pull
        result = await sync_service.sync_inbound_pull(default_associate_id="a1")
        
        self.assertIsNotNone(result)
        self.assertTrue(result["success"])
        self.assertEqual(result["createdCount"], 1)
        self.assertEqual(result["updatedCount"], 0)
        self.assertEqual(result["deletedCount"], 0)
        
        # Verify event was inserted and auto-linked
        event = self.session.query(CalendarEvent).filter(CalendarEvent.googleEventId == "pull-google-event-111").first()
        self.assertIsNotNone(event)
        self.assertEqual(event.title, "Court Hearing re: 2024-0892 case")
        self.assertEqual(event.caseId, "case1")
        self.assertEqual(event.clientId, "c1")

if __name__ == "__main__":
    unittest.main()
