import uuid
import enum
from datetime import datetime, date as dt_date
from typing import Optional, List
from sqlalchemy import String, ForeignKey, Text, Float, Integer, DateTime, Enum, Date, Boolean, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from models.clm import Base, User, Matter

# ─── ENUMS ───
class ResearchType(str, enum.Enum):
    CaseLaw = "CaseLaw"
    Statute = "Statute"
    Constitutional = "Constitutional"
    ContractualPrinciples = "ContractualPrinciples"
    CriminalLaw = "CriminalLaw"
    FamilyLaw = "FamilyLaw"
    InsolvencyIBC = "InsolvencyIBC"
    TaxGST = "TaxGST"
    ArbitrationADR = "ArbitrationADR"
    IPLaw = "IPLaw"
    Custom = "Custom"

class Jurisdiction(str, enum.Enum):
    SupremeCourt = "SupremeCourt"
    HighCourt = "HighCourt"
    DistrictCourt = "DistrictCourt"
    NCLAT = "NCLAT"
    NCLT = "NCLT"
    SAT = "SAT"
    ITAT = "ITAT"
    AllIndianCourts = "AllIndianCourts"
    Custom = "Custom"

class SessionStatus(str, enum.Enum):
    Active = "Active"
    Completed = "Completed"
    Archived = "Archived"

class MessageRole(str, enum.Enum):
    System = "System"
    User = "User"
    Assistant = "Assistant"

class MessageType(str, enum.Enum):
    Query = "Query"
    LegalAnalysis = "LegalAnalysis"
    CaseLawResponse = "CaseLawResponse"
    StatuteAnalysis = "StatuteAnalysis"
    ArgumentFramework = "ArgumentFramework"
    CounterArguments = "CounterArguments"
    Memo = "Memo"
    DraftPleading = "DraftPleading"
    ClarificationRequest = "ClarificationRequest"

class DocumentFormat(str, enum.Enum):
    PDF = "PDF"
    DOCX = "DOCX"
    TXT = "TXT"
    Scanned_PDF = "Scanned_PDF"
    Image = "Image"

class ProcessingStatus(str, enum.Enum):
    Uploading = "Uploading"
    Converting = "Converting"
    OCR_Processing = "OCR_Processing"
    Chunking = "Chunking"
    Ready = "Ready"
    Failed = "Failed"

class OutputType(str, enum.Enum):
    LegalMemo = "LegalMemo"
    ArgumentBrief = "ArgumentBrief"
    CaseSummary = "CaseSummary"
    StatuteNote = "StatuteNote"
    RiskMatrix = "RiskMatrix"
    DraftPleading = "DraftPleading"
    OpinionLetter = "OpinionLetter"
    ResearchNote = "ResearchNote"

class EntryType(str, enum.Enum):
    CaseLaw = "CaseLaw"
    Statute = "Statute"
    Circular = "Circular"
    Notification = "Notification"
    LegalPrinciple = "LegalPrinciple"
    Judgment = "Judgment"


class BenchStrength(str, enum.Enum):
    SingleJudge = "SingleJudge"
    DivisionBench = "DivisionBench"
    FullBench = "FullBench"
    ConstitutionBench = "ConstitutionBench"

class SourceType(str, enum.Enum):
    AIExtracted = "AIExtracted"
    ManualEntry = "ManualEntry"
    ImportedSCCOnline = "ImportedSCCOnline"
    ImportedManupatra = "ImportedManupatra"
    FirmPrecedent = "FirmPrecedent"

class DatasetStatus(str, enum.Enum):
    Building = "Building"
    ReadyForReview = "ReadyForReview"
    Approved = "Approved"
    Exported = "Exported"
    Archived = "Archived"

class ExportFormat(str, enum.Enum):
    JSONL = "JSONL"
    CSV = "CSV"
    Alpaca = "Alpaca"
    ShareGPT = "ShareGPT"

class QualityLabel(str, enum.Enum):
    Gold = "Gold"
    Silver = "Silver"
    Bronze = "Bronze"


# ─── MODELS ───

