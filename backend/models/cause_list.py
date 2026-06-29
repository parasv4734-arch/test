import uuid
from datetime import datetime, date as dt_date
from enum import Enum as PyEnum
from typing import Optional, List, Dict, Any

from sqlalchemy import (
    String, Text, Boolean, DateTime, Date, ForeignKey, 
    Integer, Float, JSON, Enum, Index, func
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from models.clm import Base, User, Matter

# ─── ENUMS ───
class SyncTriggerType(str, PyEnum):
    Scheduled = "Scheduled"
    Manual = "Manual"


class SyncRunStatus(str, PyEnum):
    Running = "Running"
    Completed = "Completed"
    PartialFailure = "PartialFailure"
    Failed = "Failed"


class FailureType(str, PyEnum):
    APITimeout = "APITimeout"
    UnexpectedFormat = "UnexpectedFormat"
    CaptchaBlock = "CaptchaBlock"
    HTTPError = "HTTPError"
    ParseError = "ParseError"
    Unknown = "Unknown"


# ─── MODELS ───
class CourtRegistry(Base):
    __tablename__ = "clm_court_registry"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    court_code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    court_name: Mapped[str] = mapped_column(String(255))
    state: Mapped[str] = mapped_column(String(100))
    ecourts_state_code: Mapped[str] = mapped_column(String(50))
    ecourts_district_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    api_endpoint_override: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    scrape_fallback_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    is_supported: Mapped[bool] = mapped_column(Boolean, default=True)
    last_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class FirmAdvocateRegistry(Base):
    __tablename__ = "clm_firm_advocate_registry"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    full_legal_name: Mapped[str] = mapped_column(String(255), index=True)
    state: Mapped[str] = mapped_column(String(100))
    court_complexes: Mapped[List[str]] = mapped_column(JSON)  # e.g., ["DHC", "SC"]
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    associate_id: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("User.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    creator: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    associate: Mapped[Optional["User"]] = relationship("User", foreign_keys=[associate_id])


class CauseListSyncRun(Base):
    __tablename__ = "clm_cause_list_sync_run"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    triggered_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    triggered_by: Mapped[SyncTriggerType] = mapped_column(Enum(SyncTriggerType))
    triggered_by_user_id: Mapped[Optional[str]] = mapped_column(ForeignKey("User.id"), nullable=True)
    status: Mapped[SyncRunStatus] = mapped_column(Enum(SyncRunStatus), default=SyncRunStatus.Running, index=True)
    courts_attempted: Mapped[List[str]] = mapped_column(JSON, default=list)
    courts_succeeded: Mapped[List[str]] = mapped_column(JSON, default=list)
    courts_failed: Mapped[List[str]] = mapped_column(JSON, default=list)
    total_listings_fetched: Mapped[int] = mapped_column(Integer, default=0)
    total_matches_found: Mapped[int] = mapped_column(Integer, default=0)
    error_log: Mapped[Optional[List[Dict[str, Any]]]] = mapped_column(JSON, nullable=True)
    email_dispatched: Mapped[bool] = mapped_column(Boolean, default=False)
    email_dispatched_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    triggered_by_user: Mapped[Optional["User"]] = relationship("User")
    daily_cause_lists: Mapped[List["DailyCauseListSync"]] = relationship(
        "DailyCauseListSync", back_populates="sync_run", cascade="all, delete-orphan"
    )
    failure_alerts: Mapped[List["SyncFailureAlert"]] = relationship(
        "SyncFailureAlert", back_populates="sync_run", cascade="all, delete-orphan"
    )
    notification_logs: Mapped[List["CauseListNotificationLog"]] = relationship(
        "CauseListNotificationLog", back_populates="sync_run", cascade="all, delete-orphan"
    )


class DailyCauseListSync(Base):
    __tablename__ = "clm_daily_cause_list_sync"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    sync_date: Mapped[dt_date] = mapped_column(Date, index=True)
    advocate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_firm_advocate_registry.id"), index=True)
    court_code: Mapped[str] = mapped_column(String(50), index=True)  # Mapped to clm_court_registry.court_code
    serial_number: Mapped[int] = mapped_column(Integer)
    court_room_number: Mapped[str] = mapped_column(String(50))
    presiding_judge: Mapped[str] = mapped_column(String(255))
    item_number: Mapped[str] = mapped_column(String(100))
    case_category: Mapped[str] = mapped_column(String(255))
    petitioner: Mapped[str] = mapped_column(String(255))
    respondent: Mapped[str] = mapped_column(String(255))
    raw_case_number: Mapped[str] = mapped_column(String(100))
    matched_matter_id: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id"), nullable=True, index=True)
    match_confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    sync_run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_cause_list_sync_run.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    advocate: Mapped["FirmAdvocateRegistry"] = relationship("FirmAdvocateRegistry")
    matched_matter: Mapped[Optional["Matter"]] = relationship("Matter")
    sync_run: Mapped["CauseListSyncRun"] = relationship("CauseListSyncRun", back_populates="daily_cause_lists")


class SyncFailureAlert(Base):
    __tablename__ = "clm_sync_failure_alert"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    sync_run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_cause_list_sync_run.id"), index=True)
    court_code: Mapped[str] = mapped_column(String(50))
    failure_type: Mapped[FailureType] = mapped_column(Enum(FailureType))
    error_detail: Mapped[str] = mapped_column(Text)
    retry_count: Mapped[int] = mapped_column(Integer, default=0)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    alerted_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    sync_run: Mapped["CauseListSyncRun"] = relationship("CauseListSyncRun", back_populates="failure_alerts")


class CauseListNotificationType(str, PyEnum):
    AdminDigest = "AdminDigest"
    AssociateDigest = "AssociateDigest"
    FailureAlert = "FailureAlert"


class CauseListNotificationLog(Base):
    __tablename__ = "clm_cause_list_notification_log"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    sync_run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_cause_list_sync_run.id"), index=True)
    recipient_email: Mapped[str] = mapped_column(String(255))
    email_type: Mapped[CauseListNotificationType] = mapped_column(Enum(CauseListNotificationType))
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    success: Mapped[bool] = mapped_column(Boolean)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Relationships
    sync_run: Mapped["CauseListSyncRun"] = relationship("CauseListSyncRun", back_populates="notification_logs")


NotificationLog = CauseListNotificationLog


class CourtSyncSettings(Base):
    __tablename__ = "clm_court_sync_settings"

    id: Mapped[str] = mapped_column(String(50), primary_key=True, default="default")
    email_trigger_time: Mapped[str] = mapped_column(String(5), default="17:00")
    additional_recipients: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ─── COMPOSITE INDEXES ───
Index("ix_clm_daily_cause_list_sync_date_court_code", DailyCauseListSync.sync_date, DailyCauseListSync.court_code)
