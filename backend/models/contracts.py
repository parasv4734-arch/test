import uuid
from datetime import datetime, date
from enum import Enum as PyEnum
from typing import List, Optional, Dict, Any
from sqlalchemy import (
    String, Text, Boolean, DateTime, Date, ForeignKey, 
    Numeric, Float, JSON, Enum, Index
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from models.clm import Base, User, Matter

# ─── ENUMS FOR CONTRACT DRAFTING STUDIO ───

class ContractCategory(str, PyEnum):
    NDA = "NDA"
    MSA = "MSA"
    SLA = "SLA"
    EmploymentAgreement = "EmploymentAgreement"
    ServiceAgreement = "ServiceAgreement"
    VendorAgreement = "VendorAgreement"
    LeaseAgreement = "LeaseAgreement"
    LoanAgreement = "LoanAgreement"
    ShareholdersAgreement = "ShareholdersAgreement"
    JointVenture = "JointVenture"
    RetainerAgreement = "RetainerAgreement"
    SettlementAgreement = "SettlementAgreement"
    MOU = "MOU"
    LOI = "LOI"
    Custom = "Custom"

class VariableFieldType(str, PyEnum):
    ShortText = "ShortText"
    LongText = "LongText"
    Number = "Number"
    Date = "Date"
    Currency = "Currency"
    Email = "Email"
    Phone = "Phone"
    Address = "Address"
    Dropdown = "Dropdown"
    Checkbox = "Checkbox"
    Party = "Party"

class ClauseCategory(str, PyEnum):
    Confidentiality = "Confidentiality"
    Liability = "Liability"
    Indemnity = "Indemnity"
    Termination = "Termination"
    Dispute = "Dispute"
    Governing = "Governing"
    Force_Majeure = "Force_Majeure"
    IP = "IP"
    Payment = "Payment"
    Non_Compete = "Non_Compete"
    Non_Solicitation = "Non_Solicitation"
    Warranty = "Warranty"
    Representation = "Representation"
    Change_of_Control = "Change_of_Control"
    Assignment = "Assignment"
    Waiver = "Waiver"
    Severability = "Severability"
    Entire_Agreement = "Entire_Agreement"
    Custom = "Custom"

class DraftingRiskLevel(str, PyEnum):
    Low = "Low"
    Medium = "Medium"
    High = "High"
    Critical = "Critical"

class FallbackPosition(str, PyEnum):
    Aggressive = "Aggressive"
    Standard = "Standard"
    Defensive = "Defensive"

class ContractType(str, PyEnum):
    Outgoing = "Outgoing"
    Incoming = "Incoming"
    Internal = "Internal"

class DraftingContractStatus(str, PyEnum):
    Draft = "Draft"
    InternalReview = "InternalReview"
    LegalReview = "LegalReview"
    Negotiation = "Negotiation"
    PendingSignature = "PendingSignature"
    PartiallyExecuted = "PartiallyExecuted"
    FullyExecuted = "FullyExecuted"
    Expired = "Expired"
    Terminated = "Terminated"
    Archived = "Archived"

class VersionChangeType(str, PyEnum):
    Draft = "Draft"
    Edit = "Edit"
    AIRedline = "AIRedline"
    CounterpartyRevision = "CounterpartyRevision"
    Approved = "Approved"
    FinalExecution = "FinalExecution"

class CommentType(str, PyEnum):
    General = "General"
    LegalIssue = "LegalIssue"
    Suggestion = "Suggestion"
    Approval = "Approval"
    Rejection = "Rejection"
    Question = "Question"

class SignatureRequestStatus(str, PyEnum):
    Pending = "Pending"
    Viewed = "Viewed"
    Signed = "Signed"
    Declined = "Declined"
    Expired = "Expired"

class SignatureType(str, PyEnum):
    Drawn = "Drawn"
    Typed = "Typed"
    Uploaded = "Uploaded"

class DraftingAuditEventType(str, PyEnum):
    Created = "Created"
    Edited = "Edited"
    VersionSaved = "VersionSaved"
    AIReviewRequested = "AIReviewRequested"
    AIReviewComplete = "AIReviewComplete"
    SentForInternalReview = "SentForInternalReview"
    SentForLegalReview = "SentForLegalReview"
    CommentAdded = "CommentAdded"
    CommentResolved = "CommentResolved"
    SentToCounterparty = "SentToCounterparty"
    CounterpartyRevised = "CounterpartyRevised"
    ApprovalRequested = "ApprovalRequested"
    Approved = "Approved"
    Rejected = "Rejected"
    SignatureRequestSent = "SignatureRequestSent"
    SignatureViewed = "SignatureViewed"
    SignatureSigned = "SignatureSigned"
    SignatureDeclined = "SignatureDeclined"
    Executed = "Executed"
    Expired = "Expired"
    Terminated = "Terminated"
    Archived = "Archived"
    ReminderSent = "ReminderSent"


# ─── MODELS ───

class ContractTemplate(Base):
    __tablename__ = "drafting_contract_templates"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), index=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[ContractCategory] = mapped_column(Enum(ContractCategory), default=ContractCategory.Custom)
    jurisdiction: Mapped[str] = mapped_column(String(100), default="India")
    governing_law: Mapped[str] = mapped_column(String(255), default="Indian Contract Act 1872")
    language: Mapped[str] = mapped_column(String(100), default="English")
    body_markdown: Mapped[str] = mapped_column(Text)
    version: Mapped[str] = mapped_column(String(50), default="1.0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_firm_standard: Mapped[bool] = mapped_column(Boolean, default=False)
    usage_count: Mapped[int] = mapped_column(default=0)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    variables: Mapped[List["TemplateVariable"]] = relationship(
        "TemplateVariable", back_populates="template", cascade="all, delete-orphan"
    )


class TemplateVariable(Base):
    __tablename__ = "drafting_template_variables"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contract_templates.id", ondelete="CASCADE"))
    token_name: Mapped[str] = mapped_column(String(100))  # e.g. "CLIENT_NAME"
    display_label: Mapped[str] = mapped_column(String(255))
    field_type: Mapped[VariableFieldType] = mapped_column(Enum(VariableFieldType), default=VariableFieldType.ShortText)
    is_required: Mapped[bool] = mapped_column(Boolean, default=True)
    placeholder_text: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    help_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    default_value: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    dropdown_options: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)  # JSONB array
    validation_regex: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    display_order: Mapped[int] = mapped_column(default=0)

    # Relationships
    template: Mapped["ContractTemplate"] = relationship(lambda: ContractTemplate, back_populates="variables")


