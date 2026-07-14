import uuid
import csv
from io import StringIO
from datetime import datetime, date, timedelta
from typing import Dict, Any, Optional, List
from fastapi import APIRouter, Depends, HTTPException, status, Query, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_, desc, asc
from sqlalchemy.orm import selectinload
from pydantic import BaseModel

from core.rbac import get_db, get_current_user, RoleChecker
from models.contracts import (
    Contract, ContractObligation, ContractRenewalTracker, 
    ContractApprovalWorkflow, ContractTag, ContractAnalytics,
    ObligationType, RecurrencePattern, ObligationStatus,
    RenewalType, RenewalAction, ApprovalStatus, DraftingContractStatus,
    SignatureRequest, SignatureRequestStatus, ContractAuditLog, 
    DraftingAuditEventType, ContractCategory, ContractType
)
from models.clm import User, CalendarEvent, CLMEventType
from services.contract_management import ContractManagementService

router = APIRouter(prefix="/management", tags=["Contract Management"])

# ─── PYDANTIC REQUEST SCHEMAS ───

class StatusUpdateSchema(BaseModel):
    status: DraftingContractStatus
    reason: Optional[str] = None

class ObligationCreateSchema(BaseModel):
    title: str
    description: str
    obligation_type: ObligationType
    responsible_party: str
    due_date: Optional[date] = None
    is_recurring: bool = False
    recurrence_pattern: Optional[RecurrencePattern] = None
    assigned_to: Optional[str] = None
    notes: Optional[str] = None

class ObligationUpdateSchema(BaseModel):
    status: Optional[ObligationStatus] = None
    due_date: Optional[date] = None
    assigned_to: Optional[str] = None
    notes: Optional[str] = None

class RenewalSchema(BaseModel):
    action: str  # "Renew", "NotRenew", "Extend"
    notes: Optional[str] = None
    extension_date: Optional[date] = None

class TagSchema(BaseModel):
    tag_name: str
    color: str

class ApprovalActionSchema(BaseModel):
    action: str  # "Approve", "Reject"
    comments: Optional[str] = None

class TerminateSchema(BaseModel):
    reason: str
    termination_date: date
    send_notice: bool = False


# ─── ENDPOINTS ───