class ResearchSession(Base):
    __tablename__ = "clm_research_sessions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    matter_id: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255))
    research_type: Mapped[ResearchType] = mapped_column(Enum(ResearchType, name="researchtype"))
    jurisdiction: Mapped[Jurisdiction] = mapped_column(Enum(Jurisdiction, name="jurisdiction"))
    jurisdiction_custom: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    status: Mapped[SessionStatus] = mapped_column(Enum(SessionStatus, name="sessionstatus"), default=SessionStatus.Active)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    matter: Mapped[Optional["Matter"]] = relationship("Matter")
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    messages: Mapped[List["ResearchMessage"]] = relationship(
        "ResearchMessage", back_populates="session", cascade="all, delete-orphan"
    )
    documents: Mapped[List["ResearchDocument"]] = relationship(
        "ResearchDocument", back_populates="session", cascade="all, delete-orphan"
    )
    outputs: Mapped[List["ResearchOutput"]] = relationship(
        "ResearchOutput", back_populates="session", cascade="all, delete-orphan"
    )


class ResearchDocument(Base):
    __tablename__ = "clm_research_documents"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_research_sessions.id", ondelete="CASCADE"), index=True)
    original_filename: Mapped[str] = mapped_column(String(255))
    original_format: Mapped[DocumentFormat] = mapped_column(Enum(DocumentFormat, name="documentformat"))
    file_path: Mapped[str] = mapped_column(String(512))
    markdown_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    processing_status: Mapped[ProcessingStatus] = mapped_column(
        Enum(ProcessingStatus, name="processingstatus"), default=ProcessingStatus.Uploading
    )
    ocr_used: Mapped[bool] = mapped_column(Boolean, default=False)
    ocr_confidence_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    total_chunks: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    word_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    page_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    uploaded_by: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    session: Mapped["ResearchSession"] = relationship("ResearchSession", back_populates="documents")
    uploader: Mapped["User"] = relationship("User", foreign_keys=[uploaded_by])
    chunks: Mapped[List["DocumentChunk"]] = relationship(
        "DocumentChunk", back_populates="document", cascade="all, delete-orphan"
    )


class ResearchMessage(Base):
    __tablename__ = "clm_research_messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_research_sessions.id", ondelete="CASCADE"), index=True)
    role: Mapped[MessageRole] = mapped_column(Enum(MessageRole, name="messagerole"))
    content: Mapped[str] = mapped_column(Text)
    message_type: Mapped[MessageType] = mapped_column(Enum(MessageType, name="messagetype"))
    attached_document_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("clm_research_documents.id", ondelete="SET NULL"), nullable=True
    )
    token_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    sequence_number: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    session: Mapped["ResearchSession"] = relationship("ResearchSession", back_populates="messages")
    attached_document: Mapped[Optional["ResearchDocument"]] = relationship("ResearchDocument", foreign_keys=[attached_document_id])


class DocumentChunk(Base):
    __tablename__ = "clm_document_chunks"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_research_documents.id", ondelete="CASCADE"), index=True)
    chunk_index: Mapped[int] = mapped_column(Integer)
    content: Mapped[str] = mapped_column(Text)
    word_count: Mapped[int] = mapped_column(Integer)
    page_start: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    page_end: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    embedding_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    document: Mapped["ResearchDocument"] = relationship("ResearchDocument", back_populates="chunks")


class ResearchOutput(Base):
    __tablename__ = "clm_research_outputs"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_research_sessions.id", ondelete="CASCADE"), index=True)
    message_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_research_messages.id", ondelete="CASCADE"), index=True)
    output_type: Mapped[OutputType] = mapped_column(Enum(OutputType, name="outputtype"))
    title: Mapped[str] = mapped_column(String(255))
    structured_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    markdown_content: Mapped[str] = mapped_column(Text)
    pdf_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    is_saved: Mapped[bool] = mapped_column(Boolean, default=False)
    kb_extracted: Mapped[bool] = mapped_column(Boolean, default=False)
    saved_to_matter_id: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    session: Mapped["ResearchSession"] = relationship("ResearchSession", back_populates="outputs")
    message: Mapped["ResearchMessage"] = relationship("ResearchMessage", foreign_keys=[message_id])
    matter: Mapped[Optional["Matter"]] = relationship("Matter", foreign_keys=[saved_to_matter_id])


class TrainingFeedback(Base):
    __tablename__ = "clm_training_feedbacks"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    output_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_research_outputs.id", ondelete="CASCADE"), index=True)
    reviewed_by: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    accuracy_rating: Mapped[int] = mapped_column(Integer)  # 1-5
    citation_correct: Mapped[bool] = mapped_column(Boolean)
    added_annotations: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    approved_for_training: Mapped[bool] = mapped_column(Boolean, default=False)
    added_to_dataset: Mapped[bool] = mapped_column(Boolean, default=False)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    output: Mapped["ResearchOutput"] = relationship("ResearchOutput")
    reviewer: Mapped["User"] = relationship("User", foreign_keys=[reviewed_by])


