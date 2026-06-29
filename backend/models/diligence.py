import uuid
import enum
from datetime import datetime
from typing import Optional, List
from sqlalchemy import String, ForeignKey, Text, Float, Integer, DateTime, Enum, Date, Numeric, Boolean, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from models.clm import Base, User, Matter

# ─── ENUMS ───
class ProjectStatus(str, enum.Enum):
    Active = "Active"
    Completed = "Completed"
    Archived = "Archived"

class DocumentStatus(str, enum.Enum):
    Pending = "Pending"
    Chunking = "Chunking"
    Analyzing = "Analyzing"
    Complete = "Complete"
    Failed = "Failed"

class RiskSeverity(str, enum.Enum):
    Critical = "Critical"
    Medium = "Medium"
    Informational = "Informational"

class RiskCategory(str, enum.Enum):
    ChangeOfControl = "ChangeOfControl"
    OnerousIndemnities = "OnerousIndemnities"
    RestrictiveCovenants = "RestrictiveCovenants"
    NonCompete = "NonCompete"
    RegulatoryEncumbrance = "RegulatoryEncumbrance"
    Other = "Other"

# ─── MODELS ───
class DiligenceProject(Base):
    __tablename__ = "clm_diligence_projects"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    matter_id: Mapped[str] = mapped_column(ForeignKey("Case.id"), index=True)
    title: Mapped[str] = mapped_column(String(255))
    status: Mapped[ProjectStatus] = mapped_column(Enum(ProjectStatus, name="projectstatus"), default=ProjectStatus.Active)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    assigned_associate_id: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    matter: Mapped["Matter"] = relationship("Matter")
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    assigned_associate: Mapped[Optional["User"]] = relationship("User", foreign_keys=[assigned_associate_id])
    documents: Mapped[List["DiligenceDocument"]] = relationship(
        "DiligenceDocument", 
        back_populates="project", 
        cascade="all, delete-orphan"
    )

class DiligenceDocument(Base):
    __tablename__ = "clm_diligence_documents"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    file_path: Mapped[str] = mapped_column(String(512))
    file_size_kb: Mapped[int] = mapped_column(Integer)
    status: Mapped[DocumentStatus] = mapped_column(Enum(DocumentStatus, name="documentstatus"), default=DocumentStatus.Pending)
    total_chunks: Mapped[int] = mapped_column(Integer, default=0)
    chunks_processed: Mapped[int] = mapped_column(Integer, default=0)
    aggregate_risk_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    critical_flag_count: Mapped[int] = mapped_column(Integer, default=0)
    processing_started_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    processing_completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    original_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    markdown_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    document_type: Mapped[str] = mapped_column(String(50), default="Agreement", server_default="Agreement")

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject", back_populates="documents")
    risks: Mapped[List["DiscoveredRiskItem"]] = relationship(
        "DiscoveredRiskItem", 
        back_populates="document", 
        cascade="all, delete-orphan"
    )

class DiscoveredRiskItem(Base):
    __tablename__ = "clm_discovered_risk_items"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"), index=True)
    severity: Mapped[RiskSeverity] = mapped_column(Enum(RiskSeverity, name="riskseverity"))
    category: Mapped[RiskCategory] = mapped_column(Enum(RiskCategory, name="riskcategory"))
    title: Mapped[str] = mapped_column(String(255))
    extracted_text: Mapped[str] = mapped_column(Text)
    page_number: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    statutory_reference: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    ai_recommendation: Mapped[str] = mapped_column(Text)
    chunk_index: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    document: Mapped["DiligenceDocument"] = relationship("DiligenceDocument", back_populates="risks")


# ─── NEW ENUMS ───
class RiskDelta(str, enum.Enum):
    Escalated = "Escalated"
    Neutral = "Neutral"
    Improved = "Improved"

class MatchType(str, enum.Enum):
    Duplicate = "Duplicate"
    PartialOverlap = "PartialOverlap"
    Contradiction = "Contradiction"
    Complementary = "Complementary"