@router.get("/dashboard")
async def get_management_dashboard(
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Get contract management dashboard KPI cards, attention alerts, and overview tables.
    """
    today = date.today()

    # Get latest analytics or compute if empty
    latest_analytics_q = select(ContractAnalytics).order_by(desc(ContractAnalytics.period_date)).limit(1)
    analytics = (await db.execute(latest_analytics_q)).scalar_one_or_none()
    if not analytics:
        analytics = await ContractManagementService.compute_analytics(db)

    # 1. Expiring contracts (< 30 days left)
    expiring_q = select(Contract).where(
        and_(
            Contract.expiry_date >= today,
            Contract.expiry_date <= today + timedelta(days=30),
            Contract.status != DraftingContractStatus.Expired,
            Contract.status != DraftingContractStatus.Terminated,
            Contract.status != DraftingContractStatus.Archived
        )
    ).order_by(asc(Contract.expiry_date)).limit(10)
    exp_contracts = (await db.execute(expiring_q)).scalars().all()

    # 2. Overdue obligations
    overdue_obligations_q = select(ContractObligation).where(
        and_(
            ContractObligation.status != ObligationStatus.Completed,
            ContractObligation.status != ObligationStatus.Waived,
            ContractObligation.due_date < today
        )
    ).options(selectinload(ContractObligation.contract)).order_by(asc(ContractObligation.due_date)).limit(10)
    overdue_obs = (await db.execute(overdue_obligations_q)).scalars().all()

    # 3. Needs Attention Alerts (sorted by priority)
    # A. Expiring < 7 days (critical)
    exp_crit_q = select(Contract).where(
        and_(
            Contract.expiry_date >= today,
            Contract.expiry_date <= today + timedelta(days=7),
            Contract.status != DraftingContractStatus.Expired,
            Contract.status != DraftingContractStatus.Terminated,
            Contract.status != DraftingContractStatus.Archived
        )
    ).options(selectinload(Contract.renewal_tracker))
    exp_crit = (await db.execute(exp_crit_q)).scalars().all()

    # B. Pending approvals for current user
    pending_app_q = select(ContractApprovalWorkflow).where(
        and_(
            ContractApprovalWorkflow.status == ApprovalStatus.Pending,
            ContractApprovalWorkflow.approver_id == user.id
        )
    ).options(selectinload(ContractApprovalWorkflow.contract))
    pending_approvals = (await db.execute(pending_app_q)).scalars().all()

    # C. Overdue signature requests
    overdue_sig_q = select(SignatureRequest).where(
        and_(
            SignatureRequest.status == SignatureRequestStatus.Pending,
            SignatureRequest.token_expiry < datetime.utcnow()
        )
    ).options(selectinload(SignatureRequest.contract))
    overdue_sigs = (await db.execute(overdue_sig_q)).scalars().all()

    return {
        "analytics": {
            "total_contracts": analytics.total_contracts,
            "by_status": analytics.by_status,
            "by_category": analytics.by_category,
            "total_value": float(analytics.total_value),
            "executed_this_period": analytics.executed_this_period,
            "expired_this_period": analytics.expired_this_period,
            "avg_cycle_time_days": analytics.avg_cycle_time_days,
            "signature_completion_rate": analytics.signature_completion_rate,
            "contracts_expiring_30_days": analytics.contracts_expiring_30_days,
            "overdue_obligations": analytics.overdue_obligations
        },
        "expiring_contracts": [
            {
                "id": c.id,
                "title": c.title,
                "contract_number": c.contract_number,
                "counterparty": c.parties[0].get("name", "Unknown") if c.parties else "N/A",
                "expiry_date": c.expiry_date.isoformat() if c.expiry_date else None,
                "value": float(c.contract_value) if c.contract_value else 0.0,
                "days_left": (c.expiry_date - today).days if c.expiry_date else 0
            } for c in exp_contracts
        ],
        "overdue_obligations": [
            {
                "id": o.id,
                "title": o.title,
                "description": o.description,
                "contract_title": o.contract.title,
                "contract_id": o.contract_id,
                "due_date": o.due_date.isoformat() if o.due_date else None,
                "responsible_party": o.responsible_party
            } for o in overdue_obs
        ],
        "needs_attention": {
            "expiring_soon_critical": [
                {
                    "id": c.id,
                    "title": c.title,
                    "expiry_date": c.expiry_date.isoformat(),
                    "days_left": (c.expiry_date - today).days,
                    "notice_deadline": c.renewal_tracker.notice_required_by.isoformat() if c.renewal_tracker else None
                } for c in exp_crit
            ],
            "pending_approvals": [
                {
                    "workflow_id": w.id,
                    "contract_id": w.contract_id,
                    "contract_title": w.contract.title,
                    "step_number": w.step_number,
                    "approver_role": w.approver_role,
                    "deadline": w.deadline.isoformat() if w.deadline else None
                } for w in pending_approvals
            ],
            "overdue_signatures": [
                {
                    "request_id": s.id,
                    "contract_id": s.contract_id,
                    "contract_title": s.contract.title,
                    "signer_name": s.signer_name,
                    "signer_email": s.signer_email,
                    "expired_at": s.token_expiry.isoformat()
                } for s in overdue_sigs
            ]
        }
    }


@router.get("/contracts/")
async def get_all_contracts(
    status: Optional[str] = None,
    category: Optional[str] = None,
    assigned_to: Optional[str] = None,
    matter_id: Optional[str] = None,
    expiring_in_days: Optional[int] = None,
    value_min: Optional[float] = None,
    value_max: Optional[float] = None,
    has_overdue_obligations: Optional[bool] = None,
    tags: Optional[str] = None,
    search: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Search and filter repositories of all drafting studio contracts.
    """
    query = select(Contract).options(
        selectinload(Contract.tags),
        selectinload(Contract.assignee),
        selectinload(Contract.signature_requests),
        selectinload(Contract.renewal_tracker)
    )

    # 1. Filters
    if status:
        status_list = [s.strip() for s in status.split(",")]
        query = query.where(Contract.status.in_(status_list))
    if category:
        cat_list = [c.strip() for c in category.split(",")]
        query = query.where(Contract.category.in_(cat_list))
    if assigned_to:
        query = query.where(Contract.assigned_to == assigned_to)
    if matter_id:
        query = query.where(Contract.matter_id == matter_id)
    if expiring_in_days is not None:
        today = date.today()
        query = query.where(
            and_(
                Contract.expiry_date >= today,
                Contract.expiry_date <= today + timedelta(days=expiring_in_days)
            )
        )
    if value_min is not None:
        query = query.where(Contract.contract_value >= value_min)
    if value_max is not None:
        query = query.where(Contract.contract_value <= value_max)

    if has_overdue_obligations:
        today = date.today()
        overdue_subq = select(ContractObligation.contract_id).where(
            and_(
                ContractObligation.status != ObligationStatus.Completed,
                ContractObligation.status != ObligationStatus.Waived,
                ContractObligation.due_date < today
            )
        ).scalar_subquery()
        query = query.where(Contract.id.in_(overdue_subq))

    if tags:
        tag_list = [t.strip() for t in tags.split(",")]
        tag_subq = select(ContractTag.contract_id).where(ContractTag.tag_name.in_(tag_list)).scalar_subquery()
        query = query.where(Contract.id.in_(tag_subq))

    if search:
        search_pattern = f"%{search}%"
        # Search title, contract number, governing law
        query = query.where(
            or_(
                Contract.title.ilike(search_pattern),
                Contract.contract_number.ilike(search_pattern),
                Contract.governing_law.ilike(search_pattern)
            )
        )

    # 2. Sorting
    sort_column = getattr(Contract, sort_by, Contract.created_at)
    if sort_dir == "asc":
        query = query.order_by(asc(sort_column))
    else:
        query = query.order_by(desc(sort_column))

    # Pagination count
    count_stmt = select(func.count()).select_from(query.subquery())
    total_count = (await db.execute(count_stmt)).scalar() or 0

    # Limit & offset
    query = query.offset((page - 1) * page_size).limit(page_size)
    contracts = (await db.execute(query)).scalars().all()

    return {
        "total": total_count,
        "page": page,
        "page_size": page_size,
        "contracts": [
            {
                "id": c.id,
                "contract_number": c.contract_number,
                "title": c.title,
                "category": c.category.value,
                "contract_type": c.contract_type.value,
                "status": c.status.value,
                "contract_value": float(c.contract_value) if c.contract_value else 0.0,
                "currency": c.currency,
                "expiry_date": c.expiry_date.isoformat() if c.expiry_date else None,
                "assigned_to": c.assigned_to,
                "assignee_name": f"{c.assignee.firstName} {c.assignee.lastName}" if c.assignee else None,
                "tags": [{"id": t.id, "name": t.tag_name, "color": t.color} for t in c.tags],
                "signature_progress": {
                    "signed": sum(1 for s in c.signature_requests if s.status == SignatureRequestStatus.Signed),
                    "total": len(c.signature_requests)
                }
            } for c in contracts
        ]
    }


@router.get("/contracts/{id}")
async def get_contract_management_details(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Get detailed contract metadata, approval workflows, signatures, and obligations for management view.
    """
    query = select(Contract).where(Contract.id == id).options(
        selectinload(Contract.tags),
        selectinload(Contract.assignee),
        selectinload(Contract.renewal_tracker),
        selectinload(Contract.signature_requests),
        selectinload(Contract.approval_workflows).selectinload(ContractApprovalWorkflow.approver),
        selectinload(Contract.audit_logs).selectinload(ContractAuditLog.actor)
    )
    contract = (await db.execute(query)).scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    # Fetch obligations separately
    ob_q = select(ContractObligation).where(ContractObligation.contract_id == id).options(
        selectinload(ContractObligation.assignee)
    )
    obligations = (await db.execute(ob_q)).scalars().all()

    return {
        "contract": {
            "id": contract.id,
            "contract_number": contract.contract_number,
            "title": contract.title,
            "matter_id": contract.matter_id,
            "category": contract.category.value,
            "contract_type": contract.contract_type.value,
            "status": contract.status.value,
            "body_markdown": contract.body_markdown,
            "body_html": contract.body_html,
            "governing_law": contract.governing_law,
            "jurisdiction": contract.jurisdiction,
            "effective_date": contract.effective_date.isoformat() if contract.effective_date else None,
            "expiry_date": contract.expiry_date.isoformat() if contract.expiry_date else None,
            "auto_renewal": contract.auto_renewal,
            "auto_renewal_days": contract.auto_renewal_days,
            "notice_period_days": contract.notice_period_days,
            "contract_value": float(contract.contract_value) if contract.contract_value else 0.0,
            "currency": contract.currency,
            "parties": contract.parties,
            "created_at": contract.created_at.isoformat(),
            "executed_at": contract.executed_at.isoformat() if contract.executed_at else None,
            "assigned_to": contract.assigned_to,
            "assignee_name": f"{contract.assignee.firstName} {contract.assignee.lastName}" if contract.assignee else None,
        },
        "tags": [{"id": t.id, "name": t.tag_name, "color": t.color} for t in contract.tags],
        "renewal_tracker": {
            "id": contract.renewal_tracker.id,
            "renewal_type": contract.renewal_tracker.renewal_type.value,
            "expiry_date": contract.renewal_tracker.expiry_date.isoformat(),
            "notice_required_by": contract.renewal_tracker.notice_required_by.isoformat(),
            "notice_period_days": contract.renewal_tracker.notice_period_days,
            "action_taken": contract.renewal_tracker.action_taken.value,
            "reminder_90_sent": contract.renewal_tracker.reminder_90_days_sent,
            "reminder_60_sent": contract.renewal_tracker.reminder_60_days_sent,
            "reminder_30_sent": contract.renewal_tracker.reminder_30_days_sent,
            "reminder_7_sent": contract.renewal_tracker.reminder_7_days_sent,
            "notes": contract.renewal_tracker.notes
        } if contract.renewal_tracker else None,
        "signature_requests": [
            {
                "id": s.id,
                "signer_name": s.signer_name,
                "signer_email": s.signer_email,
                "signer_role": s.signer_role,
                "status": s.status.value,
                "signed_at": s.signed_at.isoformat() if s.signed_at else None,
                "last_reminder_at": s.last_reminder_sent_at.isoformat() if s.last_reminder_sent_at else None,
                "declined_reason": s.declined_reason
            } for s in contract.signature_requests
        ],
        "approval_workflow": [
            {
                "id": w.id,
                "step_number": w.step_number,
                "approver_name": f"{w.approver.firstName} {w.approver.lastName}",
                "approver_role": w.approver_role,
                "status": w.status.value,
                "comments": w.comments,
                "action_date": w.action_date.isoformat() if w.action_date else None,
                "deadline": w.deadline.isoformat() if w.deadline else None
            } for w in contract.approval_workflows
        ],
        "obligations": [
            {
                "id": o.id,
                "title": o.title,
                "description": o.description,
                "obligation_type": o.obligation_type.value,
                "responsible_party": o.responsible_party,
                "due_date": o.due_date.isoformat() if o.due_date else None,
                "is_recurring": o.is_recurring,
                "recurrence_pattern": o.recurrence_pattern.value if o.recurrence_pattern else None,
                "status": o.status.value,
                "assigned_to": o.assigned_to,
                "assignee_name": f"{o.assignee.firstName} {o.assignee.lastName}" if o.assignee else None,
                "notes": o.notes,
                "extracted_by_ai": o.extracted_by_ai
            } for o in obligations
        ],
        "audit_logs": [
            {
                "id": l.id,
                "event_type": l.event_type.value,
                "actor": f"{l.actor.firstName} {l.actor.lastName}" if l.actor else (l.performed_by_external or "System"),
                "metadata": l.event_metadata,
                "created_at": l.created_at.isoformat()
            } for l in sorted(contract.audit_logs, key=lambda x: x.created_at, reverse=True)[:20]
        ]
    }


@router.patch("/contracts/{id}/status")
async def update_contract_status(
    id: uuid.UUID,
    payload: StatusUpdateSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Advance or change a contract's status manually with audit logger tracking.
    """
    contract_q = select(Contract).where(Contract.id == id)
    contract = (await db.execute(contract_q)).scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    old_status = contract.status
    contract.status = payload.status

    # Save audit log
    log = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=contract.id,
        event_type=DraftingAuditEventType.Edited,
        performed_by=user.id,
        event_metadata={
            "action": "Status Change",
            "old_status": old_status.value,
            "new_status": payload.status.value,
            "reason": payload.reason
        }
    )
    db.add(log)
    await db.commit()

    return {"detail": "Status updated successfully", "old_status": old_status, "new_status": payload.status}


@router.get("/obligations")
async def get_all_obligations(
    status: Optional[ObligationStatus] = None,
    obligation_type: Optional[ObligationType] = None,
    responsible_party: Optional[str] = None,
    assigned_to: Optional[str] = None,
    due_date_start: Optional[date] = None,
    due_date_end: Optional[date] = None,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Get obligations across all contracts with rich filtering.
    """
    query = select(ContractObligation).options(
        selectinload(ContractObligation.contract),
        selectinload(ContractObligation.assignee)
    )
    if status:
        query = query.where(ContractObligation.status == status)
    if obligation_type:
        query = query.where(ContractObligation.obligation_type == obligation_type)
    if responsible_party:
        query = query.where(ContractObligation.responsible_party == responsible_party)
    if assigned_to:
        query = query.where(ContractObligation.assigned_to == assigned_to)
    if due_date_start:
        query = query.where(ContractObligation.due_date >= due_date_start)
    if due_date_end:
        query = query.where(ContractObligation.due_date <= due_date_end)

    query = query.order_by(asc(ContractObligation.due_date))
    res = (await db.execute(query)).scalars().all()
    return [
        {
            "id": o.id,
            "title": o.title,
            "description": o.description,
            "obligation_type": o.obligation_type.value,
            "responsible_party": o.responsible_party,
            "due_date": o.due_date.isoformat() if o.due_date else None,
            "is_recurring": o.is_recurring,
            "recurrence_pattern": o.recurrence_pattern.value if o.recurrence_pattern else None,
            "status": o.status.value,
            "assigned_to": o.assigned_to,
            "assignee_name": f"{o.assignee.firstName} {o.assignee.lastName}" if o.assignee else None,
            "contract_id": o.contract_id,
            "contract_title": o.contract.title,
            "notes": o.notes,
            "extracted_by_ai": o.extracted_by_ai
        } for o in res
    ]


@router.post("/contracts/{id}/obligations/extract")
async def extract_contract_obligations(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Manually trigger AI extraction of obligations.
    """
    obs = await ContractManagementService.extract_obligations(id, db)
    return {"detail": f"Extracted {len(obs)} obligations", "obligations_count": len(obs)}


@router.get("/contracts/{id}/obligations")
async def get_contract_obligations(
    id: uuid.UUID,
    status: Optional[ObligationStatus] = None,
    responsible_party: Optional[str] = None,
    due_date_start: Optional[date] = None,
    due_date_end: Optional[date] = None,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Get obligations for a single contract with optional filters.
    """
    query = select(ContractObligation).where(ContractObligation.contract_id == id).options(
        selectinload(ContractObligation.assignee)
    )
    if status:
        query = query.where(ContractObligation.status == status)
    if responsible_party:
        query = query.where(ContractObligation.responsible_party == responsible_party)
    if due_date_start:
        query = query.where(ContractObligation.due_date >= due_date_start)
    if due_date_end:
        query = query.where(ContractObligation.due_date <= due_date_end)

    res = (await db.execute(query)).scalars().all()
    return [
        {
            "id": o.id,
            "title": o.title,
            "description": o.description,
            "obligation_type": o.obligation_type.value,
            "responsible_party": o.responsible_party,
            "due_date": o.due_date.isoformat() if o.due_date else None,
            "is_recurring": o.is_recurring,
            "recurrence_pattern": o.recurrence_pattern.value if o.recurrence_pattern else None,
            "status": o.status.value,
            "assigned_to": o.assigned_to,
            "assignee_name": f"{o.assignee.firstName} {o.assignee.lastName}" if o.assignee else None,
            "notes": o.notes,
            "extracted_by_ai": o.extracted_by_ai
        } for o in res
    ]


@router.post("/contracts/{id}/obligations")
async def create_obligation_manually(
    id: uuid.UUID,
    payload: ObligationCreateSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Manually add an obligation to a contract.
    """
    contract_q = select(Contract).where(Contract.id == id)
    contract = (await db.execute(contract_q)).scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    ob = ContractObligation(
        id=uuid.uuid4(),
        contract_id=id,
        title=payload.title,
        description=payload.description,
        obligation_type=payload.obligation_type,
        responsible_party=payload.responsible_party,
        due_date=payload.due_date,
        is_recurring=payload.is_recurring,
        recurrence_pattern=payload.recurrence_pattern,
        status=ObligationStatus.Pending,
        assigned_to=payload.assigned_to,
        notes=payload.notes,
        extracted_by_ai=False
    )
    db.add(ob)
    await db.commit()
    await db.refresh(ob)
    return {"detail": "Obligation created", "id": ob.id}


@router.patch("/obligations/{id}")
async def update_obligation_status_or_details(
    id: uuid.UUID,
    payload: ObligationUpdateSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Update specific attributes of an obligation.
    """
    ob_q = select(ContractObligation).where(ContractObligation.id == id)
    ob = (await db.execute(ob_q)).scalar_one_or_none()
    if not ob:
        raise HTTPException(status_code=404, detail="Obligation not found")

    if payload.status is not None:
        ob.status = payload.status
        if payload.status == ObligationStatus.Completed:
            ob.completion_date = date.today()
    if payload.due_date is not None:
        ob.due_date = payload.due_date
    if payload.assigned_to is not None:
        ob.assigned_to = payload.assigned_to
    if payload.notes is not None:
        ob.notes = payload.notes

    ob.updated_at = datetime.utcnow()
    await db.commit()
    return {"detail": "Obligation updated successfully"}


@router.post("/contracts/{id}/renewal")
async def execute_renewal_action(
    id: uuid.UUID,
    payload: RenewalSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Renew, extend, or terminate a contract via the renewal panel.
    """
    contract_q = select(Contract).where(Contract.id == id).options(
        selectinload(Contract.renewal_tracker)
    )
    contract = (await db.execute(contract_q)).scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    tracker = contract.renewal_tracker
    if not tracker:
        # Create a tracker on the fly if missing
        tracker = await ContractManagementService.setup_renewal_tracker(id, db)

    tracker.action_taken = RenewalAction(payload.action)
    tracker.action_date = date.today()
    tracker.action_taken_by = user.id
    tracker.notes = payload.notes

    # Audit logging
    log = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=id,
        event_type=DraftingAuditEventType.Edited,
        performed_by=user.id,
        event_metadata={"action": f"Renewal Action: {payload.action}", "notes": payload.notes}
    )
    db.add(log)

    if payload.action == "Renew":
        # Clone contract as new draft
        new_number = f"{contract.contract_number}-REV-{uuid.uuid4().hex[:4].upper()}"
        cloned = Contract(
            id=uuid.uuid4(),
            contract_number=new_number,
            title=f"{contract.title} (Renewed)",
            matter_id=contract.matter_id,
            template_id=contract.template_id,
            category=contract.category,
            contract_type=contract.contract_type,
            status=DraftingContractStatus.Draft,
            body_markdown=contract.body_markdown,
            body_html=contract.body_html,
            governing_law=contract.governing_law,
            jurisdiction=contract.jurisdiction,
            parties=contract.parties,
            contract_value=contract.contract_value,
            currency=contract.currency,
            created_by=user.id,
            assigned_to=contract.assigned_to,
            version_number=1,
            is_locked=False
        )
        db.add(cloned)
        await db.flush()
        tracker.renewal_contract_id = cloned.id

    elif payload.action == "Extend" and payload.extension_date:
        contract.expiry_date = payload.extension_date
        tracker.expiry_date = payload.extension_date
        # Recompute notice period dates
        tracker.notice_required_by = payload.extension_date - timedelta(days=tracker.notice_period_days)
        # Reset reminders flags
        tracker.reminder_90_days_sent = False
        tracker.reminder_60_days_sent = False
        tracker.reminder_30_days_sent = False
        tracker.reminder_7_days_sent = False

    await db.commit()
    return {"detail": "Renewal action executed", "action": payload.action}


@router.get("/contracts/{id}/timeline")
async def get_contract_timeline(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Get full combined timeline of all contract drafting, signature, audit, and obligation events.
    """
    contract_q = select(Contract).where(Contract.id == id).options(
        selectinload(Contract.audit_logs).selectinload(ContractAuditLog.actor),
        selectinload(Contract.signature_requests)
    )
    contract = (await db.execute(contract_q)).scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    ob_q = select(ContractObligation).where(ContractObligation.contract_id == id)
    obligations = (await db.execute(ob_q)).scalars().all()

    events = []

    # 1. Audit Logs
    for log in contract.audit_logs:
        events.append({
            "timestamp": log.created_at.isoformat(),
            "title": log.event_type.value,
            "performed_by": f"{log.actor.firstName} {log.actor.lastName}" if log.actor else (log.performed_by_external or "System"),
            "details": log.event_metadata,
            "type": "AuditLog"
        })

    # 2. Signature Requests
    for s in contract.signature_requests:
        events.append({
            "timestamp": s.created_at.isoformat(),
            "title": f"Signature Request Issued: {s.signer_role}",
            "performed_by": "System",
            "details": {"signer_name": s.signer_name, "signer_email": s.signer_email, "status": s.status.value},
            "type": "Signature"
        })
        if s.signed_at:
            events.append({
                "timestamp": s.signed_at.isoformat(),
                "title": f"Contract Signed by {s.signer_role}",
                "performed_by": s.signer_name,
                "details": {"signer_email": s.signer_email, "signature_type": s.signature_type.value if s.signature_type else None},
                "type": "Signature"
            })

    # 3. Obligations
    for o in obligations:
        events.append({
            "timestamp": o.created_at.isoformat(),
            "title": f"Obligation Added: {o.title}",
            "performed_by": "System",
            "details": {"obligation_type": o.obligation_type.value, "due_date": o.due_date.isoformat() if o.due_date else None},
            "type": "Obligation"
        })
        if o.completion_date:
            events.append({
                "timestamp": datetime.combine(o.completion_date, datetime.min.time()).isoformat(),
                "title": f"Obligation Completed: {o.title}",
                "performed_by": o.responsible_party,
                "details": {"notes": o.notes},
                "type": "Obligation"
            })

    # Sort events chronologically
    events.sort(key=lambda x: x["timestamp"])

    return events


@router.post("/contracts/{id}/tags")
async def add_contract_tag(
    id: uuid.UUID,
    payload: TagSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Attach a tag pill to a contract.
    """
    tag = ContractTag(
        id=uuid.uuid4(),
        contract_id=id,
        tag_name=payload.tag_name,
        color=payload.color,
        created_by=user.id
    )
    db.add(tag)
    await db.commit()
    return {"detail": "Tag added successfully", "id": tag.id}


@router.delete("/contracts/{id}/tags/{tag_id}")
async def delete_contract_tag(
    id: uuid.UUID,
    tag_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Remove a tag pill from a contract.
    """
    tag_q = select(ContractTag).where(and_(ContractTag.id == tag_id, ContractTag.contract_id == id))
    tag = (await db.execute(tag_q)).scalar_one_or_none()
    if not tag:
        raise HTTPException(status_code=404, detail="Tag not found")
    await db.delete(tag)
    await db.commit()
    return {"detail": "Tag deleted successfully"}


@router.get("/contracts/{id}/approval-workflow")
async def get_approval_workflow_steps(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Fetch all approvals in stepper chain for this contract.
    """
    steps_q = select(ContractApprovalWorkflow).where(ContractApprovalWorkflow.contract_id == id).options(
        selectinload(ContractApprovalWorkflow.approver)
    ).order_by(asc(ContractApprovalWorkflow.step_number))

    steps = (await db.execute(steps_q)).scalars().all()
    return [
        {
            "id": w.id,
            "step_number": w.step_number,
            "approver_name": f"{w.approver.firstName} {w.approver.lastName}",
            "approver_role": w.approver_role,
            "status": w.status.value,
            "comments": w.comments,
            "action_date": w.action_date.isoformat() if w.action_date else None,
            "deadline": w.deadline.isoformat() if w.deadline else None
        } for w in steps
    ]


@router.post("/contracts/{id}/approval/{step_id}/action")
async def execute_approval_action(
    id: uuid.UUID,
    step_id: uuid.UUID,
    payload: ApprovalActionSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Submit an approval or rejection comment to advance/halt the stepper workflow.
    """
    step_q = select(ContractApprovalWorkflow).where(
        and_(
            ContractApprovalWorkflow.id == step_id,
            ContractApprovalWorkflow.contract_id == id
        )
    ).options(selectinload(ContractApprovalWorkflow.contract))
    step = (await db.execute(step_q)).scalar_one_or_none()
    if not step:
        raise HTTPException(status_code=404, detail="Approval step not found")

    if step.approver_id != user.id:
        raise HTTPException(status_code=403, detail="You are not authorized to perform action on this approval step")

    status_val = ApprovalStatus.Approved if payload.action == "Approve" else ApprovalStatus.Rejected
    step.status = status_val
    step.comments = payload.comments
    step.action_date = datetime.utcnow()

    # Log in audit
    log = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=id,
        event_type=DraftingAuditEventType.Approved if payload.action == "Approve" else DraftingAuditEventType.Rejected,
        performed_by=user.id,
        event_metadata={"step_number": step.step_number, "comments": payload.comments, "role": step.approver_role}
    )
    db.add(log)

    if payload.action == "Reject":
        # Halt workflow, set contract status back to InternalReview or Draft
        step.contract.status = DraftingContractStatus.InternalReview
    else:
        # Check if all steps are approved, if so, we can advance contract status
        workflow_steps_q = select(ContractApprovalWorkflow).where(ContractApprovalWorkflow.contract_id == id)
        all_steps = (await db.execute(workflow_steps_q)).scalars().all()
        
        all_approved = True
        for s in all_steps:
            if s.id == step_id:
                continue
            if s.status != ApprovalStatus.Approved:
                all_approved = False
                break

        if all_approved:
            step.contract.status = DraftingContractStatus.PendingSignature

    await db.commit()
    return {"detail": f"Approval {payload.action} processed successfully"}


@router.get("/analytics/")
async def get_analytics_trend(
    period: str = "30d",
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Get trend arrays of analytics for periods: 30d, 90d, 1y.
    """
    days = 30
    if period == "90d":
        days = 90
    elif period == "1y":
        days = 365

    start_date = date.today() - timedelta(days=days)
    query = select(ContractAnalytics).where(ContractAnalytics.period_date >= start_date).order_by(asc(ContractAnalytics.period_date))
    res = (await db.execute(query)).scalars().all()

    return [
        {
            "id": a.id,
            "period_date": a.period_date.isoformat(),
            "total_contracts": a.total_contracts,
            "by_status": a.by_status,
            "by_category": a.by_category,
            "total_value": float(a.total_value),
            "executed_this_period": a.executed_this_period,
            "expired_this_period": a.expired_this_period,
            "avg_cycle_time_days": a.avg_cycle_time_days,
            "signature_completion_rate": a.signature_completion_rate,
            "contracts_expiring_30_days": a.contracts_expiring_30_days,
            "overdue_obligations": a.overdue_obligations
        } for a in res
    ]


@router.get("/analytics/export")
async def export_analytics_data(
    period: str = "30d",
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Export analytics as a CSV spreadsheet.
    """
    days = 30
    if period == "90d":
        days = 90
    elif period == "1y":
        days = 365

    start_date = date.today() - timedelta(days=days)
    query = select(ContractAnalytics).where(ContractAnalytics.period_date >= start_date).order_by(asc(ContractAnalytics.period_date))
    res = (await db.execute(query)).scalars().all()

    stream = StringIO()
    writer = csv.writer(stream)
    writer.writerow([
        "Period Date", "Total Contracts", "Total Value (INR)", 
        "Executed This Period", "Expired This Period", 
        "Avg Cycle Time (Days)", "Signature Completion Rate (%)",
        "Expiring Soon Count", "Overdue Obligations Count"
    ])

    for a in res:
        writer.writerow([
            a.period_date.isoformat(),
            a.total_contracts,
            float(a.total_value),
            a.executed_this_period,
            a.expired_this_period,
            a.avg_cycle_time_days,
            f"{a.signature_completion_rate * 100:.1f}",
            a.contracts_expiring_30_days,
            a.overdue_obligations
        ])

    response = Response(content=stream.getvalue(), media_type="text/csv")
    response.headers["Content-Disposition"] = f"attachment; filename=contract_analytics_{period}.csv"
    return response


@router.post("/contracts/{id}/terminate")
async def terminate_contract(
    id: uuid.UUID,
    payload: TerminateSchema,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Terminate a contract manually with log records and status updates.
    """
    contract_q = select(Contract).where(Contract.id == id).options(
        selectinload(Contract.renewal_tracker)
    )
    contract = (await db.execute(contract_q)).scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    contract.status = DraftingContractStatus.Terminated

    if contract.renewal_tracker:
        contract.renewal_tracker.action_taken = RenewalAction.Terminated
        contract.renewal_tracker.action_date = payload.termination_date
        contract.renewal_tracker.notes = payload.reason

    # Add audit log
    log = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=id,
        event_type=DraftingAuditEventType.Terminated,
        performed_by=user.id,
        event_metadata={"reason": payload.reason, "termination_date": payload.termination_date.isoformat()}
    )
    db.add(log)
    await db.commit()

    return {"detail": "Contract terminated successfully"}


@router.get("/contracts/expiring")
async def get_expiring_contracts(
    days: int = 30,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user)
):
    """
    Fetch all upcoming expirations for dashboard table widget.
    """
    today = date.today()
    query = select(Contract).where(
        and_(
            Contract.expiry_date >= today,
            Contract.expiry_date <= today + timedelta(days=days),
            Contract.status != DraftingContractStatus.Expired,
            Contract.status != DraftingContractStatus.Terminated,
            Contract.status != DraftingContractStatus.Archived
        )
    ).order_by(asc(Contract.expiry_date))

    contracts = (await db.execute(query)).scalars().all()
    return [
        {
            "id": c.id,
            "title": c.title,
            "contract_number": c.contract_number,
            "expiry_date": c.expiry_date.isoformat() if c.expiry_date else None,
            "counterparty": c.parties[0].get("name", "Unknown") if c.parties else "N/A",
            "contract_value": float(c.contract_value) if c.contract_value else 0.0,
            "days_left": (c.expiry_date - today).days if c.expiry_date else 0
        } for c in contracts
    ]


@router.post("/scheduler/run-reminders")
async def force_run_reminders(
    db: AsyncSession = Depends(get_db),
    user = Depends(RoleChecker(["ADMIN"]))
):
    """
    Manual trigger to execute renewal checks and send alerts (Admin Only).
    """
    result = await ContractManagementService.run_renewal_reminders(db)
    return {"detail": "Renewal reminder check completed", "reminders_sent": result.get("reminders_sent", 0)}