class LegalKnowledgeBase(Base):
    __tablename__ = "clm_legal_knowledge_base"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    entry_type: Mapped[EntryType] = mapped_column(Enum(EntryType, name="entrytype"))
    title: Mapped[str] = mapped_column(String(255))
    citation: Mapped[str] = mapped_column(String(255))
    court: Mapped[str] = mapped_column(String(255))
    date_of_judgment: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    area_of_law: Mapped[str] = mapped_column(String(255), index=True)
    headnotes: Mapped[str] = mapped_column(Text)
    full_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    added_by: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Extended KB Fields
    jurisdiction: Mapped[Optional[Jurisdiction]] = mapped_column(Enum(Jurisdiction, name="jurisdiction"), nullable=True)
    high_court_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    bench_strength: Mapped[Optional[BenchStrength]] = mapped_column(Enum(BenchStrength, name="benchstrength"), nullable=True)
    sub_topic: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    key_principles: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    ratio_decidendi: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    obiter_dicta: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    overruled_by: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    followed_by: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    distinguished_in: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    statutory_provisions: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    tags: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    source: Mapped[Optional[SourceType]] = mapped_column(Enum(SourceType, name="sourcetype"), nullable=True)
    training_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    training_approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    training_approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    quality_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    correction_count: Mapped[int] = mapped_column(Integer, default=0)

    # Relationships
    user: Mapped["User"] = relationship("User", foreign_keys=[added_by])
    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[training_approved_by])


class TrainingDataset(Base):
    __tablename__ = "clm_training_datasets"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    research_type: Mapped[str] = mapped_column(String(50))
    status: Mapped[DatasetStatus] = mapped_column(Enum(DatasetStatus, name="datasetstatus"), default=DatasetStatus.Building)
    total_pairs: Mapped[int] = mapped_column(Integer, default=0)
    approved_pairs: Mapped[int] = mapped_column(Integer, default=0)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True, index=True)
    exported_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    export_format: Mapped[Optional[ExportFormat]] = mapped_column(Enum(ExportFormat, name="exportformat"), nullable=True)
    file_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approved_by])


class TrainingPair(Base):
    __tablename__ = "clm_training_pairs"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    dataset_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_training_datasets.id", ondelete="CASCADE"), index=True)
    source_session_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_research_sessions.id", ondelete="SET NULL"), nullable=True)
    source_output_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_research_outputs.id", ondelete="SET NULL"), nullable=True)
    source_feedback_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_training_feedbacks.id", ondelete="SET NULL"), nullable=True)
    instruction: Mapped[str] = mapped_column(Text)
    context: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    response: Mapped[str] = mapped_column(Text)
    quality_label: Mapped[QualityLabel] = mapped_column(Enum(QualityLabel, name="qualitylabel"))
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True, index=True)
    rejection_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    dataset: Mapped["TrainingDataset"] = relationship("TrainingDataset")
    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approved_by])


class PromptVersion(Base):
    __tablename__ = "clm_prompt_versions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    version_tag: Mapped[str] = mapped_column(String(50), unique=True)
    research_type: Mapped[str] = mapped_column(String(50))
    system_prompt: Mapped[str] = mapped_column(Text)
    mode_prompts: Mapped[dict] = mapped_column(JSON)
    changelog: Mapped[str] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    activated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    performance_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])


class ResearchAnalytics(Base):
    __tablename__ = "clm_research_analytics"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    period_date: Mapped[dt_date] = mapped_column(Date, unique=True, index=True)
    total_sessions: Mapped[int] = mapped_column(Integer, default=0)
    total_messages: Mapped[int] = mapped_column(Integer, default=0)
    total_documents_processed: Mapped[int] = mapped_column(Integer, default=0)
    total_ocr_documents: Mapped[int] = mapped_column(Integer, default=0)
    avg_accuracy_rating: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    low_confidence_responses: Mapped[int] = mapped_column(Integer, default=0)
    citations_flagged: Mapped[int] = mapped_column(Integer, default=0)
    most_used_research_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    most_asked_jurisdiction: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    training_pairs_generated: Mapped[int] = mapped_column(Integer, default=0)
    knowledge_base_entries_added: Mapped[int] = mapped_column(Integer, default=0)
