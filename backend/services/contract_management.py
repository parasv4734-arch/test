import json
import logging
import uuid
from datetime import datetime, date, timedelta
from typing import List, Dict, Any, Optional

from sqlalchemy import select, func, and_, or_, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from groq import AsyncGroq
from core.config import GROQ_API_KEY
from models.contracts import (
    Contract, ContractObligation, ContractRenewalTracker, 
    ContractApprovalWorkflow, ContractTag, ContractAnalytics,
    ObligationType, RecurrencePattern, ObligationStatus,
    RenewalType, RenewalAction, ApprovalStatus, DraftingContractStatus,
    SignatureRequest, SignatureRequestStatus
)
from models.clm import User, CalendarEvent, CLMEventType
from services.notifications import NotificationService

logger = logging.getLogger("lexdocx.services.contract_management")
groq_client = AsyncGroq(api_key=GROQ_API_KEY)
LLM_MODEL = "llama-3.3-70b-versatile"

def parse_json_from_llm(raw_text: str) -> Dict[str, Any]:
    """Helper to extract and parse JSON from LLM response."""
    cleaned = raw_text.strip()
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    elif cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    cleaned = cleaned.strip()

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx != -1 and end_idx != -1:
        cleaned = cleaned[start_idx:end_idx + 1]

    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as e:
        logger.error(f"JSON decode error: {e}. Raw response: {raw_text}")
        return {}

