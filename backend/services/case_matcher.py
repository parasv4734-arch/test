import re
import uuid
from datetime import date
from typing import Optional, Tuple
from difflib import SequenceMatcher

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from models.core import Matter, CalendarEvent
from models.cause_list import DailyCauseListSync


def normalize_case_number(case_num: str) -> str:
    if not case_num:
        return ""
    return re.sub(r'\s+', ' ', case_num.strip().upper())


class CaseMatcherService:
    @staticmethod
    async def match_listing_to_matter(listing: DailyCauseListSync, db: AsyncSession) -> Tuple[Optional[Matter], float]:
        # Fetch all matters
        stmt = select(Matter)
        res = await db.execute(stmt)
        matters = res.scalars().all()

        normalized_listing_case = normalize_case_number(listing.raw_case_number)

        # Strategy a) Exact match
        for matter in matters:
            matter_case = getattr(matter, "case_number", None) or getattr(matter, "caseNumber", None) or ""
            normalized_matter_case = normalize_case_number(matter_case)
            if normalized_listing_case and normalized_matter_case and normalized_listing_case == normalized_matter_case:
                listing.matched_matter_id = matter.id
                listing.match_confidence = 1.0
                return matter, 1.0

        # Strategy b) Partial match
        for matter in matters:
            matter_case = getattr(matter, "case_number", None) or getattr(matter, "caseNumber", None) or ""
            normalized_matter_case = normalize_case_number(matter_case)
            if normalized_listing_case and normalized_matter_case:
                if normalized_listing_case in normalized_matter_case or normalized_matter_case in normalized_listing_case:
                    listing.matched_matter_id = matter.id
                    listing.match_confidence = 0.85
                    return matter, 0.85

        # Strategy c) Party name fuzzy match
        best_match = None
        best_ratio = 0.0
        for matter in matters:
            matter_title = getattr(matter, "title", None) or getattr(matter, "name", None) or ""
            if listing.petitioner and matter_title:
                ratio = SequenceMatcher(None, listing.petitioner.lower().strip(), matter_title.lower().strip()).ratio()
                if ratio >= 0.75 and ratio > best_ratio:
                    best_ratio = ratio
                    best_match = matter

        if best_match:
            listing.matched_matter_id = best_match.id
            listing.match_confidence = 0.70
            return best_match, 0.70

        return None, 0.0

    @staticmethod
    async def update_matter_hearing_date(matter: Matter, new_date: date, db: AsyncSession, listing: Optional[DailyCauseListSync] = None) -> None:
        old_hearing_date = matter.next_hearing_date
        matter.next_hearing_date = new_date

        event_updated = False
        if old_hearing_date:
            # Fetch all CalendarEvents for this matter
            stmt = select(CalendarEvent).where(CalendarEvent.caseId == matter.id)
            res = await db.execute(stmt)
            events = res.scalars().all()
            for ev in events:
                ev_type = getattr(ev, "event_type", None) or getattr(ev, "eventType", None)
                if ev_type == "Hearing" and ev.event_date == old_hearing_date:
                    ev.event_date = new_date
                    event_updated = True
                    break

        if not event_updated:
            court_room = listing.court_room_number if listing else "N/A"
            judge = listing.presiding_judge if listing else "N/A"
            matter_title = getattr(matter, "title", None) or getattr(matter, "name", None) or ""

            # Create new calendar event
            event = CalendarEvent(
                id=str(uuid.uuid4()),
                title=f"Court Hearing — {matter_title}",
                description=f"Listed on board. Court: {court_room}, Judge: {judge}",
                event_type="Hearing",
                event_date=new_date,
                matter_id=matter.id
            )
            db.add(event)

        # Commit both changes atomically
        await db.commit()
