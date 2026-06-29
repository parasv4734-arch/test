from datetime import datetime
from enum import Enum
from typing import List, Optional
from uuid import uuid4
from sqlmodel import Field, Relationship, SQLModel

class EventType(str, Enum):
    COURT_HEARING = "court"
    FILING_DEADLINE = "discovery"
    CLIENT_CONSULTATION = "consult"
    INTERNAL_MEETING = "meeting"
    OTHER = "other"

class ReminderChannel(str, Enum):
    EMAIL = "Email"
    SMS = "SMS"
    PUSH = "Push"

class Client(SQLModel, table=True):
    __tablename__ = "Client"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    name: str
    email: str
    phone: str
    address: str
    createdAt: datetime = Field(default_factory=datetime.utcnow)
    updatedAt: datetime = Field(default_factory=datetime.utcnow)

    cases: List["Case"] = Relationship(back_populates="client")
    calendarEvents: List["CalendarEvent"] = Relationship(back_populates="client")

class CaseTeamAssignment(SQLModel, table=True):
    __tablename__ = "CaseTeamAssignment"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    caseId: str = Field(foreign_key="Case.id", ondelete="CASCADE")
    associateId: str = Field(foreign_key="Associate.id", ondelete="CASCADE")
    assignedAt: datetime = Field(default_factory=datetime.utcnow)

class Associate(SQLModel, table=True):
    __tablename__ = "Associate"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    name: str
    role: str
    practiceArea: str
    email: str
    phone: str
    avatar: str
    maxCaseLoad: int = Field(default=5)
    createdAt: datetime = Field(default_factory=datetime.utcnow)
    updatedAt: datetime = Field(default_factory=datetime.utcnow)

    calendarEvents: List["CalendarEvent"] = Relationship(back_populates="associate")


class Case(SQLModel, table=True):
    __tablename__ = "Case"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    caseNumber: str = Field(index=True, unique=True)
    name: str
    practiceArea: str
    status: str = Field(default="Active")
    billingMethod: str = Field(default="Hourly ($350/hr)")
    dateOpened: datetime = Field(default_factory=datetime.utcnow)
    description: Optional[str] = None
    clientId: str = Field(foreign_key="Client.id")
    createdAt: datetime = Field(default_factory=datetime.utcnow)
    updatedAt: datetime = Field(default_factory=datetime.utcnow)

    client: Client = Relationship(back_populates="cases")
    calendarEvents: List["CalendarEvent"] = Relationship(back_populates="case")

class EventReminder(SQLModel, table=True):
    __tablename__ = "EventReminder"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    eventId: str = Field(foreign_key="CalendarEvent.id", ondelete="CASCADE")
    triggerMinutesBefore: int  # e.g., 10080 for 1 week, 1440 for 1 day, 120 for 2 hours
    channel: str = Field(default="Email")
    isTriggered: bool = Field(default=False)

    event: "CalendarEvent" = Relationship(back_populates="reminders")

class CalendarEvent(SQLModel, table=True):
    __tablename__ = "CalendarEvent"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    title: str
    description: Optional[str] = None
    eventType: str = Field(index=True)  # e.g., "court" | "discovery" | "consult" | "meeting" | "other"
    date: str  # YYYY-MM-DD
    time: Optional[str] = None  # e.g., "10:00 AM"
    location: Optional[str] = None

    caseId: Optional[str] = Field(default=None, foreign_key="Case.id", ondelete="SET NULL")
    associateId: Optional[str] = Field(default=None, foreign_key="Associate.id", ondelete="SET NULL")
    clientId: Optional[str] = Field(default=None, foreign_key="Client.id", ondelete="SET NULL")

    googleEventId: Optional[str] = Field(default=None, index=True)
    additionalAssociates: Optional[str] = Field(default=None)
    additionalClients: Optional[str] = Field(default=None)
    additionalEmails: Optional[str] = Field(default=None)

    # Real Google Calendar Sync Fields
    startTime: Optional[datetime] = Field(default=None)
    endTime: Optional[datetime] = Field(default=None)
    attendees: Optional[str] = Field(default=None)
    matterId: Optional[str] = Field(default=None)
    syncStatus: Optional[str] = Field(default=None)

    createdAt: datetime = Field(default_factory=datetime.utcnow)
    updatedAt: datetime = Field(default_factory=datetime.utcnow)

    case: Optional[Case] = Relationship(back_populates="calendarEvents")
    associate: Optional[Associate] = Relationship(back_populates="calendarEvents")
    client: Optional[Client] = Relationship(back_populates="calendarEvents")
    reminders: List[EventReminder] = Relationship(back_populates="event", cascade_delete=True)

class EmailSettings(SQLModel, table=True):
    __tablename__ = "EmailSettings"
    id: str = Field(default="default", primary_key=True)
    signature: str = Field(default="")
    defaultFooter: str = Field(default="")
    autoReplyEnabled: bool = Field(default=False)
    autoReplySubject: str = Field(default="Out of Office: Automatic Reply")
    autoReplyBody: str = Field(default="Thank you for your message. We have received your email and will get back to you shortly.")

    gmailConnected: bool = Field(default=False)
    gmailEmail: str = Field(default="")
    gmailMethod: str = Field(default="OAuth")
    gmailAppPassword: str = Field(default="")
    gmailAccessToken: str = Field(default="")
    gmailRefreshToken: str = Field(default="")

    spamFilterEnabled: bool = Field(default=False)
    spamFilterKeywords: str = Field(default="")

class EmailLog(SQLModel, table=True):
    __tablename__ = "EmailLog"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    to: str
    subject: str
    body: str
    attachmentPath: Optional[str] = None
    status: str = Field(default="Delivered")
    errorMessage: Optional[str] = None
    sentAt: datetime = Field(default_factory=datetime.utcnow)


