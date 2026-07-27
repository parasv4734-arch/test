import uuid
from datetime import datetime, date as dt_date
from enum import Enum as PyEnum
from typing import Optional, List, Dict, Any

from sqlalchemy import (
    String, Text, Boolean, DateTime, Date, ForeignKey, 
    Integer, Float, JSON, Enum, Index, func
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy import Text as _Text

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
    petitioner_advocate: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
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
    daily_digest_time: Mapped[str] = mapped_column(String(5), default="07:00")
    include_unmatched: Mapped[bool] = mapped_column(Boolean, default=False)
    cc_partner: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ─── COMPOSITE INDEXES ───
Index("ix_clm_daily_cause_list_sync_date_court_code", DailyCauseListSync.sync_date, DailyCauseListSync.court_code)


class DownloadedFile(Base):
    __tablename__ = "clm_downloaded_file"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    sync_run_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_cause_list_sync_run.id", ondelete="CASCADE"), index=True, nullable=True)
    court_code: Mapped[str] = mapped_column(String(50), index=True)
    source_url: Mapped[str] = mapped_column(String(1024))
    original_filename: Mapped[str] = mapped_column(String(255))
    normalized_filename: Mapped[str] = mapped_column(String(255))
    file_path: Mapped[str] = mapped_column(String(512))
    file_size_bytes: Mapped[int] = mapped_column(Integer)
    sha256_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    file_type: Mapped[str] = mapped_column(String(50))  # PDF, HTML, ZIP, DOCX, DOC, JPEG, PNG, TIFF, Unknown
    pdf_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # Searchable, Scanned, Mixed, NotApplicable
    download_status: Mapped[str] = mapped_column(String(50), default="Pending")  # Pending, Downloading, Complete, Failed, Duplicate
    retry_count: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    downloaded_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    # ── Pipeline-stage tracking (added for Court Intelligence Pipeline) ──
    target_date: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True, index=True)
    processing_status: Mapped[str] = mapped_column(String(50), default="Queued")
    extracted_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    structured_data: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    detected_mime: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    file_class: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    sync_run: Mapped["CauseListSyncRun"] = relationship("CauseListSyncRun")



class ProcessingJob(Base):
    __tablename__ = "clm_processing_job"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    downloaded_file_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_downloaded_file.id", ondelete="CASCADE"), index=True)
    job_type: Mapped[str] = mapped_column(String(50))  # Classify, OCR, Parse, AIExtract, AISummarize, Index
    status: Mapped[str] = mapped_column(String(50), default="Queued")  # Queued, Running, Complete, Failed, Skipped
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    duration_seconds: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    output_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0)
    celery_task_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    downloaded_file: Mapped["DownloadedFile"] = relationship("DownloadedFile")


class CourtCase(Base):
    __tablename__ = "clm_court_case"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    court_code: Mapped[str] = mapped_column(String(50), index=True)
    case_number: Mapped[str] = mapped_column(String(100), index=True)
    case_type: Mapped[str] = mapped_column(String(50))
    case_year: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(512))
    petitioner: Mapped[str] = mapped_column(String(255))
    respondent: Mapped[str] = mapped_column(String(255))
    current_status: Mapped[str] = mapped_column(String(50), default="Unknown")  # Pending, Disposed, PartHeard, Reserved, Adjourned, Unknown
    current_bench: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    current_judge: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    next_hearing_date: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    last_heard_date: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    disposal_date: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    total_hearings: Mapped[int] = mapped_column(Integer, default=0)
    linked_matter_id: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id", ondelete="SET NULL"), nullable=True)
    tracked_by: Mapped[List[str]] = mapped_column(JSON, default=list)  # [user_ids watching this case]
    first_seen_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    last_updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    linked_matter: Mapped[Optional["Matter"]] = relationship("Matter")


class Hearing(Base):
    __tablename__ = "clm_hearing"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_court_case.id", ondelete="CASCADE"), index=True)
    hearing_date: Mapped[dt_date] = mapped_column(Date, index=True)
    court_number: Mapped[str] = mapped_column(String(50))
    item_number: Mapped[int] = mapped_column(Integer)
    bench: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    judge: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    stage: Mapped[str] = mapped_column(String(255))
    purpose: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    outcome: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    next_date: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    downloaded_file_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_downloaded_file.id", ondelete="SET NULL"), nullable=True)
    ai_extracted: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    case: Mapped["CourtCase"] = relationship("CourtCase")
    downloaded_file: Mapped[Optional["DownloadedFile"]] = relationship("DownloadedFile")


