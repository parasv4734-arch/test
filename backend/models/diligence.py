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


# ─── DILIGENCE INTELLIGENCE ENGINES: NEW ENUMS ───
class CompanyType(str, enum.Enum):
    PrivateLimited = "PrivateLimited"
    PublicLimited = "PublicLimited"
    LLP = "LLP"
    OPC = "OPC"
    Section8 = "Section8"
    Foreign = "Foreign"

class ProfileExtractionSource(str, enum.Enum):
    Document = "Document"
    MCAApi = "MCAApi"
    Manual = "Manual"

class AllotteeCategory(str, enum.Enum):
    Promoter = "Promoter"
    Employee = "Employee"
    FII = "FII"
    RelatedParty = "RelatedParty"
    Other = "Other"

class ConsiderationType(str, enum.Enum):
    Cash = "Cash"
    NonCash = "NonCash"
    SweatEquity = "SweatEquity"
    BonusIssue = "BonusIssue"
    RightsIssue = "RightsIssue"

class AllotmentFlagType(str, enum.Enum):
    Regular = "Regular"
    IrregularAllotment = "IrregularAllotment"
    MissingApproval = "MissingApproval"
    RelatedPartyAllotment = "RelatedPartyAllotment"
    PriceDiscrepancy = "PriceDiscrepancy"

class AlertSource(str, enum.Enum):
    MCA = "MCA"
    SEBI = "SEBI"
    NCLT = "NCLT"
    NCLAT = "NCLAT"
    SupremeCourt = "SupremeCourt"
    HighCourt = "HighCourt"
    RBI = "RBI"
    CCI = "CCI"
    IBBI = "IBBI"
    ED = "ED"
    IT = "IT"
    GST = "GST"
    ROC = "ROC"
    Custom = "Custom"

class AlertType(str, enum.Enum):
    PendingLitigation = "PendingLitigation"
    RegulatoryPenalty = "RegulatoryPenalty"
    InsolvencyProceeding = "InsolvencyProceeding"
    Investigation = "Investigation"
    ComplianceFailure = "ComplianceFailure"
    DirectorDisqualification = "DirectorDisqualification"
    DefaultNotice = "DefaultNotice"
    SuspensionOrder = "SuspensionOrder"
    CompoundingOrder = "CompoundingOrder"
    ContemptProceeding = "ContemptProceeding"

class RegulatoryEntityType(str, enum.Enum):
    Company = "Company"
    Director = "Director"
    Promoter = "Promoter"
    RelatedEntity = "RelatedEntity"

class FourLevelRisk(str, enum.Enum):
    Low = "Low"
    Medium = "Medium"
    High = "High"
    Critical = "Critical"

class AlertStatus(str, enum.Enum):
    Active = "Active"
    Disposed = "Disposed"
    Appealed = "Appealed"
    Stayed = "Stayed"
    Closed = "Closed"

class ResolutionPlanStatus(str, enum.Enum):
    NotSubmitted = "NotSubmitted"
    UnderReview = "UnderReview"
    Approved = "Approved"
    Liquidation = "Liquidation"

class AvoidanceTransactionType(str, enum.Enum):
    Preferential = "Preferential"
    Undervalued = "Undervalued"
    Fraudulent = "Fraudulent"
    Extortionate = "Extortionate"

class IBCSection(str, enum.Enum):
    Section43 = "Section43"
    Section45 = "Section45"
    Section66 = "Section66"
    Section50 = "Section50"
    Section49 = "Section49"

class CounterpartyRelationship(str, enum.Enum):
    RelatedParty = "RelatedParty"
    Director = "Director"
    Promoter = "Promoter"
    Associate = "Associate"
    Unrelated = "Unrelated"

class RiskClassification(str, enum.Enum):
    LowRisk = "LowRisk"
    ModerateRisk = "ModerateRisk"
    HighRisk = "HighRisk"
    CriticalRisk = "CriticalRisk"

class DiligenceChatRole(str, enum.Enum):
    User = "User"
    Assistant = "Assistant"


# ─── DILIGENCE INTELLIGENCE ENGINES: NEW MODELS ───