class ContractManagementService:

    @staticmethod
    async def extract_obligations(contract_id: uuid.UUID, db: AsyncSession) -> List[ContractObligation]:
        """
        AI extraction of contractual obligations from agreement markdown text.
        """
        contract_q = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_q)).scalar_one_or_none()
        if not contract:
            logger.error(f"Contract {contract_id} not found for obligation extraction.")
            return []

        prompt = f"""
        Extract all contractual obligations from this agreement.
        Return JSON format ONLY. Do not output anything else.
        Return JSON:
        {{
          "obligations": [
            {{
              "title": "string",
              "description": "string",
              "obligation_type": "Deliverable|Payment|Notice|Renewal|Reporting|Compliance|Restriction|Milestone|Other",
              "responsible_party": "string",
              "due_date": "YYYY-MM-DD or null",
              "is_recurring": bool,
              "recurrence_pattern": "Monthly|Quarterly|Annual|Custom or null"
            }}
          ]
        }}

        Here is the contract text:
        {contract.body_markdown}
        """

        try:
            response = await groq_client.chat.completions.create(
                model=LLM_MODEL,
                messages=[
                    {"role": "system", "content": "You are a professional legal AI assistant that extracts contract obligations as structured JSON."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.1,
                response_format={"type": "json_object"}
            )
            raw_content = response.choices[0].message.content
            parsed = parse_json_from_llm(raw_content)
            obligations_data = parsed.get("obligations", [])

            created_obligations = []
            for item in obligations_data:
                # Map strings to standard enums or fallback
                obj_type_str = item.get("obligation_type", "Other")
                if obj_type_str not in [e.value for e in ObligationType]:
                    obj_type_str = "Other"
                
                rec_pattern_str = item.get("recurrence_pattern")
                if rec_pattern_str and rec_pattern_str not in [e.value for e in RecurrencePattern]:
                    rec_pattern_str = None

                due_date_val = None
                due_date_str = item.get("due_date")
                if due_date_str:
                    try:
                        due_date_val = datetime.strptime(due_date_str.split("T")[0], "%Y-%m-%d").date()
                    except ValueError:
                        pass

                ob = ContractObligation(
                    id=uuid.uuid4(),
                    contract_id=contract_id,
                    title=item.get("title", "Obligation"),
                    description=item.get("description", ""),
                    obligation_type=ObligationType(obj_type_str),
                    responsible_party=item.get("responsible_party", "Unspecified"),
                    due_date=due_date_val,
                    is_recurring=bool(item.get("is_recurring", False)),
                    recurrence_pattern=RecurrencePattern(rec_pattern_str) if rec_pattern_str else None,
                    status=ObligationStatus.Pending,
                    extracted_by_ai=True
                )
                db.add(ob)
                created_obligations.append(ob)

            await db.commit()
            return created_obligations

        except Exception as e:
            logger.error(f"Error in extract_obligations for contract {contract_id}: {str(e)}", exc_info=True)
            return []

    @staticmethod
    async def setup_renewal_tracker(contract_id: uuid.UUID, db: AsyncSession) -> Optional[ContractRenewalTracker]:
        """
        Setup renewal tracker for a contract and schedule associated calendar events.
        """
        contract_q = select(Contract).where(Contract.id == contract_id)
        contract = (await db.execute(contract_q)).scalar_one_or_none()
        if not contract or not contract.expiry_date:
            logger.warning(f"Contract {contract_id} not found or has no expiry date; skipping renewal tracker.")
            return None

        # Check if renewal tracker already exists
        existing_q = select(ContractRenewalTracker).where(ContractRenewalTracker.contract_id == contract_id)
        tracker = (await db.execute(existing_q)).scalar_one_or_none()

        notice_period = contract.notice_period_days or 0
        notice_required_by = contract.expiry_date - timedelta(days=notice_period)
        
        renewal_type = RenewalType.AutoRenew if contract.auto_renewal else RenewalType.ManualRenew

        if tracker:
            tracker.renewal_type = renewal_type
            tracker.expiry_date = contract.expiry_date
            tracker.notice_required_by = notice_required_by
            tracker.notice_period_days = notice_period
        else:
            tracker = ContractRenewalTracker(
                id=uuid.uuid4(),
                contract_id=contract_id,
                renewal_type=renewal_type,
                expiry_date=contract.expiry_date,
                notice_required_by=notice_required_by,
                notice_period_days=notice_period,
                action_taken=RenewalAction.Pending
            )
            db.add(tracker)

        await db.flush()

        # Remove existing renewal window calendar events for this contract to prevent duplicates
        del_stmt = select(CalendarEvent).where(
            and_(
                CalendarEvent.contract_id == contract_id,
                CalendarEvent.event_type == CLMEventType.RenewalWindow
            )
        )
        existing_events = (await db.execute(del_stmt)).scalars().all()
        for ev in existing_events:
            await db.delete(ev)

        # Schedule new calendar event triggers: 90, 60, 30, 7 days before expiry
        days_milestones = [90, 60, 30, 7]
        for days in days_milestones:
            trigger_date = contract.expiry_date - timedelta(days=days)
            # Only schedule if the trigger date is in the future
            if trigger_date >= date.today():
                evt = CalendarEvent(
                    id=uuid.uuid4(),
                    contract_id=contract_id,
                    matter_id=contract.matter_id,
                    event_type=CLMEventType.RenewalWindow,
                    event_date=trigger_date,
                    title=f"{days}-Day Renewal Alert: {contract.title}",
                    description=f"Automated renewal milestone reminder {days} days prior to contract expiry.",
                    is_notified=False
                )
                db.add(evt)

        await db.commit()
        return tracker

    @staticmethod
    async def run_renewal_reminders(db: AsyncSession) -> Dict[str, int]:
        """
        Check for pending renewal trackers and send email notifications if milestones are hit.
        """
        today = date.today()
        # Fetch trackers with action_taken == Pending
        stmt = select(ContractRenewalTracker).where(ContractRenewalTracker.action_taken == RenewalAction.Pending).options(
            selectinload(ContractRenewalTracker.contract)
        )
        trackers = (await db.execute(stmt)).scalars().all()

        reminders_sent = 0
        for tracker in trackers:
            contract = tracker.contract
            if not contract or not tracker.expiry_date:
                continue

            days_left = (tracker.expiry_date - today).days

            # Send reminders based on days left
            if days_left <= 7 and not tracker.reminder_7_days_sent:
                await ContractManagementService.send_renewal_reminder(contract, days_left, "URGENT", db)
                tracker.reminder_7_days_sent = True
                reminders_sent += 1
            elif days_left <= 30 and not tracker.reminder_30_days_sent:
                await ContractManagementService.send_renewal_reminder(contract, days_left, "IMPORTANT", db)
                tracker.reminder_30_days_sent = True
                reminders_sent += 1
            elif days_left <= 60 and not tracker.reminder_60_days_sent:
                await ContractManagementService.send_renewal_reminder(contract, days_left, "NOTICE", db)
                tracker.reminder_60_days_sent = True
                reminders_sent += 1
            elif days_left <= 90 and not tracker.reminder_90_days_sent:
                await ContractManagementService.send_renewal_reminder(contract, days_left, "INFO", db)
                tracker.reminder_90_days_sent = True
                reminders_sent += 1

        await db.commit()
        return {"reminders_sent": reminders_sent}

    @staticmethod
    async def send_renewal_reminder(contract: Contract, days_left: int, urgency: str, db: AsyncSession):
        """
        Send a renewal warning notification email to assignee and admin users.
        """
        # Load Admin emails
        admin_q = select(User).where(User.role == "ADMIN")
        admins = (await db.execute(admin_q)).scalars().all()
        recipients = [admin.email for admin in admins if admin.email]

        # Add assignee if exists
        if contract.assigned_to:
            assignee_q = select(User).where(User.id == contract.assigned_to)
            assignee = (await db.execute(assignee_q)).scalar_one_or_none()
            if assignee and assignee.email and assignee.email not in recipients:
                recipients.append(assignee.email)

        if not recipients:
            logger.warning(f"No recipients found for renewal warning for contract {contract.id}")
            return

        subject = f"[{urgency}] Contract Expiring in {days_left} days — {contract.title}"
        
        # Determine notice date
        notice_deadline_str = "None"
        if contract.expiry_date and contract.notice_period_days:
            notice_date = contract.expiry_date - timedelta(days=contract.notice_period_days)
            notice_deadline_str = notice_date.strftime("%B %d, %Y")

        html_body = f"""
        <html>
            <body style="font-family: Arial, sans-serif; color: #1b1b1e; line-height: 1.6;">
                <h2 style="color: #031635;">Contract Renewal Alert ({urgency})</h2>
                <p>The following contract is approaching its expiration date:</p>
                <div style="background-color: #f5f3f6; border-left: 4px solid #bd8a12; padding: 15px; margin: 15px 0;">
                    <p style="margin: 4px 0;"><b>Title:</b> {contract.title}</p>
                    <p style="margin: 4px 0;"><b>Contract Number:</b> {contract.contract_number}</p>
                    <p style="margin: 4px 0;"><b>Expiry Date:</b> <span style="color: #d9383a; font-weight: bold;">{contract.expiry_date.strftime("%B %d, %Y") if contract.expiry_date else "N/A"}</span></p>
                    <p style="margin: 4px 0;"><b>Notice Deadline:</b> {notice_deadline_str}</p>
                    <p style="margin: 4px 0;"><b>Days Remaining:</b> {days_left}</p>
                </div>
                <p>Please take action to renew, extend, or let this contract expire by visiting the management dashboard:</p>
                <p>
                    <a href="http://localhost:3000/management/contracts/{str(contract.id)}" 
                       style="display: inline-block; background-color: #031635; color: white; padding: 10px 20px; text-decoration: none; border-radius: 4px; font-weight: bold;">
                       Take Action
                    </a>
                </p>
                <hr style="border: 0; border-top: 1px solid #e4e2e5; margin-top: 30px;">
                <p style="font-size: 11px; color: #75777f;">LexDocx CLM Automated Notifications Engine</p>
            </body>
        </html>
        """

        try:
            notifier = NotificationService()
            import asyncio
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(
                None, notifier._send_email_sync, recipients, subject, html_body
            )
            logger.info(f"Renewal warning sent for contract {contract.id} to {recipients}")
        except Exception as e:
            logger.error(f"Failed to send renewal warning for contract {contract.id}: {str(e)}")

    @staticmethod
    async def compute_analytics(db: AsyncSession) -> ContractAnalytics:
        """
        Aggregate and store daily CLM intelligence analytics snapshot.
        """
        today = date.today()

        # 1. Total Contracts
        total_q = await db.execute(select(func.count(Contract.id)))
        total_contracts = total_q.scalar() or 0

        # 2. Counts By Status
        status_q = await db.execute(
            select(Contract.status, func.count(Contract.id)).group_by(Contract.status)
        )
        by_status = {r[0].value if hasattr(r[0], "value") else str(r[0]): r[1] for r in status_q.all()}

        # 3. Counts By Category
        cat_q = await db.execute(
            select(Contract.category, func.count(Contract.id)).group_by(Contract.category)
        )
        by_category = {r[0].value if hasattr(r[0], "value") else str(r[0]): r[1] for r in cat_q.all()}

        # 4. Total Value for Active/Executed Contracts
        # Sum value for non-Draft, non-Archived contracts
        active_statuses = [
            DraftingContractStatus.InternalReview,
            DraftingContractStatus.LegalReview,
            DraftingContractStatus.Negotiation,
            DraftingContractStatus.PendingSignature,
            DraftingContractStatus.PartiallyExecuted,
            DraftingContractStatus.FullyExecuted
        ]
        val_q = await db.execute(
            select(func.sum(Contract.contract_value)).where(Contract.status.in_(active_statuses))
        )
        total_value = float(val_q.scalar() or 0.0)

        # 5. Executed in Last 30 Days
        date_30_days_ago = datetime.utcnow() - timedelta(days=30)
        executed_q = await db.execute(
            select(func.count(Contract.id)).where(
                and_(
                    Contract.status == DraftingContractStatus.FullyExecuted,
                    Contract.executed_at >= date_30_days_ago
                )
            )
        )
        executed_this_period = executed_q.scalar() or 0

        # 6. Expired in Last 30 Days
        expired_q = await db.execute(
            select(func.count(Contract.id)).where(
                and_(
                    Contract.status == DraftingContractStatus.Expired,
                    Contract.expiry_date >= date_30_days_ago.date(),
                    Contract.expiry_date <= today
                )
            )
        )
        expired_this_period = expired_q.scalar() or 0

        # 7. Avg Cycle Time (created_at to executed_at in days)
        cycle_stmt = select(Contract.created_at, Contract.executed_at).where(
            and_(
                Contract.executed_at.isnot(None),
                Contract.status == DraftingContractStatus.FullyExecuted
            )
        )
        cycle_res = await db.execute(cycle_stmt)
        rows = cycle_res.all()
        cycle_times = [(r[1] - r[0]).total_seconds() / 86400.0 for r in rows if r[1] and r[0]]
        avg_cycle_time_days = float(sum(cycle_times) / len(cycle_times)) if cycle_times else 0.0

        # 8. Signature Completion Rate
        sig_all_q = await db.execute(select(func.count(SignatureRequest.id)))
        sig_all = sig_all_q.scalar() or 0
        sig_done_q = await db.execute(
            select(func.count(SignatureRequest.id)).where(SignatureRequest.status == SignatureRequestStatus.Signed)
        )
        sig_done = sig_done_q.scalar() or 0
        signature_completion_rate = float(sig_done / sig_all) if sig_all > 0 else 1.0

        # 9. Contracts Expiring in Next 30 Days
        exp_30_q = await db.execute(
            select(func.count(Contract.id)).where(
                and_(
                    Contract.expiry_date >= today,
                    Contract.expiry_date <= today + timedelta(days=30),
                    Contract.status != DraftingContractStatus.Expired,
                    Contract.status != DraftingContractStatus.Terminated,
                    Contract.status != DraftingContractStatus.Archived
                )
            )
        )
        contracts_expiring_30_days = exp_30_q.scalar() or 0

        # 10. Overdue Obligations
        overdue_q = await db.execute(
            select(func.count(ContractObligation.id)).where(
                and_(
                    ContractObligation.status != ObligationStatus.Completed,
                    ContractObligation.status != ObligationStatus.Waived,
                    ContractObligation.due_date < today
                )
            )
        )
        overdue_obligations = overdue_q.scalar() or 0

        # Upsert Analytics entry for today
        existing_stmt = select(ContractAnalytics).where(ContractAnalytics.period_date == today)
        analytics = (await db.execute(existing_stmt)).scalar_one_or_none()

        if analytics:
            analytics.total_contracts = total_contracts
            analytics.by_status = by_status
            analytics.by_category = by_category
            analytics.total_value = total_value
            analytics.executed_this_period = executed_this_period
            analytics.expired_this_period = expired_this_period
            analytics.avg_cycle_time_days = avg_cycle_time_days
            analytics.signature_completion_rate = signature_completion_rate
            analytics.contracts_expiring_30_days = contracts_expiring_30_days
            analytics.overdue_obligations = overdue_obligations
        else:
            analytics = ContractAnalytics(
                id=uuid.uuid4(),
                period_date=today,
                total_contracts=total_contracts,
                by_status=by_status,
                by_category=by_category,
                total_value=total_value,
                executed_this_period=executed_this_period,
                expired_this_period=expired_this_period,
                avg_cycle_time_days=avg_cycle_time_days,
                signature_completion_rate=signature_completion_rate,
                contracts_expiring_30_days=contracts_expiring_30_days,
                overdue_obligations=overdue_obligations
            )
            db.add(analytics)

        await db.commit()
        return analytics
