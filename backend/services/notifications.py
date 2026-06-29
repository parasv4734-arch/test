import os
import smtplib
import base64
import uuid
import logging
from datetime import datetime
from typing import List, Dict, Any, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
import core.config

# SendGrid
try:
    from sendgrid import SendGridAPIClient
    from sendgrid.helpers.mail import (
        Mail, Attachment, FileContent, FileName, FileType, Disposition
    )
    SENDGRID_AVAILABLE = True
except ImportError:
    SENDGRID_AVAILABLE = False

# Email MIME
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders

from models.clm import Contract, User, NotificationLog, ContractMetadata, Matter
from services.esignature import ESignatureService
from services.metadata_extractor import MetadataExtractionService

logger = logging.getLogger("clm_notifications")


class NotificationService:
    def __init__(self, esignature_service: ESignatureService = None, metadata_service: MetadataExtractionService = None):
        self.esignature_service = esignature_service or ESignatureService()
        self.metadata_service = metadata_service or MetadataExtractionService()
        
        # Load environment variables
        self.sendgrid_key = os.getenv("SENDGRID_API_KEY", "")
        self.smtp_host = os.getenv("SMTP_HOST", "localhost")
        self.smtp_port = int(os.getenv("SMTP_PORT", "587"))
        self.smtp_user = os.getenv("SMTP_USER", "")
        self.smtp_pass = os.getenv("SMTP_PASS", "")
        self.app_url = os.getenv("APP_BASE_URL", "http://localhost:3000")
        self.frontend_url = os.getenv("FRONTEND_BASE_URL", "http://localhost:3000")
        self.firm_name = "LexDocx Law Practice"

    async def _log_notification(
        self, contract_id: uuid.UUID, recipient: str, event_type: str, 
        success: bool, error_msg: Optional[str], db: AsyncSession
    ):
        """Helper to write a log entry in the NotificationLog table."""
        log_entry = NotificationLog(
            id=uuid.uuid4(),
            contract_id=contract_id,
            recipient_email=recipient,
            event_type=event_type,
            sent_at=datetime.utcnow(),
            success=success,
            error_message=error_msg
        )
        db.add(log_entry)
        await db.commit()

    def _send_email_sync(
        self, recipients: List[str], subject: str, html_body: str, 
        attachments: Optional[List[Dict[str, Any]]] = None
    ) -> (bool, Optional[str]):
        """
        Synchronous email sending implementation. First attempts SendGrid API,
        and falls back to SMTP server connection if SendGrid is unconfigured or fails.
        """
        # Try SendGrid
        if SENDGRID_AVAILABLE and self.sendgrid_key:
            try:
                sg = SendGridAPIClient(self.sendgrid_key)
                for recipient in recipients:
                    message = Mail(
                        from_email=self.smtp_user or "notifications@lexdocx.com",
                        to_emails=recipient,
                        subject=subject,
                        html_content=html_body
                    )
                    
                    if attachments:
                        for attach in attachments:
                            # Attachments in sendgrid require base64 string
                            content_bytes = attach["content"]
                            if isinstance(content_bytes, str):
                                content_bytes = content_bytes.encode('utf-8')
                            encoded_file = base64.b64encode(content_bytes).decode()
                            
                            sg_attachment = Attachment(
                                FileContent(encoded_file),
                                FileName(attach["filename"]),
                                FileType(attach["mime_type"]),
                                Disposition("attachment")
                            )
                            message.add_attachment(sg_attachment)
                    
                    sg.send(message)
                return True, None
            except Exception as sg_err:
                logger.warning(f"SendGrid send failed, falling back to SMTP. Error: {str(sg_err)}")

        # SMTP Fallback
        try:
            for recipient in recipients:
                msg = MIMEMultipart()
                msg['From'] = self.smtp_user or "notifications@lexdocx.com"
                msg['To'] = recipient
                msg['Subject'] = subject
                msg.attach(MIMEText(html_body, 'html'))

                if attachments:
                    for attach in attachments:
                        part = MIMEBase('application', 'octet-stream')
                        content_bytes = attach["content"]
                        if isinstance(content_bytes, str):
                            content_bytes = content_bytes.encode('utf-8')
                        
                        part.set_payload(content_bytes)
                        encoders.encode_base64(part)
                        part.add_header(
                            'Content-Disposition',
                            f'attachment; filename="{attach["filename"]}"'
                        )
                        msg.attach(part)

                # Connect and send
                # Use secure SSL or starttls based on port
                if self.smtp_port == 465:
                    server = smtplib.SMTP_SSL(self.smtp_host, self.smtp_port)
                else:
                    server = smtplib.SMTP(self.smtp_host, self.smtp_port)
                    server.starttls()

                if self.smtp_user and self.smtp_pass:
                    server.login(self.smtp_user, self.smtp_pass)
                
                server.sendmail(msg['From'], recipient, msg.as_string())
                server.quit()
            return True, None
        except Exception as smtp_err:
            error_msg = f"Both SendGrid and SMTP failed. SMTP Error: {str(smtp_err)}"
            logger.error(error_msg)
            return False, error_msg

    async def notify_approval_required(self, contract_id: uuid.UUID, db: AsyncSession):
        """
        Notifies all Partner/Admin users that a contract is pending review.
        """
        # Load contract and associate
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_query)).scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # Load Admin emails
        admin_query = select(User).where(User.role == "ADMIN")
        admins = (await db.execute(admin_query)).scalars().all()
        admin_emails = [admin.email for admin in admins if admin.email]

        if not admin_emails:
            logger.warning("No Partner/Admin users found in the system to receive approval email.")
            return

        subject = f"[ACTION REQUIRED] Contract Pending Your Review — {contract.title}"
        html_body = f"""
        <html>
            <body>
                <h2>Contract Review Pending Approval</h2>
                <p>An associate has drafted a contract and submitted it for Partner approval.</p>
                <ul>
                    <li><b>Contract Title:</b> {contract.title}</li>
                    <li><b>Matter reference (Case ID):</b> {contract.matter_id}</li>
                    <li><b>Drafted By (Associate):</b> {contract.associate.firstName} {contract.associate.lastName} ({contract.associate.email})</li>
                    <li><b>Counterparty:</b> {contract.counterparty_name} ({contract.counterparty_email})</li>
                </ul>
                <p>Please log in to the Managing Partner Dashboard to review and approve the draft:</p>
                <p><a href="{self.frontend_url}/dashboard?contractId={str(contract_id)}" style="background-color:#031635;color:white;padding:10px 15px;text-decoration:none;border-radius:4px;font-weight:bold;">Review Contract</a></p>
                <hr>
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """

        # Dispatch (run synchronous blocking call in threadpool or directly)
        import asyncio
        loop = asyncio.get_event_loop()
        success, error_msg = await loop.run_in_executor(
            None, self._send_email_sync, admin_emails, subject, html_body
        )

        # Log attempts
        for email in admin_emails:
            await self._log_notification(contract_id, email, "ApprovalRequired", success, error_msg, db)

    async def notify_ready_for_signature(self, contract_id: uuid.UUID, db: AsyncSession):
        """
        Sends signature link to the counterparty client with their esign_token.
        """
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_query)).scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        recipient = contract.counterparty_email
        subject = f"Your Agreement is Ready for Signature — {self.firm_name}"
        signing_link = f"{self.frontend_url}/client/sign/{contract.esign_token}"
        
        html_body = f"""
        <html>
            <body>
                <h2>Your Contract Signature is Requested</h2>
                <p>Dear {contract.counterparty_name},</p>
                <p>The contract agreement titled <b>"{contract.title}"</b> has been reviewed, approved, and issued for signing by {self.firm_name}.</p>
                <p>Please click the link below to securely view the document and place your electronic signature:</p>
                <p><a href="{signing_link}" style="background-color:#bd8a12;color:white;padding:10px 15px;text-decoration:none;border-radius:4px;font-weight:bold;">Review & Sign Document</a></p>
                <p>This secure signature link will expire in 7 days.</p>
                <br>
                <p>Regards,</p>
                <p><b>{contract.associate.firstName} {contract.associate.lastName}</b><br>{self.firm_name}</p>
                <hr>
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """

        import asyncio
        loop = asyncio.get_event_loop()
        success, error_msg = await loop.run_in_executor(
            None, self._send_email_sync, [recipient], subject, html_body
        )

        await self._log_notification(contract_id, recipient, "ReadyForSignature", success, error_msg, db)

    async def notify_contract_executed(self, contract_id: uuid.UUID, db: AsyncSession):
        """
        Notifies Admin, Associate, and Client simultaneously that the contract is fully executed.
        Attaches the final signed PDF, the signed JSON Audit Ledger, and an ICS calendar event reminder.
        """
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_query)).scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # Load Admin emails
        admin_query = select(User).where(User.role == "ADMIN")
        admins = (await db.execute(admin_query)).scalars().all()
        admin_emails = [admin.email for admin in admins if admin.email]

        recipients = list(set([contract.counterparty_email, contract.associate.email] + admin_emails))

        # Build attachments list
        attachments = []

        # 1. Attach final executed PDF
        pdf_path = contract.pdf_path
        if pdf_path and os.path.exists(pdf_path):
            with open(pdf_path, "rb") as pdf_f:
                attachments.append({
                    "filename": "final_signed.pdf",
                    "content": pdf_f.read(),
                    "mime_type": "application/pdf"
                })

        # 2. Attach Audit Ledger JSON
        ledger_data = await self.esignature_service.generate_audit_ledger(contract_id, db)
        attachments.append({
            "filename": "audit_ledger.json",
            "content": json.dumps(ledger_data, indent=2),
            "mime_type": "application/json"
        })

        # 3. Attach renewal reminder ICS if renewal date is extracted
        meta_query = select(ContractMetadata).where(ContractMetadata.contract_id == contract_id)
        meta_res = await db.execute(meta_query)
        meta = meta_res.scalar_one_or_none()

        if meta and meta.renewal_date:
            # Generate .ics string
            ics_string = await self.metadata_service._create_calendar_event(
                contract_id=contract_id,
                matter_id=contract.matter_id,
                event_type=CLMEventType.RenewalWindow,
                event_date=meta.renewal_date,
                title=f"Contract Renewal Reminder: {contract.title}",
                db=db
            )
            attachments.append({
                "filename": "renewal_reminder.ics",
                "content": ics_string,
                "mime_type": "text/calendar"
            })

        subject = f"Executed: {contract.title} — Signed Copy Enclosed"
        html_body = f"""
        <html>
            <body>
                <h2>Contract Fully Executed</h2>
                <p>The contract <b>"{contract.title}"</b> has been fully executed by all parties.</p>
                <p>Please find enclosed copies of:</p>
                <ul>
                    <li>The fully signed contract document PDF</li>
                    <li>The digitally signed, tamper-evident JSON Audit Ledger</li>
                    <li>Calendar reminders for critical dates (if applicable)</li>
                </ul>
                <p><b>SHA-256 Document Verification Hash:</b> <br><code style="background-color:#f5f3f6;padding:4px;font-size:12px;display:inline-block;border:1px solid #e4e2e5;">{contract.sha256_hash}</code></p>
                <br>
                <p>Thank you for using LexDocx.</p>
                <hr>
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """

        import asyncio
        loop = asyncio.get_event_loop()
        success, error_msg = await loop.run_in_executor(
            None, self._send_email_sync, recipients, subject, html_body, attachments
        )

        for email in recipients:
            await self._log_notification(contract_id, email, "ContractExecuted", success, error_msg, db)

    async def notify_changes_agreed(self, contract_id: uuid.UUID, db: AsyncSession):
        """
        Notifies client that suggested changes were agreed to and incorporated,
        providing the new e-signature link.
        """
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_query)).scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        recipient = contract.counterparty_email
        subject = f"Changes Incorporated & Ready for Signature — {self.firm_name}"
        signing_link = f"{self.frontend_url}/client/sign/{contract.esign_token}"
        
        html_body = f"""
        <html>
            <body>
                <h2>Your Suggested Changes Have Been Incorporated</h2>
                <p>Dear {contract.counterparty_name},</p>
                <p>We have reviewed and incorporated your suggested changes to the agreement <b>"{contract.title}"</b>.</p>
                <p>Please click the link below to securely view the updated document and place your electronic signature:</p>
                <p><a href="{signing_link}" style="background-color:#bd8a12;color:white;padding:10px 15px;text-decoration:none;border-radius:4px;font-weight:bold;">Review & Sign Document</a></p>
                <p>This secure signature link will expire in 7 days.</p>
                <br>
                <p>Regards,</p>
                <p><b>{contract.associate.firstName} {contract.associate.lastName}</b><br>{self.firm_name}</p>
                <hr>
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """
        import asyncio
        loop = asyncio.get_event_loop()
        success, error_msg = await loop.run_in_executor(
            None, self._send_email_sync, [recipient], subject, html_body
        )
        await self._log_notification(contract_id, recipient, "ChangesAgreed", success, error_msg, db)

    async def notify_changes_disagreed(self, contract_id: uuid.UUID, db: AsyncSession):
        """
        Notifies client that suggested changes were declined and requests a meeting.
        """
        contract_query = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_query)).scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        recipient = contract.counterparty_email
        subject = f"Response Regarding Suggested Changes — {contract.title}"
        
        html_body = f"""
        <html>
            <body>
                <h2>Suggested Changes Review</h2>
                <p>Dear {contract.counterparty_name},</p>
                <p>Regarding the agreement <b>"{contract.title}"</b>, we have reviewed your suggested changes but are unable to accept them in their current form.</p>
                <p>We would like to conduct a meeting to discuss these changes and explore alternatives. Please let us know your availability so we can schedule a time.</p>
                <br>
                <p>Regards,</p>
                <p><b>{contract.associate.firstName} {contract.associate.lastName}</b><br>{self.firm_name}</p>
                <hr>
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """
        import asyncio
        loop = asyncio.get_event_loop()
        success, error_msg = await loop.run_in_executor(
            None, self._send_email_sync, [recipient], subject, html_body
        )
        await self._log_notification(contract_id, recipient, "ChangesDisagreed", success, error_msg, db)

    async def _send_email(self, to: str, subject: str, html_body: str, attachments: list | None = None) -> bool:
        """
        Attempts to send an email to a single recipient, trying SendGrid first and falling back to SMTP.
        Returns True on success, False on total failure.
        """
        import asyncio
        loop = asyncio.get_event_loop()
        success, error_msg = await loop.run_in_executor(
            None, self._send_email_sync, [to], subject, html_body, attachments
        )
        if not success:
            logger.error(f"Failed to send email to {to}: {error_msg}")
        return success

    async def dispatch_daily_digest(self, sync_run, db: AsyncSession) -> None:
        """
        Loads all matched DailyCauseListSync rows for sync_run, groups them by associate,
        and dispatches personalized digests to admins and matching associates.
        """
        from datetime import timedelta
        from sqlalchemy.orm import selectinload
        from models.cause_list import DailyCauseListSync, CauseListNotificationLog, CauseListNotificationType, CourtSyncSettings
        from models.clm import User, Matter

        # Get date from sync_run daily list if available, else use tomorrow
        tomorrow = datetime.utcnow().date() + timedelta(days=1)
        tomorrow_date_str = tomorrow.strftime("%Y-%m-%d")

        # Load settings for additional recipients
        settings_stmt = select(CourtSyncSettings).where(CourtSyncSettings.id == "default")
        settings_res = await db.execute(settings_stmt)
        settings = settings_res.scalar_one_or_none()
        additional_recipients = []
        if settings and settings.additional_recipients:
            additional_recipients = [email.strip() for email in settings.additional_recipients.split(",") if email.strip()]

        # Load all matched listings for this sync run
        stmt = select(DailyCauseListSync).where(
            DailyCauseListSync.sync_run_id == sync_run.id,
            DailyCauseListSync.matched_matter_id.isnot(None)
        ).options(
            selectinload(DailyCauseListSync.matched_matter).selectinload(Matter.assigned_associate)
        )
        res = await db.execute(stmt)
        listings = res.scalars().all()

        # Group listings by associate ID
        assoc_map = {}
        for listing in listings:
            matter = listing.matched_matter
            if matter and matter.assigned_associate_id:
                assoc_map.setdefault(matter.assigned_associate_id, []).append(listing)

        # Load all Admin users
        admin_stmt = select(User).where(User.role.in_(["ADMIN", "Admin"]))
        admin_res = await db.execute(admin_stmt)
        admins = admin_res.scalars().all()
        admin_emails = [admin.email for admin in admins if admin.email]

        # Load all matching Associate users
        assoc_users = {}
        if assoc_map:
            assoc_users_stmt = select(User).where(User.id.in_(list(assoc_map.keys())))
            assoc_users_res = await db.execute(assoc_users_stmt)
            assoc_users = {user.id: user for user in assoc_users_res.scalars().all()}

        # Helper to construct HTML tables
        def build_html_table(items: list) -> str:
            html = """
            <table border="1" cellpadding="5" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px;">
                <tr style="background-color:#031635;color:white;">
                    <th>Sr. No</th>
                    <th>Item No</th>
                    <th>Court Room</th>
                    <th>Judge</th>
                    <th>Case Title</th>
                    <th>Case Category</th>
                    <th>Petitioner</th>
                    <th>Respondent</th>
                    <th>Assigned Associate</th>
                </tr>
            """
            for item in items:
                matter_title = getattr(item.matched_matter, "title", None) or getattr(item.matched_matter, "name", "N/A")
                assoc_name = "Unassigned"
                if item.matched_matter and item.matched_matter.assigned_associate:
                    assoc = item.matched_matter.assigned_associate
                    assoc_name = getattr(assoc, "name", None) or f"{assoc.firstName} {assoc.lastName}"
                    
                html += f"""
                <tr>
                    <td align="center">{item.serial_number}</td>
                    <td>{item.item_number}</td>
                    <td>{item.court_room_number}</td>
                    <td>{item.presiding_judge}</td>
                    <td><b>{matter_title}</b></td>
                    <td>{item.case_category}</td>
                    <td>{item.petitioner}</td>
                    <td>{item.respondent}</td>
                    <td>{assoc_name}</td>
                </tr>
                """
            html += "</table>"
            return html

        # Warning banner if courts failed
        warning_banner = ""
        if sync_run.courts_failed:
            failed_courts_str = ", ".join(sync_run.courts_failed)
            warning_banner = f"""
            <div style="background-color:#fff3cd;color:#856404;border:1px solid #ffeeba;padding:12px;margin-bottom:15px;border-radius:4px;font-family:Arial,sans-serif;font-weight:bold;">
                ⚠ Sync incomplete: {failed_courts_str} could not be fetched.
            </div>
            """

        # ─── ADMIN VERSION ───
        admin_subject = f"LEXDOCX Daily Court Board Digest — {tomorrow_date_str}"
        courts_cov_str = ", ".join(sync_run.courts_succeeded) if sync_run.courts_succeeded else "None"
        summary_line = f"Total listings tomorrow: {sync_run.total_listings_fetched} | Matched to firm cases: {sync_run.total_matches_found} | Courts covered: {courts_cov_str}"
        
        admin_html = f"""
        <html>
            <body style="font-family:Arial,sans-serif;">
                <h2>LEXDOCX Daily Court Board Digest</h2>
                {warning_banner}
                <p style="font-size:14px;font-weight:bold;color:#333;margin-bottom:15px;">{summary_line}</p>
                {build_html_table(listings) if listings else "<p>No matched listings for tomorrow.</p>"}
                <hr style="margin-top:30px;border:0;border-top:1px solid #eee;">
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """

        # Dispatch Admin emails
        for email in admin_emails:
            success = await self._send_email(email, admin_subject, admin_html)
            log_entry = CauseListNotificationLog(
                id=uuid.uuid4(),
                sync_run_id=sync_run.id,
                recipient_email=email,
                email_type=CauseListNotificationType.AdminDigest,
                sent_at=datetime.utcnow(),
                success=success,
                error_message=None if success else "Email delivery failed"
            )
            db.add(log_entry)

        # ─── ASSOCIATE VERSION ───
        for assoc_id, assoc_listings in assoc_map.items():
            user = assoc_users.get(assoc_id)
            if not user or not user.email:
                continue

            assoc_subject = f"Your Court Schedule for Tomorrow — {tomorrow_date_str}"
            assoc_html = f"""
            <html>
                <body style="font-family:Arial,sans-serif;">
                    <h2>Your Court Schedule for Tomorrow</h2>
                    <p>Dear {user.firstName} {user.lastName},</p>
                    <p>You have {len(assoc_listings)} case(s) listed on tomorrow's court boards:</p>
                    <br>
                    {build_html_table(assoc_listings)}
                    <br>
                    <p style="font-size:12px;color:#555;">This digest was auto-generated by LEXDOCX.</p>
                    <hr style="margin-top:30px;border:0;border-top:1px solid #eee;">
                    <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Notifications Engine</p>
                </body>
            </html>
            """
            recipients = [user.email] + additional_recipients
            for recipient in recipients:
                success = await self._send_email(recipient, assoc_subject, assoc_html)
                log_entry = CauseListNotificationLog(
                    id=uuid.uuid4(),
                    sync_run_id=sync_run.id,
                    recipient_email=recipient,
                    email_type=CauseListNotificationType.AssociateDigest,
                    sent_at=datetime.utcnow(),
                    success=success,
                    error_message=None if success else "Email delivery failed"
                )
                db.add(log_entry)

        await db.commit()

    async def dispatch_failure_alert(self, sync_run, db: AsyncSession) -> None:
        """
        Dispatches alerts to the admin for any court sync tasks that failed during the run.
        """
        from models.cause_list import SyncFailureAlert, CourtRegistry, CauseListNotificationLog, CauseListNotificationType

        recipient = os.getenv("FAILURE_ALERT_EMAIL") or os.getenv("ADMIN_EMAIL", "")
        if not recipient:
            logger.warning("No FAILURE_ALERT_EMAIL or ADMIN_EMAIL configured. Cannot dispatch failure alert.")
            return

        stmt = select(SyncFailureAlert).where(
            SyncFailureAlert.sync_run_id == sync_run.id,
            SyncFailureAlert.alerted_admin == False
        )
        res = await db.execute(stmt)
        alerts = res.scalars().all()
        if not alerts:
            return

        # Query court names
        court_codes = [a.court_code for a in alerts]
        court_stmt = select(CourtRegistry).where(CourtRegistry.court_code.in_(court_codes))
        court_res = await db.execute(court_stmt)
        court_map = {c.court_code: c.court_name for c in court_res.scalars().all()}

        sync_date_str = datetime.utcnow().strftime("%Y-%m-%d")
        subject = f"[LEXDOCX ALERT] Cause List Sync Failure — {sync_date_str}"

        html_body = f"""
        <html>
            <body style="font-family:Arial,sans-serif;">
                <h2>LEXDOCX Cause List Sync Failure Report</h2>
                <p>The following court sync processes failed during the synchronization run on {sync_date_str}:</p>
                <table border="1" cellpadding="5" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px;">
                    <tr style="background-color:#f5f3f6;">
                        <th>Court Code</th>
                        <th>Court Name</th>
                        <th>Failure Type</th>
                        <th>Error Detail</th>
                        <th>Retries</th>
                    </tr>
        """
        for alert in alerts:
            name = court_map.get(alert.court_code, "Unknown Court")
            html_body += f"""
                    <tr>
                        <td><b>{alert.court_code}</b></td>
                        <td>{name}</td>
                        <td><span style="color:red;font-weight:bold;">{alert.failure_type.value}</span></td>
                        <td><code>{alert.error_detail}</code></td>
                        <td>{alert.retry_count}</td>
                    </tr>
            """
        html_body += """
                </table>
                <hr style="margin-top:30px;border:0;border-top:1px solid #eee;">
                <p style="font-size:11px;color:#75777f;">LexDocx CLM Automated Resilience Engine</p>
            </body>
        </html>
        """

        success = await self._send_email(recipient, subject, html_body)

        for alert in alerts:
            alert.alerted_admin = True

        log_entry = CauseListNotificationLog(
            id=uuid.uuid4(),
            sync_run_id=sync_run.id,
            recipient_email=recipient,
            email_type=CauseListNotificationType.FailureAlert,
            sent_at=datetime.utcnow(),
            success=success,
            error_message=None if success else "Email delivery failed"
        )
        db.add(log_entry)
        await db.commit()