class CorporateProfile(Base):
    __tablename__ = "clm_corporate_profiles"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), unique=True, index=True)
    company_name: Mapped[str] = mapped_column(String(255))
    cin: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    pan: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    gstin: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    date_of_incorporation: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    registered_office: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    company_type: Mapped[Optional[CompanyType]] = mapped_column(Enum(CompanyType, name="companytype"), nullable=True)
    authorized_capital: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    paid_up_capital: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    directors: Mapped[list] = mapped_column(JSON, default=list)
    shareholders: Mapped[list] = mapped_column(JSON, default=list)
    subsidiaries: Mapped[list] = mapped_column(JSON, default=list)
    holding_companies: Mapped[list] = mapped_column(JSON, default=list)
    auditor: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    extracted_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    extraction_source: Mapped[ProfileExtractionSource] = mapped_column(Enum(ProfileExtractionSource, name="profileextractionsource"), default=ProfileExtractionSource.Document)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")


class ShareAllotmentRecord(Base):
    __tablename__ = "clm_share_allotment_records"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    allotment_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    allottee_name: Mapped[str] = mapped_column(String(255))
    allottee_category: Mapped[AllotteeCategory] = mapped_column(Enum(AllotteeCategory, name="allotteecategory"), default=AllotteeCategory.Other)
    shares_allotted: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    consideration: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    consideration_type: Mapped[Optional[ConsiderationType]] = mapped_column(Enum(ConsiderationType, name="considerationtype"), nullable=True)
    board_resolution_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    shareholder_approval_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    roc_filing_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    roc_filing_reference: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    flag_type: Mapped[Optional[AllotmentFlagType]] = mapped_column(Enum(AllotmentFlagType, name="allotmentflagtype"), nullable=True)
    flag_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    document_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="SET NULL"), nullable=True)
    page_reference: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document: Mapped[Optional["DiligenceDocument"]] = relationship("DiligenceDocument")


class RegulatoryAlert(Base):
    __tablename__ = "clm_regulatory_alerts"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    alert_source: Mapped[AlertSource] = mapped_column(Enum(AlertSource, name="alertsource"))
    alert_type: Mapped[AlertType] = mapped_column(Enum(AlertType, name="alerttype"))
    entity_name: Mapped[str] = mapped_column(String(255))
    entity_type: Mapped[RegulatoryEntityType] = mapped_column(Enum(RegulatoryEntityType, name="regulatoryentitytype"))
    case_number: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    order_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    description: Mapped[str] = mapped_column(Text)
    penalty_amount: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    severity: Mapped[FourLevelRisk] = mapped_column(Enum(FourLevelRisk, name="fourlevelrisk"))
    status: Mapped[AlertStatus] = mapped_column(Enum(AlertStatus, name="alertstatus"), default=AlertStatus.Active)
    source_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    document_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document: Mapped[Optional["DiligenceDocument"]] = relationship("DiligenceDocument")


class InsolvencyAnalysis(Base):
    __tablename__ = "clm_insolvency_analyses"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), unique=True, index=True)
    corporate_debtor_name: Mapped[str] = mapped_column(String(255))
    cin: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    cirp_commencement_date: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    nclt_bench: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    cp_number: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    resolution_professional: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    rp_registration_number: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total_claims_admitted: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    financial_creditors: Mapped[list] = mapped_column(JSON, default=list)
    operational_creditors: Mapped[list] = mapped_column(JSON, default=list)
    related_party_creditors: Mapped[list] = mapped_column(JSON, default=list)
    total_assets: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    total_liabilities: Mapped[Optional[float]] = mapped_column(Numeric(18, 2), nullable=True)
    resolution_plan_status: Mapped[Optional[ResolutionPlanStatus]] = mapped_column(Enum(ResolutionPlanStatus, name="resolutionplanstatus"), nullable=True)
    extracted_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")


class AvoidanceTransaction(Base):
    __tablename__ = "clm_avoidance_transactions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    transaction_type: Mapped[AvoidanceTransactionType] = mapped_column(Enum(AvoidanceTransactionType, name="avoidancetransactiontype"))
    ibc_section: Mapped[IBCSection] = mapped_column(Enum(IBCSection, name="ibcsection"))
    transaction_date: Mapped[datetime.date] = mapped_column(Date)
    amount: Mapped[float] = mapped_column(Numeric(18, 2))
    counterparty_name: Mapped[str] = mapped_column(String(255))
    counterparty_relationship: Mapped[CounterpartyRelationship] = mapped_column(Enum(CounterpartyRelationship, name="counterpartyrelationship"))
    days_before_cirp: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    lookback_period_applicable: Mapped[int] = mapped_column(Integer)
    within_lookback_window: Mapped[bool] = mapped_column(Boolean, default=False)
    description: Mapped[str] = mapped_column(Text)
    risk_level: Mapped[FourLevelRisk] = mapped_column(Enum(FourLevelRisk, name="fourlevelrisk"))
    legal_basis: Mapped[str] = mapped_column(Text)
    document_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="SET NULL"), nullable=True)
    page_reference: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document: Mapped[Optional["DiligenceDocument"]] = relationship("DiligenceDocument")


