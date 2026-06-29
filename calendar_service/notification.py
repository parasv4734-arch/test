import os
import re
import asyncio
from datetime import datetime, timedelta
from typing import Optional
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
from icalendar import Calendar, Event as ICalEvent, vCalAddress, vText
import aiosmtplib
from sqlmodel import Session
from .models import CalendarEvent, EmailLog, EmailSettings

class NotificationService:
    def __init__(self, db_session: Session):
        self.session = db_session
        self.smtp_host = os.getenv("SMTP_HOST", "")
        self.smtp_port = int(os.getenv("SMTP_PORT", "587"))
        self.smtp_user = os.getenv("SMTP_USER", "")
        self.smtp_pass = os.getenv("SMTP_PASS", "")
        self.from_addr = os.getenv("SMTP_FROM", "notifications@lexdocx.com")
        self.emails_log_path = os.path.join(os.getcwd(), "emails.log")

    def _parse_event_datetime(self, date_str: str, time_str: Optional[str]) -> datetime:
        """Helper to parse event date and time strings into datetime."""
        if not time_str:
            return datetime.strptime(date_str, "%Y-%m-%d")
        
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
        
        try:
            return datetime.fromisoformat(f"{date_str}T{hours:02d}:{minutes:02d}:00")
        except ValueError:
            return datetime.strptime(date_str, "%Y-%m-%d")

    def _generate_ics(self, event: CalendarEvent, action: str = "REQUEST") -> bytes:
        """Generates standard iCalendar data."""
        cal = Calendar()
        cal.add("prodid", "-//LEXDOCX Enterprise Calendar System//")
        cal.add("version", "2.0")
        cal.add("method", action)

        start_dt = self._parse_event_datetime(event.date, event.time)
        end_dt = start_dt + timedelta(hours=1)

        ical_event = ICalEvent()
        ical_event.add("uid", f"{event.id}@lexdocx.com")
        ical_event.add("summary", event.title)
        ical_event.add("description", event.description or "")
        ical_event.add("dtstart", start_dt)
        ical_event.add("dtend", end_dt)
        ical_event.add("dtstamp", datetime.utcnow())
        ical_event.add("location", event.location or "N/A")
        
        # Organizer
        ical_event.add("organizer", f"mailto:{self.from_addr}")
        
        # Attendees with custom properties
        if event.associate and getattr(event.associate, "email", None):
            assoc_name = getattr(event.associate, "name", "Associate")
            attendee = vCalAddress(f"mailto:{event.associate.email}")
            attendee.params['role'] = vText('REQ-PARTICIPANT')
            attendee.params['partstat'] = vText('NEEDS-ACTION')
            attendee.params['rsvp'] = vText('TRUE')
            attendee.params['cn'] = vText(assoc_name)
            ical_event.add("attendee", attendee)
            
        if event.client and getattr(event.client, "email", None):
            client_name = getattr(event.client, "name", "Client")
            attendee = vCalAddress(f"mailto:{event.client.email}")
            attendee.params['role'] = vText('REQ-PARTICIPANT')
            attendee.params['partstat'] = vText('NEEDS-ACTION')
            attendee.params['rsvp'] = vText('TRUE')
            attendee.params['cn'] = vText(client_name)
            ical_event.add("attendee", attendee)

        cal.add_component(ical_event)
        return cal.to_ical()


    async def broadcast_event_change(self, event_id: str, update_type: str = "create", deleted_event_data: Optional[dict] = None):
        """
        Dispatches customized email messages with embedded calendar invites
        to the Managing Partner, Associate, and Client.
        """
        # Resolve target event
        event = None
        if update_type != "cancel":
            event = self.session.query(CalendarEvent).filter(CalendarEvent.id == event_id).first()
        else:
            # For cancel, use the provided deleted event dictionary/object
            if deleted_event_data:
                # Mock a CalendarEvent object for the generator
                from types import SimpleNamespace
                event = SimpleNamespace(
                    id=deleted_event_data.get("id"),
                    title=deleted_event_data.get("title", ""),
                    description=deleted_event_data.get("description", ""),
                    date=deleted_event_data.get("date", ""),
                    time=deleted_event_data.get("time"),
                    location=deleted_event_data.get("location"),
                    eventType=deleted_event_data.get("eventType", "meeting"),
                    case=SimpleNamespace(caseNumber=deleted_event_data.get("caseNumber", "N/A")) if "caseNumber" in deleted_event_data else None,
                    associate=SimpleNamespace(email=deleted_event_data.get("associateEmail")) if "associateEmail" in deleted_event_data else None,
                    client=SimpleNamespace(email=deleted_event_data.get("clientEmail")) if "clientEmail" in deleted_event_data else None,
                )

        if not event:
            print(f"[Notifications] Event {event_id} not found. Skipping notifications.")
            return

        action = "REQUEST" if update_type != "cancel" else "CANCEL"
        ics_data = self._generate_ics(event, action=action)

        # Retrieve Managing Partner Email
        settings = self.session.query(EmailSettings).filter(EmailSettings.id == "default").first()
        managing_partner_email = settings.gmailEmail if (settings and settings.gmailConnected and settings.gmailEmail) else "m.thorne@lexdocx.com"

        recipients = [
            {"email": managing_partner_email, "role": "Managing Partner"}
        ]
        
        assoc_email = getattr(event.associate, "email", None)
        if assoc_email and assoc_email.lower() != managing_partner_email.lower():
            recipients.append({"email": assoc_email, "role": "Assigned Associate"})
            
        client_email = getattr(event.client, "email", None)
        if client_email:
            recipients.append({"email": client_email, "role": "Client"})

        # Dispatch concurrently
        tasks = [
            self._send_single_notification(recipient["email"], recipient["role"], event, ics_data, update_type)
            for recipient in recipients
        ]
        
        await asyncio.gather(*tasks)

    async def _send_single_notification(
        self, to_email: str, role: str, event: CalendarEvent, ics_data: bytes, update_type: str
    ):
        """Asynchronously dispatches an invitation email and logs the dispatch details."""
        subject = f"[{update_type.upper()}] Legal Event Invite: {event.title}"
        
        date_display = event.date
        if getattr(event, "time", None):
            date_display += f" at {event.time}"

        case_ref = "N/A"
        if getattr(event, "case", None) and getattr(event.case, "caseNumber", None):
            case_ref = event.case.caseNumber

        body_text = (
            f"Dear {role},\n\n"
            f"An event relating to Case Ref: {case_ref} has been {update_type}d.\n\n"
            f"Event Details:\n"
            f"- Title: {event.title}\n"
            f"- Date/Time: {date_display}\n"
            f"- Location: {getattr(event, 'location', None) or 'N/A'}\n"
            f"- Description: {getattr(event, 'description', None) or 'N/A'}\n\n"
            f"Please see the attached calendar file (.ics) to add or update this event in your calendar.\n\n"
            f"Best regards,\n"
            f"LEXDOCX Notification Service"
        )

        # 1. Log to the database in EmailLog as Pending
        email_log = EmailLog(
            to=to_email,
            subject=subject,
            body=body_text,
            status="Pending"
        )
        try:
            self.session.add(email_log)
            self.session.commit()
            self.session.refresh(email_log)
        except Exception as db_err:
            print(f"[Notifications] Failed to log email to DB: {db_err}")

        # 2. Append email details to emails.log in the project root
        try:
            log_header = f"TIMESTAMP: {datetime.utcnow().isoformat()}Z\nTO: {to_email}\nSUBJECT: {subject}\n"
            log_attachment = f"ATTACHMENT: invite.ics (base64/buffer)\n"
            log_body = f"BODY:\n{body_text}\n"
            separator = "\n" + "="*60 + "\n"
            
            with open(self.emails_log_path, "a", encoding="utf-8") as f:
                f.write(log_header + log_attachment + log_body + separator)
            print(f"[Notifications] Appended notification details to {self.emails_log_path}")
        except Exception as file_err:
            print(f"[Notifications] Failed to write to emails.log: {file_err}")

        # 3. Send email
        status = "Delivered"
        error_msg = None

        # Try SMTP if hostname and user credentials are set
        if self.smtp_host and self.smtp_user and self.smtp_pass and self.smtp_user != "your-gmail-username@gmail.com":
            msg = MIMEMultipart("mixed")
            msg["Subject"] = subject
            msg["From"] = self.from_addr
            msg["To"] = to_email

            msg.attach(MIMEText(body_text, "plain"))

            # Attach .ics file
            attachment = MIMEBase("text", "calendar", method="REQUEST")
            attachment.set_payload(ics_data)
            encoders.encode_base64(attachment)
            attachment.add_header("Content-Disposition", 'attachment; filename="invite.ics"')
            attachment.add_header("Content-Class", "urn:content-classes:calendarmessage")
            msg.attach(attachment)

            try:
                await aiosmtplib.send(
                    msg,
                    hostname=self.smtp_host,
                    port=self.smtp_port,
                    username=self.smtp_user,
                    password=self.smtp_pass,
                    start_tls=(self.smtp_port == 587),
                    use_tls=(self.smtp_port == 465)
                )
                print(f"[Notifications] Dispatched notification successfully via SMTP to {role} ({to_email})")
            except Exception as smtp_err:
                print(f"[Notifications] SMTP dispatch failed for {to_email}: {smtp_err}")
                status = "Failed"
                error_msg = str(smtp_err)
        else:
            print(f"[Notifications] Simulated/Mock dispatch completed for {role} ({to_email}).")
            status = "Delivered"
            error_msg = "Simulated / Mock dispatch (No SMTP credentials configured in .env)"

        # 4. Update the EmailLog status and error message in the database
        if email_log.id:
            try:
                # Reload log entry within session context
                entry = self.session.query(EmailLog).filter(EmailLog.id == email_log.id).first()
                if entry:
                    entry.status = status
                    entry.errorMessage = error_msg
                    self.session.add(entry)
                    self.session.commit()
                print(f"[Notifications] Updated database email log status to: {status}")
            except Exception as db_update_err:
                print(f"[Notifications] Failed to update email log status in DB: {db_update_err}")