class ClauseLibrary(Base):
    __tablename__ = "drafting_clause_library"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(255), index=True)
    category: Mapped[ClauseCategory] = mapped_column(Enum(ClauseCategory), default=ClauseCategory.Custom)
    standard_text: Mapped[str] = mapped_column(Text)
    is_firm_standard: Mapped[bool] = mapped_column(Boolean, default=True)
    jurisdiction: Mapped[str] = mapped_column(String(100), default="India")
    risk_level: Mapped[DraftingRiskLevel] = mapped_column(Enum(DraftingRiskLevel), default=DraftingRiskLevel.Low)
    tags: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)  # JSONB searchable tags
    usage_count: Mapped[int] = mapped_column(default=0)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    fallbacks: Mapped[List["ClauseFallback"]] = relationship(
        "ClauseFallback", back_populates="clause", cascade="all, delete-orphan"
    )


class ClauseFallback(Base):
    __tablename__ = "drafting_clause_fallbacks"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    clause_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_clause_library.id", ondelete="CASCADE"))
    fallback_text: Mapped[str] = mapped_column(Text)
    position: Mapped[FallbackPosition] = mapped_column(Enum(FallbackPosition), default=FallbackPosition.Standard)
    risk_level: Mapped[DraftingRiskLevel] = mapped_column(Enum(DraftingRiskLevel), default=DraftingRiskLevel.Medium)
    use_case: Mapped[str] = mapped_column(Text)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    clause: Mapped["ClauseLibrary"] = relationship(lambda: ClauseLibrary, back_populates="fallbacks")
    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approved_by])


