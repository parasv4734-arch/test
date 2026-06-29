import uuid
from datetime import datetime, date as dt_date
from typing import Optional
from sqlalchemy import String, Date, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.ext.hybrid import hybrid_property

from models.clm import Base, User, Matter

# Add hybrid properties or wrappers for User and Matter
if not hasattr(User, "name"):
    @hybrid_property
    def user_name(self):
        return f"{self.firstName} {self.lastName}"
    
    @user_name.setter
    def user_name(self, value):
        parts = value.split(" ", 1)
        self.firstName = parts[0]
        self.lastName = parts[1] if len(parts) > 1 else ""

    User.name = user_name

if not hasattr(Matter, "case_number"):
    @hybrid_property
    def matter_case_number(self):
        return self.caseNumber

    @matter_case_number.setter
    def matter_case_number(self, value):
        self.caseNumber = value

    Matter.case_number = matter_case_number

if not hasattr(Matter, "title"):
    @hybrid_property
    def matter_title(self):
        return self.name

    @matter_title.setter
    def matter_title(self, value):
        self.name = value

    Matter.title = matter_title


from sqlalchemy import TypeDecorator, BigInteger, DateTime

class PrismaDateTime(TypeDecorator):
    impl = DateTime
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "sqlite":
            return dialect.type_descriptor(BigInteger)
        return dialect.type_descriptor(DateTime)

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if dialect.name == "sqlite":
            if isinstance(value, (int, float)):
                return int(value)
            if isinstance(value, (dt_date, datetime)):
                # Convert to millisecond timestamp
                if isinstance(value, dt_date) and not isinstance(value, datetime):
                    value = datetime.combine(value, datetime.min.time())
                return int(value.timestamp() * 1000)
            return value
        if isinstance(value, (int, float)):
            return datetime.fromtimestamp(value / 1000.0)
        return value

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if dialect.name == "sqlite":
            try:
                return datetime.fromtimestamp(value / 1000.0)
            except Exception:
                return value
        return value


class CoreCalendarEvent(Base):
    __tablename__ = "CalendarEvent"
    __table_args__ = {'extend_existing': True}

    id: Mapped[str] = mapped_column(String, primary_key=True)
    title: Mapped[str] = mapped_column(String)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    eventType: Mapped[str] = mapped_column(String, name="eventType")
    date: Mapped[str] = mapped_column(String)  # YYYY-MM-DD
    caseId: Mapped[Optional[str]] = mapped_column(ForeignKey("Case.id"), name="caseId", nullable=True)
    createdAt: Mapped[datetime] = mapped_column(PrismaDateTime, name="createdAt", default=datetime.utcnow)
    updatedAt: Mapped[datetime] = mapped_column(PrismaDateTime, name="updatedAt", default=datetime.utcnow, onupdate=datetime.utcnow)

    @hybrid_property
    def event_type(self):
        return self.eventType

    @event_type.setter
    def event_type(self, value):
        self.eventType = value

    @hybrid_property
    def event_date(self):
        if isinstance(self.date, str):
            try:
                return datetime.strptime(self.date, "%Y-%m-%d").date()
            except ValueError:
                return self.date
        return self.date

    @event_date.setter
    def event_date(self, value):
        if isinstance(value, (dt_date, datetime)):
            self.date = value.strftime("%Y-%m-%d")
        else:
            self.date = str(value)

    @hybrid_property
    def matter_id(self):
        return self.caseId

    @matter_id.setter
    def matter_id(self, value):
        self.caseId = value


CalendarEvent = CoreCalendarEvent

