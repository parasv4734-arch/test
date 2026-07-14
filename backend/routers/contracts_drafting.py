import uuid
import json
import os
import logging
from datetime import datetime
from typing import Dict, Any, Optional, List
from fastapi import APIRouter, Depends, HTTPException, status, Request, BackgroundTasks, Query, Form, File, UploadFile
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from pydantic import BaseModel, EmailStr

from core.rbac import get_db, get_current_user, RoleChecker, assert_contract_access
from core.config import FRONTEND_BASE_URL
from models.contracts import (
    ContractTemplate, TemplateVariable, ClauseLibrary, ClauseFallback,
    Contract, ContractVersion, ContractComment, AIReviewResult, SignatureRequest,
    ContractAuditLog, ContractCategory, VariableFieldType, ClauseCategory,
    DraftingRiskLevel, FallbackPosition, ContractType, DraftingContractStatus,
    VersionChangeType, CommentType, SignatureRequestStatus, DraftingAuditEventType,
)
from models.clm import async_session
from services.contract_ai import (
    draft_from_scratch, review_contract, suggest_clause_replacement,
    redline_against_standard, generate_summary_sheet, stream_clause_suggestion,
    integrate_clauses_via_ai, MODEL, groq_client
)
from services.contract_documents import (
    generate_contract_pdf, generate_contract_docx, generate_redline_pdf
)
from services.contract_signature import (
    send_for_signature, send_reminder, process_signature
)

logger = logging.getLogger("lexdocx.routers.contracts_drafting")
router = APIRouter(prefix="/drafting", tags=["Contract Drafting Studio"])

# ─── PYDANTIC REQUEST SCHEMAS ───

class TemplateCreateSchema(BaseModel):
    name: str
    description: Optional[str] = None
    category: ContractCategory
    jurisdiction: str = "India"
    governing_law: str = "Indian Contract Act 1872"
    language: str = "English"
    body_markdown: str
    version: str = "1.0"
    is_firm_standard: bool = False
    variables: List[Dict[str, Any]] = []

class VariableSchema(BaseModel):
    token_name: str
    display_label: str
    field_type: VariableFieldType
    is_required: bool = True
    placeholder_text: Optional[str] = None
    help_text: Optional[str] = None
    default_value: Optional[str] = None
    dropdown_options: Optional[List[str]] = None
    validation_regex: Optional[str] = None
    display_order: int = 0

class ClauseCreateSchema(BaseModel):
    title: str
    category: ClauseCategory
    standard_text: str
    is_firm_standard: bool = True
    jurisdiction: str = "India"
    risk_level: DraftingRiskLevel = DraftingRiskLevel.Low
    tags: Optional[List[str]] = []
    fallbacks: List[Dict[str, Any]] = []

class ContractCreateSchema(BaseModel):
    template_id: Optional[uuid.UUID] = None
    matter_id: Optional[str] = None
    title: str
    category: ContractCategory
    contract_type: ContractType
    governing_law: str = "Indian Contract Act 1872"
    jurisdiction: str = "India"
    effective_date: Optional[str] = None
    expiry_date: Optional[str] = None
    auto_renewal: bool = False
    auto_renewal_days: Optional[int] = None
    notice_period_days: Optional[int] = None
    contract_value: Optional[float] = None
    currency: str = "INR"
    parties: List[Dict[str, Any]] = []
    body_markdown: Optional[str] = None
    clause_ids: Optional[List[uuid.UUID]] = []

class ContractUpdateSchema(BaseModel):
    title: Optional[str] = None
    body_markdown: Optional[str] = None
    parties: Optional[List[Dict[str, Any]]] = None
    effective_date: Optional[str] = None
    expiry_date: Optional[str] = None
    governing_law: Optional[str] = None
    jurisdiction: Optional[str] = None
    auto_renewal: Optional[bool] = None
    auto_renewal_days: Optional[int] = None
    notice_period_days: Optional[int] = None
    contract_value: Optional[float] = None
    currency: Optional[str] = None
    status: Optional[DraftingContractStatus] = None
    change_summary: Optional[str] = None

class CommentCreateSchema(BaseModel):
    selected_text: Optional[str] = None
    selected_text_position: Optional[Dict[str, Any]] = None
    comment_body: str
    comment_type: CommentType = CommentType.General
    parent_comment_id: Optional[uuid.UUID] = None

class SuggestionApplySchema(BaseModel):
    risk_item_index: int
    use_suggested_replacement: bool
    fallback_position: Optional[str] = None

class SendSignatureSchema(BaseModel):
    signers: List[Dict[str, Any]]
    cover_message: str
    deadline_days: int = 7

class PublicSignSubmitSchema(BaseModel):
    signature_type: str
    signature_image_b64: Optional[str] = None
    agreed: bool


# ─── TEMPLATES ENDPOINTS ───