class PaymentStatus(str, enum.Enum):
    Unpaid = "Unpaid"
    PartiallyPaid = "PartiallyPaid"
    Paid = "Paid"
    Disputed = "Disputed"

class ReconciliationStatus(str, enum.Enum):
    Matched = "Matched"
    Unmatched = "Unmatched"
    Disputed = "Disputed"
    PartialMatch = "PartialMatch"

class ReportType(str, enum.Enum):
    Full = "Full"
    Executive = "Executive"
    RiskOnly = "RiskOnly"
    Reconciliation = "Reconciliation"

class ChecklistCategory(str, enum.Enum):
    Corporate = "Corporate"
    Financial = "Financial"
    Legal = "Legal"
    Tax = "Tax"
    IP = "IP"
    Employment = "Employment"
    Environmental = "Environmental"
    Regulatory = "Regulatory"

class ChecklistStatus(str, enum.Enum):
    Pending = "Pending"
    InProgress = "InProgress"
    Complete = "Complete"
    NA = "NA"
    Flagged = "Flagged"

# ─── NEW MODELS ───
class ClauseComparison(Base):
    __tablename__ = "clm_clause_comparisons"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    clause_title: Mapped[str] = mapped_column(String(255))
    document_a_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"))
    document_b_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"))
    text_a: Mapped[str] = mapped_column(Text)
    text_b: Mapped[str] = mapped_column(Text)
    similarity_score: Mapped[float] = mapped_column(Float)
    deviation_summary: Mapped[str] = mapped_column(Text)
    risk_delta: Mapped[RiskDelta] = mapped_column(Enum(RiskDelta, name="riskdelta"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document_a: Mapped["DiligenceDocument"] = relationship("DiligenceDocument", foreign_keys=[document_a_id])
    document_b: Mapped["DiligenceDocument"] = relationship("DiligenceDocument", foreign_keys=[document_b_id])

class ReportMatch(Base):
    __tablename__ = "clm_report_matches"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    source_document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"))
    target_document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"))
    match_type: Mapped[MatchType] = mapped_column(Enum(MatchType, name="matchtype"))
    matched_sections: Mapped[list] = mapped_column(JSON)
    contradiction_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    overall_match_score: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    source_document: Mapped["DiligenceDocument"] = relationship("DiligenceDocument", foreign_keys=[source_document_id])
    target_document: Mapped["DiligenceDocument"] = relationship("DiligenceDocument", foreign_keys=[target_document_id])

class Invoice(Base):
    __tablename__ = "clm_invoices"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"))
    invoice_number: Mapped[str] = mapped_column(String(255))
    vendor_name: Mapped[str] = mapped_column(String(255))
    invoice_date: Mapped[datetime.date] = mapped_column(Date)
    due_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="INR")
    total_amount: Mapped[float] = mapped_column(Numeric(15, 2))
    tax_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    line_items: Mapped[list] = mapped_column(JSON)
    payment_status: Mapped[PaymentStatus] = mapped_column(Enum(PaymentStatus, name="paymentstatus"))
    extracted_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document: Mapped["DiligenceDocument"] = relationship("DiligenceDocument")

class BankTransaction(Base):
    __tablename__ = "clm_bank_transactions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"))
    transaction_date: Mapped[datetime.date] = mapped_column(Date)
    value_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    description: Mapped[str] = mapped_column(String(512))
    debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    balance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    reference_number: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    matched_invoice_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_invoices.id", ondelete="SET NULL"), nullable=True)
    reconciliation_status: Mapped[ReconciliationStatus] = mapped_column(Enum(ReconciliationStatus, name="reconciliationstatus"))
    extracted_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document: Mapped["DiligenceDocument"] = relationship("DiligenceDocument")
    matched_invoice: Mapped[Optional["Invoice"]] = relationship("Invoice")