class Contract(Base):
    __tablename__ = "drafting_contracts"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_number: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(255))
    matter_id: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id"), nullable=True)
    template_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("drafting_contract_templates.id", ondelete="SET NULL"), nullable=True)
    category: Mapped[ContractCategory] = mapped_column(Enum(ContractCategory), default=ContractCategory.Custom)
    contract_type: Mapped[ContractType] = mapped_column(Enum(ContractType), default=ContractType.Internal)
    status: Mapped[DraftingContractStatus] = mapped_column(Enum(DraftingContractStatus), default=DraftingContractStatus.Draft)
    body_markdown: Mapped[str] = mapped_column(Text)
    body_html: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    version_number: Mapped[int] = mapped_column(default=1)
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False)
    lock_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    governing_law: Mapped[str] = mapped_column(String(255), default="Indian Contract Act 1872")
    jurisdiction: Mapped[str] = mapped_column(String(100), default="India")
    effective_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    expiry_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    auto_renewal: Mapped[bool] = mapped_column(Boolean, default=False)
    auto_renewal_days: Mapped[Optional[int]] = mapped_column(nullable=True)
    notice_period_days: Mapped[Optional[int]] = mapped_column(nullable=True)
    contract_value: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="INR")
    parties: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # JSONB array of party info
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    assigned_to: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    executed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    matter: Mapped[Optional["Matter"]] = relationship("Matter", foreign_keys=[matter_id])
    template: Mapped[Optional["ContractTemplate"]] = relationship(lambda: ContractTemplate, foreign_keys=[template_id])
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    assignee: Mapped[Optional["User"]] = relationship("User", foreign_keys=[assigned_to])
    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approved_by])
    versions: Mapped[List["ContractVersion"]] = relationship("ContractVersion", back_populates="contract", cascade="all, delete-orphan")
    comments: Mapped[List["ContractComment"]] = relationship("ContractComment", back_populates="contract", cascade="all, delete-orphan")
    reviews: Mapped[List["AIReviewResult"]] = relationship("AIReviewResult", back_populates="contract", cascade="all, delete-orphan")
    signature_requests: Mapped[List["SignatureRequest"]] = relationship("SignatureRequest", back_populates="contract", cascade="all, delete-orphan")
    audit_logs: Mapped[List["ContractAuditLog"]] = relationship("ContractAuditLog", back_populates="contract", cascade="all, delete-orphan")
    obligations: Mapped[List["ContractObligation"]] = relationship("ContractObligation", back_populates="contract", cascade="all, delete-orphan")
    renewal_tracker: Mapped[Optional["ContractRenewalTracker"]] = relationship(
        lambda: ContractRenewalTracker,
        foreign_keys=lambda: [ContractRenewalTracker.contract_id],
        back_populates="contract",
        uselist=False,
        cascade="all, delete-orphan"
    )
    approval_workflows: Mapped[List["ContractApprovalWorkflow"]] = relationship("ContractApprovalWorkflow", back_populates="contract", cascade="all, delete-orphan")
    tags: Mapped[List["ContractTag"]] = relationship("ContractTag", back_populates="contract", cascade="all, delete-orphan")


class ContractVersion(Base):
    __tablename__ = "drafting_contract_versions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    version_number: Mapped[int] = mapped_column()
    body_markdown: Mapped[str] = mapped_column(Text)
    change_summary: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    changed_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    change_type: Mapped[VersionChangeType] = mapped_column(Enum(VersionChangeType), default=VersionChangeType.Edit)
    word_diff_json: Mapped[Optional[List[Dict[str, Any]]]] = mapped_column(JSON, nullable=True)  # JSONB diff
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="versions", foreign_keys=[contract_id])
    author: Mapped["User"] = relationship("User", foreign_keys=[changed_by])