class FinancialRiskProfile(Base):
    __tablename__ = "clm_financial_risk_profiles"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), unique=True, index=True)
    analysis_period_from: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)
    analysis_period_to: Mapped[Optional[datetime.date]] = mapped_column(Date, nullable=True)

    revenue_data: Mapped[list] = mapped_column(JSON, default=list)
    ebitda_data: Mapped[list] = mapped_column(JSON, default=list)
    pat_data: Mapped[list] = mapped_column(JSON, default=list)
    total_debt: Mapped[list] = mapped_column(JSON, default=list)
    total_assets: Mapped[list] = mapped_column(JSON, default=list)
    current_assets: Mapped[list] = mapped_column(JSON, default=list)
    current_liabilities: Mapped[list] = mapped_column(JSON, default=list)
    contingent_liabilities: Mapped[list] = mapped_column(JSON, default=list)
    related_party_transactions: Mapped[list] = mapped_column(JSON, default=list)

    debt_to_equity: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    current_ratio: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    interest_coverage: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    revenue_cagr: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ebitda_margin_avg: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    red_flags: Mapped[list] = mapped_column(JSON, default=list)
    financial_risk_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    extracted_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")


class RiskScoreCard(Base):
    __tablename__ = "clm_risk_score_cards"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), unique=True, index=True)

    contract_risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    regulatory_risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    financial_risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    corporate_risk_score: Mapped[float] = mapped_column(Float, default=0.0)

    overall_risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    risk_classification: Mapped[RiskClassification] = mapped_column(Enum(RiskClassification, name="riskclassification"), default=RiskClassification.LowRisk)

    legal_impact_score: Mapped[float] = mapped_column(Float, default=0.0)
    financial_impact_score: Mapped[float] = mapped_column(Float, default=0.0)
    operational_impact_score: Mapped[float] = mapped_column(Float, default=0.0)

    critical_count: Mapped[int] = mapped_column(Integer, default=0)
    high_count: Mapped[int] = mapped_column(Integer, default=0)
    medium_count: Mapped[int] = mapped_column(Integer, default=0)
    low_count: Mapped[int] = mapped_column(Integer, default=0)

    overall_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    data_completeness: Mapped[float] = mapped_column(Float, default=0.0)

    computed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    computation_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")


class RAGChunkIndex(Base):
    __tablename__ = "clm_rag_chunk_index"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_documents.id", ondelete="CASCADE"), index=True)
    chunk_index: Mapped[int] = mapped_column(Integer)
    chunk_text: Mapped[str] = mapped_column(Text)
    page_number: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    document_filename: Mapped[str] = mapped_column(String(255))
    keyword_index: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    document: Mapped["DiligenceDocument"] = relationship("DiligenceDocument")


class ChatConversation(Base):
    __tablename__ = "clm_diligence_chat_conversations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_projects.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    project: Mapped["DiligenceProject"] = relationship("DiligenceProject")
    creator: Mapped["User"] = relationship("User")
    messages: Mapped[List["ChatMessage"]] = relationship("ChatMessage", back_populates="conversation", cascade="all, delete-orphan", order_by="ChatMessage.sequence_number")


class ChatMessage(Base):
    __tablename__ = "clm_diligence_chat_messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_diligence_chat_conversations.id", ondelete="CASCADE"), index=True)
    role: Mapped[DiligenceChatRole] = mapped_column(Enum(DiligenceChatRole, name="diligencechatrole"))
    content: Mapped[str] = mapped_column(Text)
    retrieved_chunks: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    sequence_number: Mapped[int] = mapped_column(Integer)
    token_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    conversation: Mapped["ChatConversation"] = relationship("ChatConversation", back_populates="messages")


# ─── USER ACCESS RELATIONSHIP DYNAMIC EXTENSION ───
if not hasattr(User, "assigned_cases"):
    User.assigned_cases = relationship("Matter", foreign_keys="[Matter.assigned_associate_id]", lazy="selectin")

if not hasattr(User, "assigned_matter_ids"):
    @property
    def user_assigned_matter_ids(self):
        return [m.id for m in self.assigned_cases]
    User.assigned_matter_ids = user_assigned_matter_ids
