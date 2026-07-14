"""
court_search.py
Full-text and metadata search service for court cases, hearings, and orders.
"""

import logging
from datetime import date
from typing import List, Dict, Any, Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import text, or_, and_, func

from models.cause_list import CourtCase, Hearing, CourtOrder, SearchIndex, CaseIntelligence

logger = logging.getLogger("lexdocx.services.court_search")


class CourtSearchService:
    def __init__(self, db: AsyncSession):
        self.db = db

    # ─────────────────────────────────────────────────────────────────────
    # PostgreSQL full-text search via TSVECTOR
    # ─────────────────────────────────────────────────────────────────────
    async def full_text_search(
        self,
        query: str,
        court_codes: Optional[List[str]] = None,
        index_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """
        Searches the clm_search_index table using PostgreSQL tsquery.
        Falls back to ILIKE if TSVECTOR is unavailable (SQLite dev mode).
        """
        try:
            conditions = []
            if court_codes:
                conditions.append(SearchIndex.court_code.in_(court_codes))
            if index_type:
                conditions.append(SearchIndex.index_type == index_type)

            ts_query = func.plainto_tsquery("english", query)
            conditions.append(
                SearchIndex.search_vector.op("@@")(ts_query)
            )

            stmt = (
                select(SearchIndex)
                .where(and_(*conditions))
                .order_by(
                    func.ts_rank(SearchIndex.search_vector, ts_query).desc()
                )
                .limit(limit)
                .offset(offset)
            )
            res = await self.db.execute(stmt)
            rows = res.scalars().all()
            return [_search_index_to_dict(row) for row in rows]

        except Exception:
            # Fallback to ILIKE for SQLite / dev environments
            return await self._ilike_search(query, court_codes, index_type, limit, offset)

    async def _ilike_search(
        self,
        query: str,
        court_codes: Optional[List[str]],
        index_type: Optional[str],
        limit: int,
        offset: int,
    ) -> List[Dict[str, Any]]:
        conditions = [SearchIndex.full_text.ilike(f"%{query}%")]
        if court_codes:
            conditions.append(SearchIndex.court_code.in_(court_codes))
        if index_type:
            conditions.append(SearchIndex.index_type == index_type)

        stmt = (
            select(SearchIndex)
            .where(and_(*conditions))
            .limit(limit)
            .offset(offset)
        )
        res = await self.db.execute(stmt)
        rows = res.scalars().all()
        return [_search_index_to_dict(row) for row in rows]

    # ─────────────────────────────────────────────────────────────────────
    # Case search by number / title
    # ─────────────────────────────────────────────────────────────────────
    async def search_cases(
        self,
        q: str = "",
        court_code: Optional[str] = None,
        case_type: Optional[str] = None,
        status: Optional[str] = None,
        hearing_from: Optional[date] = None,
        hearing_to: Optional[date] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Dict[str, Any]:
        conditions = []
        if q:
            conditions.append(
                or_(
                    CourtCase.case_number.ilike(f"%{q}%"),
                    CourtCase.title.ilike(f"%{q}%"),
                    CourtCase.petitioner.ilike(f"%{q}%"),
                    CourtCase.respondent.ilike(f"%{q}%"),
                )
            )
        if court_code:
            conditions.append(CourtCase.court_code == court_code)
        if case_type:
            conditions.append(CourtCase.case_type == case_type)
        if status:
            conditions.append(CourtCase.current_status == status)
        if hearing_from:
            conditions.append(CourtCase.next_hearing_date >= hearing_from)
        if hearing_to:
            conditions.append(CourtCase.next_hearing_date <= hearing_to)

        # Count
        count_stmt = select(func.count()).select_from(CourtCase)
        if conditions:
            count_stmt = count_stmt.where(and_(*conditions))
        total_res = await self.db.execute(count_stmt)
        total = total_res.scalar_one()

        # Fetch
        stmt = select(CourtCase).where(and_(*conditions) if conditions else True).limit(limit).offset(offset)
        res = await self.db.execute(stmt)
        cases = res.scalars().all()

        return {
            "total": total,
            "items": [_case_to_dict(c) for c in cases],
            "limit": limit,
            "offset": offset,
        }

    # ─────────────────────────────────────────────────────────────────────
    # Cause list by court + date
    # ─────────────────────────────────────────────────────────────────────
    async def get_cause_list(
        self,
        court_code: str,
        hearing_date: date,
        court_number: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        from sqlalchemy import or_
        import uuid
        from models.cause_list import DailyCauseListSync, CourtCase
        from models.clm import Matter
        
        # Query DailyCauseListSync rows for this court and date
        conditions = [
            DailyCauseListSync.court_code == court_code,
            DailyCauseListSync.sync_date == hearing_date
        ]
        if court_number:
            conditions.append(DailyCauseListSync.court_room_number == court_number)
            
        stmt = select(DailyCauseListSync).where(*conditions).order_by(DailyCauseListSync.court_room_number, DailyCauseListSync.serial_number)
        res = await self.db.execute(stmt)
        listings = res.scalars().all()
        
        results = []
        for item in listings:
            # Check if there is an existing CourtCase in the database
            case_stmt = select(CourtCase).where(
                or_(
                    CourtCase.case_number.ilike(item.raw_case_number),
                    (CourtCase.linked_matter_id == item.matched_matter_id) if item.matched_matter_id else False
                )
            )
            case_res = await self.db.execute(case_stmt)
            court_case = case_res.scalars().first()
            
            if court_case:
                if item.matched_matter_id and not court_case.linked_matter_id:
                    court_case.linked_matter_id = item.matched_matter_id
                    await self.db.flush()
            else:
                linked_matter_id = None
                title = f"{item.petitioner or 'Unknown'} v. {item.respondent or 'Unknown'}"
                if item.matched_matter_id:
                    matter_stmt = select(Matter).where(Matter.id == item.matched_matter_id)
                    matter_res = await self.db.execute(matter_stmt)
                    matter = matter_res.scalar_one_or_none()
                    if matter:
                        linked_matter_id = str(matter.id)
                        title = getattr(matter, "title", None) or getattr(matter, "name", None) or title
                
                # Auto-create virtual CourtCase so advocate can view and track it
                court_case = CourtCase(
                    id=uuid.uuid4(),
                    court_code=court_code,
                    case_number=item.raw_case_number or "N/A",
                    case_type=item.case_category or "Criminal",
                    case_year=hearing_date.year,
                    title=title,
                    petitioner=item.petitioner or "Unknown",
                    respondent=item.respondent or "Unknown",
                    current_status="Pending",
                    current_bench=item.presiding_judge,
                    current_judge=item.presiding_judge,
                    next_hearing_date=hearing_date,
                    linked_matter_id=linked_matter_id
                )
                self.db.add(court_case)
                await self.db.flush()
                
            matter_dict = {
                "id": str(court_case.id),
                "court_code": court_code,
                "case_number": court_case.case_number,
                "case_type": court_case.case_type,
                "case_year": court_case.case_year,
                "title": court_case.title,
                "petitioner": court_case.petitioner,
                "respondent": court_case.respondent,
                "petitioner_advocate": item.petitioner_advocate or "",
                "current_status": court_case.current_status,
                "current_bench": court_case.current_bench,
                "current_judge": court_case.current_judge,
                "next_hearing_date": str(court_case.next_hearing_date) if court_case.next_hearing_date else None,
                "linked_matter_id": court_case.linked_matter_id,
            }
            
            results.append({
                "id": str(item.id),
                "hearing_date": str(item.sync_date),
                "court_number": item.court_room_number or "—",
                "item_number": item.item_number or str(item.serial_number or ""),
                "bench": item.presiding_judge,
                "judge": item.presiding_judge,
                "stage": item.case_category or "—",
                "purpose": "Hearing",
                "outcome": None,
                "next_date": None,
                "case": matter_dict
            })
            
        await self.db.commit()
        return results

    # ─────────────────────────────────────────────────────────────────────
    # Get hearings for a specific case
    # ─────────────────────────────────────────────────────────────────────
    async def get_case_hearings(
        self,
        case_id: str,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        stmt = (
            select(Hearing)
            .where(Hearing.case_id == UUID(case_id))
            .order_by(Hearing.hearing_date.desc())
            .limit(limit)
        )
        res = await self.db.execute(stmt)
        hearings = res.scalars().all()
        return [_hearing_simple(h) for h in hearings]

    # ─────────────────────────────────────────────────────────────────────
    # Get orders for a specific case
    # ─────────────────────────────────────────────────────────────────────
    async def get_case_orders(self, case_id: str) -> List[Dict[str, Any]]:
        stmt = (
            select(CourtOrder)
            .where(CourtOrder.case_id == UUID(case_id))
            .order_by(CourtOrder.order_date.desc())
        )
        res = await self.db.execute(stmt)
        orders = res.scalars().all()
        return [_order_to_dict(o) for o in orders]

    # ─────────────────────────────────────────────────────────────────────
    # Get AI intelligence for a case
    # ─────────────────────────────────────────────────────────────────────
    async def get_case_intelligence(self, case_id: str) -> Optional[Dict[str, Any]]:
        res = await self.db.execute(
            select(CaseIntelligence).where(CaseIntelligence.case_id == UUID(case_id))
        )
        intel = res.scalar_one_or_none()
        if not intel:
            return None
        return {
            "case_id": str(intel.case_id),
            "total_hearings": intel.total_hearings,
            "avg_days_between_hearings": intel.avg_days_between_hearings,
            "total_orders": intel.total_orders,
            "adjournment_count": intel.adjournment_count,
            "interim_order_count": intel.interim_order_count,
            "last_substantive_hearing": str(intel.last_substantive_hearing) if intel.last_substantive_hearing else None,
            "bench_history": intel.bench_history,
            "stage_progression": intel.stage_progression,
            "ai_case_summary": intel.ai_case_summary,
            "ai_current_position": intel.ai_current_position,
            "ai_key_directions": intel.ai_key_directions,
            "ai_risk_assessment": intel.ai_risk_assessment,
            "computed_at": intel.computed_at.isoformat() if intel.computed_at else None,
        }


# ─── Serialisers ─────────────────────────────────────────────────────────────

def _case_to_dict(c: CourtCase) -> Dict:
    return {
        "id": str(c.id),
        "court_code": c.court_code,
        "case_number": c.case_number,
        "case_type": c.case_type,
        "case_year": c.case_year,
        "title": c.title,
        "petitioner": c.petitioner,
        "respondent": c.respondent,
        "current_status": c.current_status,
        "current_bench": c.current_bench,
        "current_judge": c.current_judge,
        "next_hearing_date": str(c.next_hearing_date) if c.next_hearing_date else None,
        "last_heard_date": str(c.last_heard_date) if c.last_heard_date else None,
        "total_hearings": c.total_hearings,
    }


def _hearing_to_dict(h: Hearing, c: CourtCase) -> Dict:
    return {
        "id": str(h.id),
        "hearing_date": str(h.hearing_date),
        "court_number": h.court_number,
        "item_number": h.item_number,
        "bench": h.bench,
        "judge": h.judge,
        "stage": h.stage,
        "purpose": h.purpose,
        "outcome": h.outcome,
        "next_date": str(h.next_date) if h.next_date else None,
        "case": _case_to_dict(c),
    }


def _hearing_simple(h: Hearing) -> Dict:
    return {
        "id": str(h.id),
        "hearing_date": str(h.hearing_date),
        "court_number": h.court_number,
        "item_number": h.item_number,
        "bench": h.bench,
        "judge": h.judge,
        "stage": h.stage,
        "purpose": h.purpose,
        "outcome": h.outcome,
        "next_date": str(h.next_date) if h.next_date else None,
    }


def _order_to_dict(o: CourtOrder) -> Dict:
    return {
        "id": str(o.id),
        "order_date": str(o.order_date),
        "order_number": o.order_number,
        "court_number": o.court_number,
        "ai_summary": o.ai_summary,
        "ai_facts": o.ai_facts,
        "ai_issues": o.ai_issues,
        "ai_held": o.ai_held,
        "ai_directions": o.ai_directions,
        "ai_next_hearing": str(o.ai_next_hearing) if o.ai_next_hearing else None,
        "ai_deadlines": o.ai_deadlines,
        "processing_status": o.processing_status,
    }


def _search_index_to_dict(s: SearchIndex) -> Dict:
    return {
        "id": str(s.id),
        "index_type": s.index_type,
        "court_code": s.court_code,
        "case_id": str(s.case_id) if s.case_id else None,
        "hearing_id": str(s.hearing_id) if s.hearing_id else None,
        "order_id": str(s.order_id) if s.order_id else None,
        "metadata": s.metadata_json,
        "snippet": s.full_text[:300] if s.full_text else "",
    }