class ReconciliationReport(Base):
    __tablename__ = "clm_reconciliation_reports"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    generated_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    total_invoices: Mapped[int] = mapped_column(Integer)
    total_transactions: Mapped[int] = mapped_column(Integer)
    matched_count: Mapped[int] = mapped_column(Integer)
    unmatched_invoice_count: Mapped[int] = mapped_column(Integer)
    unmatched_transaction_count: Mapped[int] = mapped_column(Integer)
    disputed_count: Mapped[int] = mapped_column(Integer)
    total_invoiced: Mapped[float] = mapped_column(Numeric(15, 2))
    total_banked: Mapped[float] = mapped_column(Numeric(15, 2))
    variance: Mapped[float] = mapped_column(Numeric(15, 2))
    summary_json: Mapped[list] = mapped_column(JSON)
    pdf_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    generated_by_user: Mapped["User"] = relationship("User")

class DiligenceReport(Base):
    __tablename__ = "clm_diligence_reports"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), unique=True)
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    generated_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    report_type: Mapped[ReportType] = mapped_column(Enum(ReportType, name="reporttype"))
    pdf_path: Mapped[str] = mapped_column(String(512))
    markdown_path: Mapped[str] = mapped_column(String(512))
    risk_score_snapshot: Mapped[float] = mapped_column(Float)
    critical_count: Mapped[int] = mapped_column(Integer)
    medium_count: Mapped[int] = mapped_column(Integer)
    informational_count: Mapped[int] = mapped_column(Integer)
    section_json: Mapped[dict] = mapped_column(JSON)
    is_signed: Mapped[bool] = mapped_column(Boolean, default=False)
    signed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    signed_by_id: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    generated_by_user: Mapped["User"] = relationship("User", foreign_keys=[generated_by])
    signed_by_user: Mapped[Optional["User"]] = relationship("User", foreign_keys=[signed_by_id])

class DiligenceComment(Base):
    __tablename__ = "clm_diligence_comments"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    risk_item_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_discovered_risk_items.id", ondelete="CASCADE"), nullable=True)
    document_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"), nullable=True)
    author_id: Mapped[str] = mapped_column(ForeignKey("User.id"))
    body: Mapped[str] = mapped_column(Text)
    parent_comment_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_diligence_comments.id", ondelete="CASCADE"), nullable=True)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    risk_item: Mapped[Optional["DiscoveredRiskItem"]] = relationship("DiscoveredRiskItem")
    document: Mapped[Optional["DiligenceDocument"]] = relationship("DiligenceDocument")
    author: Mapped["User"] = relationship("User")
    parent: Mapped[Optional["DiligenceComment"]] = relationship("DiligenceComment", remote_side=[id], back_populates="replies")
    replies: Mapped[List["DiligenceComment"]] = relationship("DiligenceComment", back_populates="parent", cascade="all, delete-orphan")

class DiligenceChecklistItem(Base):
    __tablename__ = "clm_diligence_checklist_items"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    category: Mapped[ChecklistCategory] = mapped_column(Enum(ChecklistCategory, name="checklistcategory"))
    item_label: Mapped[str] = mapped_column(String(255))
    status: Mapped[ChecklistStatus] = mapped_column(Enum(ChecklistStatus, name="checkliststatus"), default=ChecklistStatus.Pending)
    assigned_to: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    due_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_document_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    assignee: Mapped[Optional["User"]] = relationship("User")
    evidence_document: Mapped[Optional["DiligenceDocument"]] = relationship("DiligenceDocument")


# ─── USER ACCESS RELATIONSHIP DYNAMIC EXTENSION ───
if not hasattr(User, "assigned_cases"):
    User.assigned_cases = relationship("Matter", foreign_keys="[Matter.assigned_associate_id]", lazy="selectin")

if not hasattr(User, "assigned_matter_ids"):
    @property
    def user_assigned_matter_ids(self):
        return [m.id for m in self.assigned_cases]
    User.assigned_matter_ids = user_assigned_matter_ids
