import os
import uuid
from datetime import datetime, date
from decimal import Decimal
from enum import Enum as PyEnum
from typing import List, Optional, Dict, Any

from sqlalchemy import (
    String, Text, Boolean, DateTime, Date, ForeignKey, 
    Numeric, Float, JSON, Enum, Index
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

# ─── DATABASE SETUP ───
from core.config import DATABASE_URL, DB_POOL_SIZE, DB_MAX_OVERFLOW, DB_POOL_RECYCLE

if DATABASE_URL.startswith("sqlite"):
    engine = create_async_engine(
        DATABASE_URL, 
        echo=False, 
        connect_args={
            "check_same_thread": False,
            "timeout": 30
        }
    )
    from sqlalchemy import event
    @event.listens_for(engine.sync_engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()
else:
    engine = create_async_engine(
        DATABASE_URL, 
        echo=False,
        pool_size=DB_POOL_SIZE,
        max_overflow=DB_MAX_OVERFLOW,
        pool_recycle=DB_POOL_RECYCLE
    )
async_session = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


# ─── ENUMS ───
class TemplateCategory(str, PyEnum):
    NDA = "NDA"
    MSA = "MSA"
    SLA = "SLA"
    Employment = "Employment"
    Retainer = "Retainer"
    Custom = "Custom"


class FieldType(str, PyEnum):
    text = "text"
    number = "number"
    date = "date"
    select = "select"


class RiskLevel(str, PyEnum):
    Low = "Low"
    Medium = "Medium"
    High = "High"


class ContractStatus(str, PyEnum):
    Drafting = "Drafting"
    Pending_Partner_Approval = "Pending_Partner_Approval"
    Dispatched_For_Esign = "Dispatched_For_Esign"
    Executed = "Executed"
    Archived = "Archived"
    Reviewed = "Reviewed"


class SignerRole(str, PyEnum):
    Admin = "Admin"
    Associate = "Associate"
    Client = "Client"


class CLMEventType(str, PyEnum):
    TerminationDeadline = "TerminationDeadline"
    RenewalWindow = "RenewalWindow"
    ReviewMilestone = "ReviewMilestone"
    Hearing = "Hearing"


# ─── EXISTING SYSTEM MODELS (MIRRORED FOR RELATIONS) ───
class User(Base):
    __tablename__ = "User"
    
    id: Mapped[str] = mapped_column(String, primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    firstName: Mapped[str] = mapped_column(String)
    lastName: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String, default="ASSOCIATE")
    is_active: Mapped[bool] = mapped_column(Boolean, name="isActive", default=True)
    hashed_password: Mapped[Optional[str]] = mapped_column(String, name="hashedPassword", nullable=True)


class Matter(Base):
    __tablename__ = "Case"  # Maps to Prisma's Case model
    
    id: Mapped[str] = mapped_column(String, primary_key=True)
    caseNumber: Mapped[str] = mapped_column(String, unique=True, index=True)
    name: Mapped[str] = mapped_column(String)
    practiceArea: Mapped[str] = mapped_column(String)
    status: Mapped[str] = mapped_column(String, default="Active")
    clientId: Mapped[str] = mapped_column(String, name="clientId")
    next_hearing_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    assigned_associate_id: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)




    # Relationships
    assigned_associate: Mapped[Optional["User"]] = relationship("User", foreign_keys=[assigned_associate_id])



# ─── CLM MODULE ORM MODELS ───

class ContractTemplate(Base):
    __tablename__ = "clm_contract_templates"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), index=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    body_template: Mapped[str] = mapped_column(Text)  # Stores base64 docx or Jinja2 template
    category: Mapped[TemplateCategory] = mapped_column(Enum(TemplateCategory), default=TemplateCategory.Custom)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    
    # Relationships
    creator: Mapped["User"] = relationship("User")
    variables: Mapped[List["VariableField"]] = relationship(
        "VariableField", back_populates="template", cascade="all, delete-orphan"
    )
    contracts: Mapped[List["Contract"]] = relationship(lambda: Contract, back_populates="template")


class VariableField(Base):
    __tablename__ = "clm_variable_fields"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_contract_templates.id", ondelete="CASCADE"))
    token_name: Mapped[str] = mapped_column(String(100))  # e.g., "{{CLIENT_NAME}}"
    display_label: Mapped[str] = mapped_column(String(255))
    field_type: Mapped[FieldType] = mapped_column(Enum(FieldType), default=FieldType.text)
    is_required: Mapped[bool] = mapped_column(Boolean, default=True)
    default_value: Mapped[Optional[str]] = mapped_column(String(255))
    options_json: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON)  # For select field options
    
    # Relationships
    template: Mapped["ContractTemplate"] = relationship(lambda: ContractTemplate, back_populates="variables")


class ClauseLibrary(Base):
    __tablename__ = "clm_clause_library"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(255), index=True)
    category: Mapped[str] = mapped_column(String(100), index=True)
    standard_language: Mapped[str] = mapped_column(Text)
    risk_level: Mapped[RiskLevel] = mapped_column(Enum(RiskLevel), default=RiskLevel.Low)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    
    # Relationships
    creator: Mapped["User"] = relationship("User")
    fallbacks: Mapped[List["FallbackClause"]] = relationship(
        "FallbackClause", back_populates="parent_clause", cascade="all, delete-orphan"
    )