class ContractComment(Base):
    __tablename__ = "drafting_contract_comments"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    author_id: Mapped[str] = mapped_column(ForeignKey("User.id"))
    selected_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    selected_text_position: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)  # JSONB offsets
    comment_body: Mapped[str] = mapped_column(Text)
    comment_type: Mapped[CommentType] = mapped_column(Enum(CommentType), default=CommentType.General)
    is_resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    resolved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    parent_comment_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("drafting_contract_comments.id", ondelete="CASCADE"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="comments", foreign_keys=[contract_id])
    author: Mapped["User"] = relationship("User", foreign_keys=[author_id])
    resolver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[resolved_by])


class AIReviewResult(Base):
    __tablename__ = "drafting_ai_review_results"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    version_number: Mapped[int] = mapped_column()
    overall_risk: Mapped[DraftingRiskLevel] = mapped_column(Enum(DraftingRiskLevel), default=DraftingRiskLevel.Low)
    executive_summary: Mapped[str] = mapped_column(Text)
    risk_items: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # JSONB structured risks
    missing_clauses: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # JSONB missing info
    compliance_flags: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # JSONB law flags
    favorable_clauses: Mapped[List[str]] = mapped_column(JSON, default=list)  # JSON list
    review_duration_seconds: Mapped[int] = mapped_column(default=0)
    model_used: Mapped[str] = mapped_column(String(100))
    reviewed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="reviews", foreign_keys=[contract_id])


class SignatureRequest(Base):
    __tablename__ = "drafting_signature_requests"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    signer_name: Mapped[str] = mapped_column(String(255))
    signer_email: Mapped[str] = mapped_column(String(255))
    signer_role: Mapped[str] = mapped_column(String(100))
    party_index: Mapped[int] = mapped_column()
    sign_token: Mapped[str] = mapped_column(String(512), unique=True, index=True)
    token_expiry: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[SignatureRequestStatus] = mapped_column(Enum(SignatureRequestStatus), default=SignatureRequestStatus.Pending)
    signed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    declined_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    signature_type: Mapped[Optional[SignatureType]] = mapped_column(Enum(SignatureType), nullable=True)
    signature_image_b64: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    viewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    reminder_sent_count: Mapped[int] = mapped_column(default=0)
    last_reminder_sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="signature_requests", foreign_keys=[contract_id])


class ContractAuditLog(Base):
    __tablename__ = "drafting_contract_audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    event_type: Mapped[DraftingAuditEventType] = mapped_column(Enum(DraftingAuditEventType))
    performed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    performed_by_external: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    event_metadata: Mapped[Dict[str, Any]] = mapped_column("metadata", JSON, default=dict)  # JSONB fields
    ip_address: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="audit_logs", foreign_keys=[contract_id])
    actor: Mapped[Optional["User"]] = relationship("User", foreign_keys=[performed_by])


# ─── ADDED FOR CONTRACT MANAGEMENT LAYER ───

class ObligationType(str, PyEnum):
    Deliverable = "Deliverable"
    Payment = "Payment"
    Notice = "Notice"
    Renewal = "Renewal"
    Reporting = "Reporting"
    Compliance = "Compliance"
    Restriction = "Restriction"
    Milestone = "Milestone"
    Other = "Other"


class RecurrencePattern(str, PyEnum):
    Monthly = "Monthly"
    Quarterly = "Quarterly"
    Annual = "Annual"
    Custom = "Custom"


class ObligationStatus(str, PyEnum):
    Pending = "Pending"
    InProgress = "InProgress"
    Completed = "Completed"
    Overdue = "Overdue"
    Waived = "Waived"
    Disputed = "Disputed"


class RenewalType(str, PyEnum):
    AutoRenew = "AutoRenew"
    ManualRenew = "ManualRenew"
    Expires = "Expires"


class RenewalAction(str, PyEnum):
    Renewed = "Renewed"
    NotRenewed = "NotRenewed"
    Terminated = "Terminated"
    Extended = "Extended"
    Pending = "Pending"