@router.get("/templates/")
async def get_templates(
    category: Optional[ContractCategory] = None,
    is_firm_standard: Optional[bool] = None,
    is_active: Optional[bool] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(ContractTemplate).options(selectinload(ContractTemplate.variables))
    if category:
        query = query.where(ContractTemplate.category == category)
    if is_firm_standard is not None:
        query = query.where(ContractTemplate.is_firm_standard == is_firm_standard)
    if is_active is not None:
        query = query.where(ContractTemplate.is_active == is_active)
    
    res = await db.execute(query)
    templates = res.scalars().all()

    out = []
    for t in templates:
        out.append({
            "id": t.id,
            "name": t.name,
            "description": t.description,
            "category": t.category.value,
            "is_firm_standard": t.is_firm_standard,
            "is_active": t.is_active,
            "usage_count": t.usage_count,
            "variable_count": len(t.variables),
            "updated_at": t.updated_at.isoformat()
        })
    return out

@router.post("/templates/")
async def create_template(
    payload: TemplateCreateSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(RoleChecker(["ADMIN", "PARTNER"]))
):
    tpl = ContractTemplate(
        id=uuid.uuid4(),
        name=payload.name,
        description=payload.description,
        category=payload.category,
        jurisdiction=payload.jurisdiction,
        governing_law=payload.governing_law,
        language=payload.language,
        body_markdown=payload.body_markdown,
        version=payload.version,
        is_firm_standard=payload.is_firm_standard,
        created_by=user.id
    )
    db.add(tpl)

    for idx, v in enumerate(payload.variables):
        var = TemplateVariable(
            id=uuid.uuid4(),
            template_id=tpl.id,
            token_name=v.get("token_name", "").upper().replace(" ", "_"),
            display_label=v.get("display_label", ""),
            field_type=VariableFieldType(v.get("field_type", "ShortText")),
            is_required=v.get("is_required", True),
            placeholder_text=v.get("placeholder_text"),
            help_text=v.get("help_text"),
            default_value=v.get("default_value"),
            dropdown_options=v.get("dropdown_options"),
            validation_regex=v.get("validation_regex"),
            display_order=v.get("display_order", idx)
        )
        db.add(var)

    await db.commit()
    return {"id": tpl.id, "name": tpl.name}

@router.get("/templates/{id}")
async def get_template_details(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(ContractTemplate).options(selectinload(ContractTemplate.variables)).where(ContractTemplate.id == id)
    res = await db.execute(query)
    t = res.scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    return t

@router.get("/templates/{id}/variables")
async def get_template_variables(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(TemplateVariable).where(TemplateVariable.template_id == id).order_by(TemplateVariable.display_order.asc())
    res = await db.execute(query)
    return res.scalars().all()

@router.put("/templates/{id}")
@router.patch("/templates/{id}")
async def update_template(
    id: uuid.UUID,
    payload: TemplateCreateSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(RoleChecker(["ADMIN", "PARTNER"]))
):
    query = select(ContractTemplate).options(selectinload(ContractTemplate.variables)).where(ContractTemplate.id == id)
    res = await db.execute(query)
    tpl = res.scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")

    tpl.name = payload.name
    tpl.description = payload.description
    tpl.category = payload.category
    tpl.jurisdiction = payload.jurisdiction
    tpl.governing_law = payload.governing_law
    tpl.language = payload.language
    tpl.body_markdown = payload.body_markdown
    tpl.version = payload.version
    tpl.is_firm_standard = payload.is_firm_standard

    # Delete old variables and recreate
    var_query = select(TemplateVariable).where(TemplateVariable.template_id == id)
    var_res = await db.execute(var_query)
    old_vars = var_res.scalars().all()
    for ov in old_vars:
        await db.delete(ov)

    for idx, v in enumerate(payload.variables):
        var = TemplateVariable(
            id=uuid.uuid4(),
            template_id=tpl.id,
            token_name=v.get("token_name", "").upper().replace(" ", "_"),
            display_label=v.get("display_label", ""),
            field_type=VariableFieldType(v.get("field_type", "ShortText")),
            is_required=v.get("is_required", True),
            placeholder_text=v.get("placeholder_text"),
            help_text=v.get("help_text"),
            default_value=v.get("default_value"),
            dropdown_options=v.get("dropdown_options"),
            validation_regex=v.get("validation_regex"),
            display_order=v.get("display_order", idx)
        )
        db.add(var)

    await db.commit()
    return {"id": tpl.id, "name": tpl.name}

@router.post("/templates/{id}/clone")
async def clone_template(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(RoleChecker(["ADMIN", "PARTNER"]))
):
    query = select(ContractTemplate).options(selectinload(ContractTemplate.variables)).where(ContractTemplate.id == id)
    res = await db.execute(query)
    src = res.scalar_one_or_none()
    if not src:
        raise HTTPException(status_code=404, detail="Template not found")

    cloned = ContractTemplate(
        id=uuid.uuid4(),
        name=f"{src.name} (Copy)",
        description=src.description,
        category=src.category,
        jurisdiction=src.jurisdiction,
        governing_law=src.governing_law,
        language=src.language,
        body_markdown=src.body_markdown,
        version=src.version,
        is_firm_standard=False,
        created_by=user.id
    )
    db.add(cloned)

    for v in src.variables:
        var = TemplateVariable(
            id=uuid.uuid4(),
            template_id=cloned.id,
            token_name=v.token_name,
            display_label=v.display_label,
            field_type=v.field_type,
            is_required=v.is_required,
            placeholder_text=v.placeholder_text,
            help_text=v.help_text,
            default_value=v.default_value,
            dropdown_options=v.dropdown_options,
            validation_regex=v.validation_regex,
            display_order=v.display_order
        )
        db.add(var)

    await db.commit()
    return {"id": cloned.id, "name": cloned.name}


# ─── CLAUSE LIBRARY ENDPOINTS ───

@router.get("/clauses/")
async def get_clauses(
    category: Optional[ClauseCategory] = None,
    risk_level: Optional[DraftingRiskLevel] = None,
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(ClauseLibrary).options(selectinload(ClauseLibrary.fallbacks))
    if category:
        query = query.where(ClauseLibrary.category == category)
    if risk_level:
        query = query.where(ClauseLibrary.risk_level == risk_level)
    if search:
        query = query.where(
            ClauseLibrary.title.ilike(f"%{search}%") | 
            ClauseLibrary.standard_text.ilike(f"%{search}%")
        )
    
    res = await db.execute(query)
    clauses = res.scalars().all()

    out = []
    for c in clauses:
        out.append({
            "id": c.id,
            "title": c.title,
            "category": c.category.value,
            "standard_text": c.standard_text,
            "is_firm_standard": c.is_firm_standard,
            "jurisdiction": c.jurisdiction,
            "risk_level": c.risk_level.value,
            "tags": c.tags,
            "usage_count": c.usage_count,
            "fallback_count": len(c.fallbacks)
        })
    return out

@router.post("/clauses/")
async def create_clause(
    payload: ClauseCreateSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(RoleChecker(["ADMIN", "PARTNER"]))
):
    clause = ClauseLibrary(
        id=uuid.uuid4(),
        title=payload.title,
        category=payload.category,
        standard_text=payload.standard_text,
        is_firm_standard=payload.is_firm_standard,
        jurisdiction=payload.jurisdiction,
        risk_level=payload.risk_level,
        tags=payload.tags,
        created_by=user.id
    )
    db.add(clause)

    for idx, fb in enumerate(payload.fallbacks):
        fallback = ClauseFallback(
            id=uuid.uuid4(),
            clause_id=clause.id,
            fallback_text=fb.get("fallback_text", ""),
            position=FallbackPosition(fb.get("position", "Standard")),
            risk_level=DraftingRiskLevel(fb.get("risk_level", "Medium")),
            use_case=fb.get("use_case", ""),
            approved_by=user.id
        )
        db.add(fallback)

    await db.commit()
    return {"id": clause.id, "title": clause.title}

@router.get("/clauses/{id}/fallbacks")
async def get_clause_fallbacks(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(ClauseFallback).where(ClauseFallback.clause_id == id)
    res = await db.execute(query)
    return res.scalars().all()


# ─── CONTRACTS MANAGEMENT ENDPOINTS ───

async def generate_seq_contract_number(db: AsyncSession) -> str:
    """Helper to generate sequential CTR/{YYYY}/{sequential_4digit} contract number."""
    current_year = datetime.utcnow().year
    prefix = f"CTR/{current_year}/"
    
    # Select contracts starting with prefix
    q = select(Contract).where(Contract.contract_number.like(f"{prefix}%")).order_by(Contract.contract_number.desc())
    res = await db.execute(q)
    last_contract = res.scalars().first()

    next_num = 1
    if last_contract:
        try:
            parts = last_contract.contract_number.split("/")
            last_seq = int(parts[-1])
            next_num = last_seq + 1
        except Exception:
            pass

    return f"{prefix}{next_num:04d}"

@router.get("/contracts/")
async def list_drafting_contracts(
    status: Optional[DraftingContractStatus] = None,
    category: Optional[ContractCategory] = None,
    assigned_to: Optional[str] = None,
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(Contract)
    if status:
        query = query.where(Contract.status == status)
    if category:
        query = query.where(Contract.category == category)
    if assigned_to:
        query = query.where(Contract.assigned_to == assigned_to)
    if search:
        query = query.where(
            Contract.title.ilike(f"%{search}%") | 
            Contract.contract_number.ilike(f"%{search}%")
        )
    
    user_role = (user.role or "").upper()
    if user_role not in ("ADMIN", "PARTNER"):
        query = query.where((Contract.assigned_to == user.id) | (Contract.created_by == user.id))
        
    query = query.order_by(Contract.created_at.desc())
    res = await db.execute(query)
    return res.scalars().all()

@router.post("/contracts/")

async def create_contract(
    payload: ContractCreateSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    body_markdown = payload.body_markdown or "# New Contract Agreement\n\nDrafting in progress..."
    template_id = payload.template_id

    if template_id:
        # Load body markdown from template
        tpl_q = select(ContractTemplate).where(ContractTemplate.id == template_id)
        tpl_res = await db.execute(tpl_q)
        tpl = tpl_res.scalar_one_or_none()
        if tpl:
            body_markdown = tpl.body_markdown
            # Increment template usage
            tpl.usage_count += 1
            await db.commit()

    if payload.clause_ids:
        clauses_q = select(ClauseLibrary).where(ClauseLibrary.id.in_(payload.clause_ids))
        clauses_res = await db.execute(clauses_q)
        clauses_list = clauses_res.scalars().all()
        body_markdown = await integrate_clauses_via_ai(body_markdown, clauses_list, payload.category.value)

    ctr_num = await generate_seq_contract_number(db)

    # Convert string dates to date objects
    eff_date = datetime.strptime(payload.effective_date, "%Y-%m-%d").date() if payload.effective_date else None
    exp_date = datetime.strptime(payload.expiry_date, "%Y-%m-%d").date() if payload.expiry_date else None

    contract = Contract(
        id=uuid.uuid4(),
        contract_number=ctr_num,
        title=payload.title,
        matter_id=payload.matter_id,
        template_id=template_id,
        category=payload.category,
        contract_type=payload.contract_type,
        status=DraftingContractStatus.Draft,
        body_markdown=body_markdown,
        governing_law=payload.governing_law,
        jurisdiction=payload.jurisdiction,
        effective_date=eff_date,
        expiry_date=exp_date,
        auto_renewal=payload.auto_renewal,
        auto_renewal_days=payload.auto_renewal_days,
        notice_period_days=payload.notice_period_days,
        contract_value=payload.contract_value,
        currency=payload.currency,
        parties=payload.parties,
        created_by=user.id,
        assigned_to=user.id
    )
    db.add(contract)

    # Initial Version
    ver = ContractVersion(
        id=uuid.uuid4(),
        contract_id=contract.id,
        version_number=1,
        body_markdown=body_markdown,
        change_summary="Initial contract creation.",
        changed_by=user.id,
        change_type=VersionChangeType.Draft
    )
    db.add(ver)

    # Audit log
    audit = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=contract.id,
        event_type=DraftingAuditEventType.Created,
        performed_by=user.id,
        event_metadata={"created_via": "Manual" if not template_id else "Template"},
        created_at=datetime.utcnow()
    )
    db.add(audit)

    await db.commit()
    return {"contract_id": contract.id, "contract_number": contract.contract_number, "status": contract.status.value}

async def ai_draft_response_generator(
    contract_type: str, 
    parties: list, 
    key_terms: list, 
    creator_id: str, 
    clause_ids: Optional[List[uuid.UUID]] = None,
    drafting_preferences: Optional[Dict[str, Any]] = None
):
    """Generator to SSE stream draft and save in db on complete."""
    # 1. Fetch library clauses to integrate via LLM if selected
    clauses_instruction = ""
    if clause_ids:
        try:
            async with async_session() as session:
                clauses_q = select(ClauseLibrary).where(ClauseLibrary.id.in_(clause_ids))
                clauses_res = await session.execute(clauses_q)
                clauses_list = clauses_res.scalars().all()
                if clauses_list:
                    clauses_instruction = "\n\nCRITICAL CLAUSE INTEGRATION RULES:\n" \
                        "You MUST integrate the following library standard clauses into their most appropriate logical positions within the agreement " \
                        "(for example, placing a confidentiality clause in the Confidentiality section, or an Indemnification clause in the Indemnification section). " \
                        "Do NOT append them at the end of the contract. Adjust the section numbering so it is seamless:\n"
                    for idx, c in enumerate(clauses_list):
                        clauses_instruction += f"\nClause {idx+1}: {c.title}\nStandard Text:\n{c.standard_text}\n"
        except Exception as err:
            logger.error(f"Error loading clauses for drafting injection: {err}")

    # 2. Retrieve guidelines from FAISS vector store
    retrieved_guidelines = ""
    try:
        from services.knowledge_base import build_or_load_vector_store
        store = build_or_load_vector_store()
        if store:
            docs = store.similarity_search(f"drafting guidelines key clauses standard terms for {contract_type}", k=2)
            retrieved_guidelines = "\n\n".join([f"Guideline (Source: {d.metadata.get('source')}):\n{d.page_content}" for d in docs])
    except Exception as err:
        logger.warning(f"Failed to retrieve drafting guidelines for generator: {err}")

    # 3. Process drafting preferences
    prefs = drafting_preferences or {}
    posture = prefs.get("posture", "Neutral (Balanced)")
    tone = prefs.get("tone", "Plain English (Modern, Clear)")
    dispute_res = prefs.get("dispute_resolution", "Arbitration (Standard)")

    system_prompt = f"""You are a senior Indian corporate lawyer drafting a {contract_type}.
Draft a complete, legally sound agreement under Indian law.
Use numbered sections and standard clauses. Do not truncate.

DRAFTING PREFERENCES & STYLE:
- Alignment of Interest / Posture: {posture} (Ensure the clauses and risk allocations reflect this stance)
- Language Style and Tone: {tone} (Follow this style of drafting)
- Dispute Resolution: {dispute_res} (arbitrate under Arbitration and Conciliation Act 1996 if standard arbitration is chosen)
"""

    if retrieved_guidelines:
        system_prompt += f"\n\nADDITIONAL DRAFTING STANDARDS (from reference manuals):\n{retrieved_guidelines}"

    if clauses_instruction:
        system_prompt += clauses_instruction

    user_prompt = f"Parties: {json.dumps(parties)}\nKey Terms: {json.dumps(key_terms)}"
    
    full_body = ""
    try:
        response = await groq_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.3,
            stream=True,
            max_tokens=4000
        )
        async for chunk in response:
            token = chunk.choices[0].delta.content or ""
            if token:
                full_body += token
                yield f"data: {json.dumps({'token': token})}\n\n"
    except Exception as e:
        logger.error(f"Stream generation error: {e}")
        yield f"data: {json.dumps({'error': str(e)})}\n\n"
        return

    # Clean potential markdown wrap symbols
    import re
    full_body = re.sub(r"^```[a-zA-Z]*\s*", "", full_body, flags=re.MULTILINE)
    full_body = re.sub(r"\s*```$", "", full_body, flags=re.MULTILINE).strip()

    # Database save block
    async with async_session() as session:
        ctr_num = await generate_seq_contract_number(session)
        ctr_id = uuid.uuid4()
        
        contract = Contract(
            id=ctr_id,
            contract_number=ctr_num,
            title=f"AI Drafted {contract_type}",
            category=ContractCategory.Custom,
            contract_type=ContractType.Internal,
            status=DraftingContractStatus.Draft,
            body_markdown=full_body,
            parties=parties,
            created_by=creator_id,
            assigned_to=creator_id
        )
        session.add(contract)

        ver = ContractVersion(
            id=uuid.uuid4(),
            contract_id=ctr_id,
            version_number=1,
            body_markdown=full_body,
            change_summary="AI generated draft.",
            changed_by=creator_id,
            change_type=VersionChangeType.Draft
        )
        session.add(ver)

        audit = ContractAuditLog(
            id=uuid.uuid4(),
            contract_id=ctr_id,
            event_type=DraftingAuditEventType.Created,
            performed_by=creator_id,
            event_metadata={"created_via": "AI Generator"},
            created_at=datetime.utcnow()
        )
        session.add(audit)
        await session.commit()
        
        yield f"data: {json.dumps({'contract_id': str(ctr_id), 'contract_number': ctr_num})}\n\n"

@router.post("/contracts/ai-draft")
async def ai_draft_contract(
    payload: Dict[str, Any],
    user=Depends(get_current_user)
):
    contract_type = payload.get("contract_type", "NDA")
    parties = payload.get("parties", [])
    key_terms = payload.get("key_terms", {})
    clause_ids = payload.get("clause_ids", [])
    drafting_preferences = payload.get("drafting_preferences", {})
    
    uuid_clause_ids = []
    for cid in clause_ids:
        try:
            uuid_clause_ids.append(uuid.UUID(cid))
        except ValueError:
            pass

    return StreamingResponse(
        ai_draft_response_generator(contract_type, parties, key_terms, user.id, uuid_clause_ids, drafting_preferences),
        media_type="text/event-stream"
    )

@router.post("/contracts/upload-import")
async def upload_import_contract(
    title: str = Form(...),
    category: ContractCategory = Form(...),
    contract_type: ContractType = Form(...),
    governing_law: str = Form(...),
    jurisdiction: str = Form(...),
    clause_ids: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    """
    Accepts an uploaded PDF or DOCX file, saves it, extracts text,
    integrates selected clauses via AI positioning, and creates a Contract in Drafting status.
    """
    contract_id = uuid.uuid4()
    
    # Save file to disk
    router_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.dirname(router_dir)
    media_root = os.path.join(backend_dir, "media")
    contract_media_dir = os.path.join(media_root, "contracts", str(contract_id))
    os.makedirs(contract_media_dir, exist_ok=True)
    
    file_bytes = await file.read()
    
    # Simple extension check
    orig_filename = file.filename or "uploaded_contract"
    file_ext = os.path.splitext(orig_filename)[1].lower()
    if file_ext not in ('.docx', '.pdf'):
        raise HTTPException(status_code=400, detail="Only .docx and .pdf files are supported for contract upload.")
        
    saved_filename = f"draft_{orig_filename}"
    file_path = os.path.join(contract_media_dir, saved_filename)
    
    try:
        with open(file_path, "wb") as f:
            f.write(file_bytes)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {str(e)}")

    # Extract text content using DocumentChunker
    try:
        from services.document_chunker import DocumentChunker
        extracted_text = DocumentChunker.convert_to_markdown(file_path)
        if not extracted_text or extracted_text.startswith("Failed to extract"):
            raise Exception("No readable text found in document.")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to extract text from file: {str(e)}")

    # Load and parse clause ids if any
    clauses_list = []
    if clause_ids:
        try:
            cid_list = json.loads(clause_ids)
            uuid_list = [uuid.UUID(cid) for cid in cid_list]
            if uuid_list:
                clauses_q = select(ClauseLibrary).where(ClauseLibrary.id.in_(uuid_list))
                clauses_res = await db.execute(clauses_q)
                clauses_list = clauses_res.scalars().all()
        except Exception as e:
            logger.error(f"Error parsing clause_ids in upload: {e}")

    # Integrate selected clauses using AI!
    body_markdown = await integrate_clauses_via_ai(extracted_text, clauses_list, category.value)

    ctr_num = await generate_seq_contract_number(db)
    
    # Save Contract in the database
    contract = Contract(
        id=contract_id,
        contract_number=ctr_num,
        title=title,
        category=category,
        contract_type=contract_type,
        status=DraftingContractStatus.Draft,
        body_markdown=body_markdown,
        governing_law=governing_law,
        jurisdiction=jurisdiction,
        created_by=user.id,
        assigned_to=user.id
    )
    db.add(contract)

    ver = ContractVersion(
        id=uuid.uuid4(),
        contract_id=contract_id,
        version_number=1,
        body_markdown=body_markdown,
        change_summary="Uploaded contract imported with clause integrations.",
        changed_by=user.id,
        change_type=VersionChangeType.Draft
    )
    db.add(ver)

    audit = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=contract_id,
        event_type=DraftingAuditEventType.Created,
        performed_by=user.id,
        event_metadata={"created_via": "Upload Import"},
        created_at=datetime.utcnow()
    )
    db.add(audit)
    
    await db.commit()
    
    return {"contract_id": str(contract_id), "contract_number": ctr_num}

@router.get("/contracts/{id}")
async def get_contract(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    c = res.scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Contract not found")
    
    # Assert permissions: Admin, Partner or assigned user
    user_role = (user.role or "").upper()
    if user_role not in ("ADMIN", "PARTNER") and c.assigned_to != user.id and c.created_by != user.id:
        raise HTTPException(status_code=403, detail="Access denied: You are not assigned to this contract.")
        
    return c

@router.patch("/contracts/{id}")
async def update_contract(
    id: uuid.UUID,
    payload: ContractUpdateSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    if contract.is_locked:
        raise HTTPException(status_code=403, detail="Contract is locked and cannot be updated.")

    # Save Version Snapshot if body_markdown changed
    body_changed = payload.body_markdown is not None and payload.body_markdown != contract.body_markdown
    if body_changed:
        contract.version_number += 1
        ver = ContractVersion(
            id=uuid.uuid4(),
            contract_id=contract.id,
            version_number=contract.version_number,
            body_markdown=payload.body_markdown,
            change_summary=payload.change_summary or "Manual contract edit.",
            changed_by=user.id,
            change_type=VersionChangeType.Edit
        )
        db.add(ver)
        
        # Log audit
        audit = ContractAuditLog(
            id=uuid.uuid4(),
            contract_id=contract.id,
            event_type=DraftingAuditEventType.Edited,
            performed_by=user.id,
            event_metadata={"new_version": contract.version_number},
            created_at=datetime.utcnow()
        )
        db.add(audit)

    # Perform updates
    update_data = payload.dict(exclude_unset=True)
    if 'change_summary' in update_data:
        del update_data['change_summary']

    for k, v in update_data.items():
        if k in ['effective_date', 'expiry_date'] and v:
            setattr(contract, k, datetime.strptime(v, "%Y-%m-%d").date())
        else:
            setattr(contract, k, v)

    await db.commit()
    return contract

@router.get("/contracts/{id}/versions")
async def get_contract_versions(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(ContractVersion).where(ContractVersion.contract_id == id).order_by(ContractVersion.version_number.desc())
    res = await db.execute(query)
    return res.scalars().all()

@router.get("/contracts/{id}/versions/{version_num}/diff")
async def get_version_diff(
    id: uuid.UUID,
    version_num: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    # Fetch target version
    q1 = select(ContractVersion).where(ContractVersion.contract_id == id, ContractVersion.version_number == version_num)
    res1 = await db.execute(q1)
    ver = res1.scalar_one_or_none()
    if not ver:
        raise HTTPException(status_code=404, detail="Version not found")

    # Fetch previous version
    q2 = select(ContractVersion).where(ContractVersion.contract_id == id, ContractVersion.version_number == version_num - 1)
    res2 = await db.execute(q2)
    prev = res2.scalar_one_or_none()

    text_a = prev.body_markdown if prev else ""
    text_b = ver.body_markdown

    # Word level diff using difflib
    import difflib
    words_a = text_a.split()
    words_b = text_b.split()
    matcher = difflib.SequenceMatcher(None, words_a, words_b)
    
    diff_output = []
    for op, i1, i2, j1, j2 in matcher.get_opcodes():
        diff_output.append({
            "operation": op,
            "old_words": words_a[i1:i2],
            "new_words": words_b[j1:j2]
        })
    return {"word_diff_json": diff_output}

# Background task for AI Review
async def run_ai_review_task(contract_id: uuid.UUID):
    async with async_session() as session:
        try:
            await review_contract(contract_id, session)
        except Exception as e:
            logger.error(f"Background review task failed for {contract_id}: {e}")

@router.post("/contracts/{id}/ai-review")
async def request_ai_review(
    id: uuid.UUID,
    background_tasks: BackgroundTasks,
    user=Depends(get_current_user)
):
    background_tasks.add_task(run_ai_review_task, id)
    return {"review_id": str(uuid.uuid4()), "status": "Processing"}

@router.get("/contracts/{id}/ai-review")
async def get_latest_ai_review(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(AIReviewResult).where(AIReviewResult.contract_id == id).order_by(AIReviewResult.reviewed_at.desc())
    res = await db.execute(query)
    review = res.scalars().first()
    if not review:
        return {"status": "none"}
    return review

@router.post("/contracts/{id}/ai-review/apply-suggestion")
async def apply_ai_review_suggestion(
    id: uuid.UUID,
    payload: SuggestionApplySchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract or contract.is_locked:
        raise HTTPException(status_code=400, detail="Contract not found or is locked")

    # Fetch suggestion options
    suggestion = await suggest_clause_replacement(id, payload.risk_item_index, db)
    replacement_text = suggestion.get("suggested_text", "")

    if payload.fallback_position:
        for opt in suggestion.get("fallback_options", []):
            if opt["position"].lower() == payload.fallback_position.lower():
                replacement_text = opt["text"]
                break

    # Replace original text in body markdown
    original_text = suggestion.get("original_text", "")
    if original_text and original_text in contract.body_markdown:
        contract.body_markdown = contract.body_markdown.replace(original_text, replacement_text)
        contract.version_number += 1
        
        # Save new version
        ver = ContractVersion(
            id=uuid.uuid4(),
            contract_id=contract.id,
            version_number=contract.version_number,
            body_markdown=contract.body_markdown,
            change_summary=f"Applied AI Suggestion for risk item {payload.risk_item_index}.",
            changed_by=user.id,
            change_type=VersionChangeType.AIRedline
        )
        db.add(ver)
        await db.commit()

    return {"body_markdown": contract.body_markdown}

@router.post("/contracts/{id}/redline-vs-standard")
async def redline_contract_vs_standard(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    return await redline_against_standard(id, db)

@router.post("/contracts/{id}/summary-sheet")
async def generate_contract_summary(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    return await generate_summary_sheet(id, db)

@router.get("/contracts/{id}/summary-sheet/download")
async def download_summary_pdf(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    # Generates a summary PDF (reusing PDF writer layout structure)
    summary = await generate_summary_sheet(id, db)
    
    media_dir = os.path.join("media", "contracts", str(id))
    pdf_path = os.path.join(media_dir, "summary_sheet.pdf")
    doc = SimpleDocTemplate(pdf_path, pagesize=A4, rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54)
    story = []
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle('SumTitle', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=16, textColor=colors.HexColor('#031635'), spaceAfter=15, alignment=1)
    body_style = ParagraphStyle('SumBody', parent=styles['Normal'], fontName='Helvetica', fontSize=10, leading=14, spaceAfter=8)

    story.append(Paragraph(f"LEXDOCX COMMERCIAL SUMMARY SHEET", title_style))
    story.append(Spacer(1, 10))

    for k, v in summary.items():
        key_label = k.replace("_", " ").upper()
        if isinstance(v, list):
            story.append(Paragraph(f"<b>{key_label}:</b>", body_style))
            for item in v:
                story.append(Paragraph(f"&bull; {item}", ParagraphStyle('List', parent=body_style, leftIndent=20)))
        elif isinstance(v, dict):
            story.append(Paragraph(f"<b>{key_label}:</b> {json.dumps(v)}", body_style))
        else:
            story.append(Paragraph(f"<b>{key_label}:</b> {v}", body_style))
    
    doc.build(story)
    return FileResponse(pdf_path, media_type="application/pdf", filename="Contract_Summary.pdf")


# ─── COMMENTS ENDPOINTS ───

@router.post("/contracts/{id}/comments")
async def add_contract_comment(
    id: uuid.UUID,
    payload: CommentCreateSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    comment = ContractComment(
        id=uuid.uuid4(),
        contract_id=id,
        author_id=user.id,
        selected_text=payload.selected_text,
        selected_text_position=payload.selected_text_position,
        comment_body=payload.comment_body,
        comment_type=payload.comment_type,
        parent_comment_id=payload.parent_comment_id
    )
    db.add(comment)

    audit = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=id,
        event_type=DraftingAuditEventType.CommentAdded,
        performed_by=user.id,
        event_metadata={"comment_type": payload.comment_type.value},
        created_at=datetime.utcnow()
    )
    db.add(audit)
    
    await db.commit()
    return comment

@router.get("/contracts/{id}/comments")
async def get_contract_comments(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    # Retrieve top-level comments and resolution status
    query = select(ContractComment).where(
        ContractComment.contract_id == id,
        ContractComment.parent_comment_id == None
    ).order_by(ContractComment.created_at.asc())
    res = await db.execute(query)
    top_comments = res.scalars().all()
    return top_comments

@router.patch("/comments/{id}/resolve")
async def resolve_comment(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(ContractComment).where(ContractComment.id == id)
    res = await db.execute(query)
    comment = res.scalar_one_or_none()
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found")

    # Author or Admin/Partner can resolve
    user_role = (user.role or "").upper()
    if user_role not in ("ADMIN", "PARTNER") and comment.author_id != user.id:
        raise HTTPException(status_code=403, detail="Permissions denied to resolve comment")

    comment.is_resolved = True
    comment.resolved_by = user.id
    comment.resolved_at = datetime.utcnow()

    audit = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=comment.contract_id,
        event_type=DraftingAuditEventType.CommentResolved,
        performed_by=user.id,
        event_metadata={"resolved_comment_id": str(id)},
        created_at=datetime.utcnow()
    )
    db.add(audit)

    await db.commit()
    return comment


# ─── DOCUMENT DOWNLOAD ENDPOINTS ───

@router.get("/contracts/{id}/download/pdf")
async def download_pdf_endpoint(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    pdf_path = await generate_contract_pdf(id, db)
    return FileResponse(pdf_path, media_type="application/pdf", filename=f"contract_{id}.pdf")

@router.get("/contracts/{id}/download/docx")
async def download_docx_endpoint(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    docx_path = await generate_contract_docx(id, db)
    return FileResponse(docx_path, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document", filename=f"contract_{id}.docx")

@router.get("/contracts/{id}/download/redline")
async def download_redline_endpoint(
    id: uuid.UUID,
    version_a: int = Query(...),
    version_b: int = Query(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    pdf_path = await generate_redline_pdf(id, version_a, version_b, db)
    return FileResponse(pdf_path, media_type="application/pdf", filename=f"contract_{id}_redline.pdf")


# ─── SIGNATURE ENDPOINTS ───

@router.post("/contracts/{id}/send-for-signature")
async def send_contract_for_signature(
    id: uuid.UUID,
    payload: SendSignatureSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(RoleChecker(["ADMIN", "PARTNER"]))
):
    requests = await send_for_signature(
        contract_id=id,
        signers=payload.signers,
        cover_message=payload.cover_message,
        deadline_days=payload.deadline_days,
        user=user,
        db=db
    )
    return requests

@router.get("/contracts/{id}/signature-status")
async def get_signature_status(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    query = select(SignatureRequest).where(SignatureRequest.contract_id == id)
    res = await db.execute(query)
    return res.scalars().all()

@router.post("/signature-requests/{id}/remind")
async def remind_signer(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user)
):
    await send_reminder(id, db)
    return {"status": "Reminder dispatched"}


# ─── PUBLIC SIGNING PORTAL ENDPOINTS ───

@router.get("/public/sign/{token}")
async def get_public_signing_details(
    token: str,
    db: AsyncSession = Depends(get_db)
):
    """Retrieves signing info for valid public token without user auth."""
    from services.contract_signature import verify_signature_jwt
    try:
        payload = verify_signature_jwt(token)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    req_id = payload.get("signature_request_id")
    q = select(SignatureRequest).where(SignatureRequest.id == uuid.UUID(req_id))
    res = await db.execute(q)
    req = res.scalar_one_or_none()
    if not req or req.status != SignatureRequestStatus.Pending:
        raise HTTPException(status_code=400, detail="Signature request is invalid or completed")

    # Load contract
    c_q = select(Contract).where(Contract.id == req.contract_id)
    c_res = await db.execute(c_q)
    c = c_res.scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Contract not found")

    return {
        "signer_name": req.signer_name,
        "signer_role": req.signer_role,
        "signer_email": req.signer_email,
        "contract_title": c.title,
        "contract_number": c.contract_number,
        "contract_id": c.id,
        "body_markdown": c.body_markdown
    }

@router.post("/public/sign/{token}")
async def submit_public_signature(
    token: str,
    payload: PublicSignSubmitSchema,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """Completes public e-signing execution using token validation."""
    if not payload.agreed:
        raise HTTPException(status_code=400, detail="Consent to binding e-signature is required.")

    ip_address = request.client.host if request.client else "Unknown"
    
    # Process signature
    try:
        signature_data = {
            "signature_type": payload.signature_type,
            "signature_image_b64": payload.signature_image_b64
        }
        contract = await process_signature(
            sign_token=token,
            signature_data=signature_data,
            ip_address=ip_address,
            db=db
        )
        return {"status": "Signed successfully", "contract_number": contract.contract_number}
    except Exception as e:
        logger.error(f"E-signature processing failed: {e}")
        raise HTTPException(status_code=400, detail=str(e))


# ─── AUDIT LOG ENDPOINTS ───

@router.get("/contracts/{id}/audit-log")
async def get_contract_audit_log(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user=Depends(RoleChecker(["ADMIN", "PARTNER"]))
):
    query = select(ContractAuditLog).where(ContractAuditLog.contract_id == id).order_by(ContractAuditLog.created_at.desc())
    res = await db.execute(query)
    return res.scalars().all()