class FallbackClause(Base):
    __tablename__ = "clm_fallback_clauses"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    parent_clause_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("clm_clause_library.id", ondelete="CASCADE")
    )
    fallback_language: Mapped[str] = mapped_column(Text)
    risk_level: Mapped[RiskLevel] = mapped_column(Enum(RiskLevel), default=RiskLevel.Medium)
    rank: Mapped[int] = mapped_column(default=1)  # Lower is preferred
    rationale: Mapped[Optional[str]] = mapped_column(Text)
    approved_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    
    # Relationships
    parent_clause: Mapped["ClauseLibrary"] = relationship(lambda: ClauseLibrary, back_populates="fallbacks")
    approver: Mapped["User"] = relationship("User")


class Contract(Base):
    __tablename__ = "clm_contracts"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    template_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("clm_contract_templates.id", ondelete="SET NULL")
    )
    matter_id: Mapped[str] = mapped_column(ForeignKey("Case.id"), index=True)
    associate_id: Mapped[str] = mapped_column(ForeignKey("User.id"), index=True)
    title: Mapped[str] = mapped_column(String(255))
    counterparty_name: Mapped[str] = mapped_column(String(255))
    counterparty_email: Mapped[str] = mapped_column(String(255))
    status: Mapped[ContractStatus] = mapped_column(Enum(ContractStatus), default=ContractStatus.Drafting, index=True)
    filled_variables_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict)
    document_path: Mapped[Optional[str]] = mapped_column(String(512))
    pdf_path: Mapped[Optional[str]] = mapped_column(String(512))
    sha256_hash: Mapped[Optional[str]] = mapped_column(String(64))
    esign_token: Mapped[Optional[str]] = mapped_column(String(512))
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    executed_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    suggested_changes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Relationships
    template: Mapped[Optional["ContractTemplate"]] = relationship(lambda: ContractTemplate, back_populates="contracts")
    matter: Mapped["Matter"] = relationship("Matter")
    associate: Mapped["User"] = relationship("User")
    metadata_record: Mapped[Optional["ContractMetadata"]] = relationship(
        "ContractMetadata", back_populates="contract", cascade="all, delete-orphan"
    )
    signatures: Mapped[List["SignatureRecord"]] = relationship(
        "SignatureRecord", back_populates="contract", cascade="all, delete-orphan"
    )
    calendar_events: Mapped[List["CalendarEvent"]] = relationship(
        "CalendarEvent", back_populates="contract", cascade="all, delete-orphan"
    )
    ai_reviews: Mapped[List["ContractAIReview"]] = relationship(
        "ContractAIReview", back_populates="contract", cascade="all, delete-orphan"
    )
    notification_logs: Mapped[List["NotificationLog"]] = relationship(
        "NotificationLog", back_populates="contract", cascade="all, delete-orphan"
    )


class ContractMetadata(Base):
    __tablename__ = "clm_contract_metadata"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("clm_contracts.id", ondelete="CASCADE"), unique=True
    )
    termination_date: Mapped[Optional[date]] = mapped_column(Date)
    renewal_date: Mapped[Optional[date]] = mapped_column(Date)
    auto_renewal_window_days: Mapped[int] = mapped_column(default=30)
    contract_value: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    governing_law: Mapped[Optional[str]] = mapped_column(String(100))
    notice_period_days: Mapped[int] = mapped_column(default=30)
    extracted_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    extraction_confidence_score: Mapped[float] = mapped_column(Float, default=1.0)
    
    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="metadata_record")


class SignatureRecord(Base):
    __tablename__ = "clm_signature_records"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("clm_contracts.id", ondelete="CASCADE")
    )
    signer_name: Mapped[str] = mapped_column(String(255))
    signer_email: Mapped[str] = mapped_column(String(255))
    signer_role: Mapped[SignerRole] = mapped_column(Enum(SignerRole))
    signed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    ip_address: Mapped[Optional[str]] = mapped_column(String(45))  # Supports IPv6
    signature_image_b64: Mapped[Optional[str]] = mapped_column(Text)
    audit_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict)  # Audit log payload
    
    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="signatures")


class CalendarEvent(Base):
    __tablename__ = "clm_calendar_events"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("clm_contracts.id", ondelete="CASCADE"), nullable=True
    )
    matter_id: Mapped[str] = mapped_column(ForeignKey("Case.id"), index=True)
    event_type: Mapped[CLMEventType] = mapped_column(Enum(CLMEventType))
    event_date: Mapped[date] = mapped_column(Date, index=True)
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[Optional[str]] = mapped_column(Text)
    is_notified: Mapped[bool] = mapped_column(Boolean, default=False)
    
    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="calendar_events")
    matter: Mapped["Matter"] = relationship("Matter")


class ContractAIReview(Base):
    __tablename__ = "clm_contract_ai_reviews"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("clm_contracts.id", ondelete="CASCADE")
    )
    review_json: Mapped[Dict[str, Any]] = mapped_column(JSON)
    overall_risk: Mapped[RiskLevel] = mapped_column(Enum(RiskLevel))
    reviewed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    model_version: Mapped[str] = mapped_column(String(50))
    
    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="ai_reviews")


class NotificationLog(Base):
    __tablename__ = "clm_notification_logs"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("clm_contracts.id", ondelete="CASCADE")
    )
    recipient_email: Mapped[str] = mapped_column(String(255))
    event_type: Mapped[str] = mapped_column(String(100))
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    success: Mapped[bool] = mapped_column(Boolean)
    error_message: Mapped[Optional[str]] = mapped_column(Text)
    
    # Relationships
    contract: Mapped["Contract"] = relationship(lambda: Contract, back_populates="notification_logs")