class ApprovalStatus(str, PyEnum):
    Pending = "Pending"
    Approved = "Approved"
    Rejected = "Rejected"
    Skipped = "Skipped"


class ContractObligation(Base):
    __tablename__ = "contract_obligations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str] = mapped_column(Text)
    obligation_type: Mapped[ObligationType] = mapped_column(Enum(ObligationType))
    responsible_party: Mapped[str] = mapped_column(String(255))
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_recurring: Mapped[bool] = mapped_column(Boolean, default=False)
    recurrence_pattern: Mapped[Optional[RecurrencePattern]] = mapped_column(Enum(RecurrencePattern), nullable=True)
    status: Mapped[ObligationStatus] = mapped_column(Enum(ObligationStatus), default=ObligationStatus.Pending)
    completion_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    assigned_to: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    extracted_by_ai: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="obligations")
    assignee: Mapped[Optional["User"]] = relationship("User", foreign_keys=[assigned_to])


class ContractRenewalTracker(Base):
    __tablename__ = "contract_renewal_trackers"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"), unique=True)
    renewal_type: Mapped[RenewalType] = mapped_column(Enum(RenewalType))
    expiry_date: Mapped[date] = mapped_column(Date)
    notice_required_by: Mapped[date] = mapped_column(Date)
    notice_period_days: Mapped[int] = mapped_column(default=0)
    reminder_90_days_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    reminder_60_days_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    reminder_30_days_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    reminder_7_days_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    action_taken: Mapped[RenewalAction] = mapped_column(Enum(RenewalAction), default=RenewalAction.Pending)
    action_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    action_taken_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id", ondelete="SET NULL"), nullable=True)
    renewal_contract_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    contract: Mapped["Contract"] = relationship(lambda: Contract, foreign_keys=[contract_id], back_populates="renewal_tracker")
    renewal_contract: Mapped[Optional["Contract"]] = relationship(lambda: Contract, foreign_keys=[renewal_contract_id])
    action_taken_by_user: Mapped[Optional["User"]] = relationship("User", foreign_keys=[action_taken_by])


class ContractApprovalWorkflow(Base):
    __tablename__ = "contract_approval_workflows"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    step_number: Mapped[int] = mapped_column()
    approver_id: Mapped[str] = mapped_column(ForeignKey("User.id", ondelete="CASCADE"))
    approver_role: Mapped[str] = mapped_column(String(100))
    status: Mapped[ApprovalStatus] = mapped_column(Enum(ApprovalStatus), default=ApprovalStatus.Pending)
    comments: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    action_date: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    deadline: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    reminder_sent: Mapped[bool] = mapped_column(Boolean, default=False)

    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="approval_workflows")
    approver: Mapped["User"] = relationship("User", foreign_keys=[approver_id])


class ContractTag(Base):
    __tablename__ = "contract_tags"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drafting_contracts.id", ondelete="CASCADE"))
    tag_name: Mapped[str] = mapped_column(String(100), index=True)
    color: Mapped[str] = mapped_column(String(20)) # hex color
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id", ondelete="CASCADE"))

    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="tags")
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])


class ContractAnalytics(Base):
    __tablename__ = "contract_analytics"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    period_date: Mapped[date] = mapped_column(Date, index=True, unique=True)
    total_contracts: Mapped[int] = mapped_column(default=0)
    by_status: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict) # JSONB
    by_category: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict) # JSONB
    total_value: Mapped[float] = mapped_column(Numeric(15, 2), default=0.0)
    executed_this_period: Mapped[int] = mapped_column(default=0)
    expired_this_period: Mapped[int] = mapped_column(default=0)
    avg_cycle_time_days: Mapped[float] = mapped_column(Float, default=0.0)
    signature_completion_rate: Mapped[float] = mapped_column(Float, default=0.0)
    contracts_expiring_30_days: Mapped[int] = mapped_column(default=0)
    overdue_obligations: Mapped[int] = mapped_column(default=0)