class CourtOrder(Base):
    __tablename__ = "clm_court_order"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_court_case.id", ondelete="CASCADE"), index=True)
    order_date: Mapped[dt_date] = mapped_column(Date, index=True)
    court_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    order_number: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pdf_path: Mapped[str] = mapped_column(String(512))
    sha256_hash: Mapped[str] = mapped_column(String(64), unique=True)
    version_number: Mapped[int] = mapped_column(Integer, default=1)
    previous_version_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_court_order.id", ondelete="SET NULL"), nullable=True)
    extracted_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_facts: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_issues: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_held: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_directions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_next_hearing: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    ai_deadlines: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # [{description, date}]
    processing_status: Mapped[str] = mapped_column(String(50), default="Pending")  # Pending, Extracting, Summarizing, Complete, Failed
    downloaded_file_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_downloaded_file.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    case: Mapped["CourtCase"] = relationship("CourtCase")
    previous_version: Mapped[Optional["CourtOrder"]] = relationship("CourtOrder", remote_side=[id])
    downloaded_file: Mapped[Optional["DownloadedFile"]] = relationship("DownloadedFile")


class CaseTracking(Base):
    __tablename__ = "clm_case_tracking"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_court_case.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("User.id", ondelete="CASCADE"), index=True)
    matter_id: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id", ondelete="SET NULL"), nullable=True)
    notify_email: Mapped[bool] = mapped_column(Boolean, default=True)
    check_hearing_change: Mapped[bool] = mapped_column(Boolean, default=True)
    check_order_change: Mapped[bool] = mapped_column(Boolean, default=True)
    check_status_change: Mapped[bool] = mapped_column(Boolean, default=True)
    last_notified_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    case: Mapped["CourtCase"] = relationship("CourtCase")
    user: Mapped["User"] = relationship("User")
    matter: Mapped[Optional["Matter"]] = relationship("Matter")


class AdapterConfig(Base):
    __tablename__ = "clm_adapter_config"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    court_code: Mapped[str] = mapped_column(ForeignKey("clm_court_registry.court_code", ondelete="CASCADE"), unique=True, index=True)
    adapter_class: Mapped[str] = mapped_column(String(255))
    base_url: Mapped[str] = mapped_column(String(512))
    requires_login: Mapped[bool] = mapped_column(Boolean, default=False)
    requires_captcha: Mapped[bool] = mapped_column(Boolean, default=False)
    login_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    username_env_var: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    password_env_var: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    search_method: Mapped[str] = mapped_column(String(50))  # FormSubmit, DirectURL, APICall, BrowserNav
    supports_cause_list: Mapped[bool] = mapped_column(Boolean, default=True)
    supports_case_search: Mapped[bool] = mapped_column(Boolean, default=False)
    supports_order_download: Mapped[bool] = mapped_column(Boolean, default=False)
    rate_limit_seconds: Mapped[float] = mapped_column(Float, default=2.0)
    custom_config: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_success_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    last_failure_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0)

    # Relationships
    court: Mapped["CourtRegistry"] = relationship("CourtRegistry")


class SearchIndex(Base):
    __tablename__ = "clm_search_index"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_court_case.id", ondelete="CASCADE"), nullable=True)
    hearing_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_hearing.id", ondelete="CASCADE"), nullable=True)
    order_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("clm_court_order.id", ondelete="CASCADE"), nullable=True)
    index_type: Mapped[str] = mapped_column(String(50))  # Case, Hearing, Order, CauseList
    court_code: Mapped[str] = mapped_column(String(50))
    full_text: Mapped[str] = mapped_column(Text)
    # TSVECTOR is Postgres-only. This app runs on SQLite in dev (see .env DATABASE_URL),
    # and the raw TSVECTOR type has no SQLite compiler, so every INSERT/SELECT that touched
    # this column (e.g. AI-extraction persisting a new case, or full-text search) raised a
    # CompileError. with_variant() renders it as TEXT on SQLite, matching what migration
    # 011_court_intelligence.py already does at the schema level.
    search_vector: Mapped[Any] = mapped_column(TSVECTOR().with_variant(_Text(), "sqlite"), nullable=True)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, name="metadata", default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    case: Mapped[Optional["CourtCase"]] = relationship("CourtCase")
    hearing: Mapped[Optional["Hearing"]] = relationship("Hearing")
    order: Mapped[Optional["CourtOrder"]] = relationship("CourtOrder")


class CaseIntelligence(Base):
    __tablename__ = "clm_case_intelligence"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clm_court_case.id", ondelete="CASCADE"), unique=True, index=True)
    total_hearings: Mapped[int] = mapped_column(Integer, default=0)
    avg_days_between_hearings: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    total_orders: Mapped[int] = mapped_column(Integer, default=0)
    adjournment_count: Mapped[int] = mapped_column(Integer, default=0)
    interim_order_count: Mapped[int] = mapped_column(Integer, default=0)
    last_substantive_hearing: Mapped[Optional[dt_date]] = mapped_column(Date, nullable=True)
    bench_history: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # [{judge, bench, from_date, to_date}]
    stage_progression: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)  # [{stage, date}]
    ai_case_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_current_position: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_key_directions: Mapped[List[str]] = mapped_column(JSON, default=list)
    ai_risk_assessment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    computed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    case: Mapped["CourtCase"] = relationship("CourtCase")

