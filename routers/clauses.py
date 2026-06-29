import uuid
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from pydantic import BaseModel

from core.rbac import get_db, get_current_user, RoleChecker
from models.clm import ClauseLibrary, FallbackClause, User, RiskLevel

router = APIRouter(prefix="/clauses", tags=["Clauses"])


# ─── PYDANTIC MODELS ───
class FallbackClauseCreateSchema(BaseModel):
    fallback_language: str
    risk_level: RiskLevel
    rank: int = 1
    rationale: Optional[str] = None


class ClauseCreateSchema(BaseModel):
    title: str
    category: str
    standard_language: str
    risk_level: RiskLevel
    fallbacks: List[FallbackClauseCreateSchema] = []


# ─── ROUTE HANDLERS ───

@router.get("/", response_model=List[Dict[str, Any]])
async def list_clauses(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lists all available clauses in the ClauseLibrary including their fallback options.
    Accessible to all authenticated users.
    """
    query = select(ClauseLibrary).options(selectinload(ClauseLibrary.fallbacks))
    result = await db.execute(query)
    clauses = result.scalars().all()
    
    return [
        {
            "id": c.id,
            "title": c.title,
            "category": c.category,
            "standard_language": c.standard_language,
            "risk_level": c.risk_level,
            "is_active": c.is_active,
            "fallbacks": [
                {
                    "id": f.id,
                    "fallback_language": f.fallback_language,
                    "risk_level": f.risk_level,
                    "rank": f.rank,
                    "rationale": f.rationale
                } for f in sorted(c.fallbacks, key=lambda x: x.rank)
            ]
        } for c in clauses
    ]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def add_clause(
    payload: ClauseCreateSchema,
    current_user: User = Depends(RoleChecker(["ADMIN"])),
    db: AsyncSession = Depends(get_db)
):
    """
    Adds a new standard clause to the Clause Library, along with fallback clauses.
    Enforces RBAC: Admin only.
    """
    clause_id = uuid.uuid4()
    
    new_clause = ClauseLibrary(
        id=clause_id,
        title=payload.title,
        category=payload.category,
        standard_language=payload.standard_language,
        risk_level=payload.risk_level,
        is_active=True,
        created_by=current_user.id
    )
    db.add(new_clause)
    
    # Save fallbacks
    for f in payload.fallbacks:
        new_fallback = FallbackClause(
            id=uuid.uuid4(),
            parent_clause_id=clause_id,
            fallback_language=f.fallback_language,
            risk_level=f.risk_level,
            rank=f.rank,
            rationale=f.rationale,
            approved_by=current_user.id
        )
        db.add(new_fallback)
        
    await db.commit()
    
    return {
        "id": clause_id,
        "title": payload.title,
        "category": payload.category,
        "fallbacks_count": len(payload.fallbacks)
    }
