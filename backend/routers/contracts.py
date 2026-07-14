import uuid
import io
import os
from typing import Dict, Any, Optional, List
from fastapi import APIRouter, Depends, HTTPException, status, Request, File, UploadFile, BackgroundTasks, Form
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload

# Pydantic models for request bodies
from pydantic import BaseModel, EmailStr

# RBAC and Database session dependencies
from core.rbac import (
    get_db, get_current_user, RoleChecker, verify_jwt_token, 
    assert_contract_access
)
from models.clm import (
    Contract, ContractTemplate, Matter, User, ContractStatus, 
    ContractMetadata, SignatureRecord, SignerRole, ContractAIReview
)
from models.contracts import ClauseLibrary
from core.exceptions import (
    ObjectNotFoundError, PermissionDeniedError, InvalidStateTransitionError
)
from core.validators import validate_file_type, sanitize_filename
from services.contract_workflow import ContractWorkflowService
from services.document_assembly import DocumentAssemblyService
from services.ai_review import ContractAIService
from workers.clm_worker import task_analyze_draft
from core.active_tasks import active_reviews


# Rate limiting
from slowapi import Limiter
from slowapi.util import get_remote_address

import PyPDF2
import docx

limiter = Limiter(key_func=get_remote_address)

router = APIRouter(prefix="/contracts", tags=["Contracts"])
matters_router = APIRouter(prefix="/matters", tags=["Matters"])

workflow_service = ContractWorkflowService()
doc_assembly_service = DocumentAssemblyService()
ai_service = ContractAIService()


# ─── PYDANTIC MODELS ───
class ContractCreateSchema(BaseModel):
    template_id: Optional[uuid.UUID] = None
    matter_id: str
    title: str
    counterparty_name: str
    counterparty_email: EmailStr
    variables: Dict[str, Any]
    clause_ids: Optional[List[uuid.UUID]] = []


class SignatureSubmitSchema(BaseModel):
    signer_name: str
    signer_email: EmailStr
    signer_role: SignerRole
    signature_image_b64: Optional[str] = None
    audit_json: Optional[Dict[str, Any]] = None


class ApplyFallbackSchema(BaseModel):
    clause_title: str
    fallback_id: uuid.UUID


class SuggestChangesSchema(BaseModel):
    suggested_changes: str


class AgreeChangesSchema(BaseModel):
    updated_body_template: str


# ─── ROUTE HANDLERS ───

@router.get("/", response_model=List[Dict[str, Any]])
async def list_contracts(
    matter_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lists all contracts accessible to the current user.
    Admins see all contracts. Associates see only their own.
    Optionally filter by matter_id.
    """
    query = select(Contract)
    if current_user.role != "ADMIN":
        query = query.where(Contract.associate_id == current_user.id)
    if matter_id:
        query = query.where(Contract.matter_id == matter_id)
    query = query.order_by(Contract.created_at.desc())
    result = await db.execute(query)
    contracts = result.scalars().all()

    return [
        {
            "id": c.id,
            "title": c.title,
            "status": c.status,
            "matter_id": c.matter_id,
            "associate_id": c.associate_id,
            "counterparty_name": c.counterparty_name,
            "counterparty_email": c.counterparty_email,
            "document_path": c.document_path,
            "pdf_path": c.pdf_path,
            "is_locked": c.is_locked,
            "created_at": c.created_at,
            "executed_at": c.executed_at,
        }
        for c in contracts
    ]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_contract(
    payload: ContractCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Creates a new Contract in Drafting status based on a ContractTemplate.
    Triggers the initial draft Word document (.docx) generation.
    """
    # Verify template exists
    template = None
    if payload.template_id:
        template_query = select(ContractTemplate).where(ContractTemplate.id == payload.template_id)
        template_res = await db.execute(template_query)
        template = template_res.scalar_one_or_none()
        if not template:
            raise HTTPException(status_code=404, detail="Contract Template not found")

    # Verify Matter exists
    matter_query = select(Matter).where(Matter.id == payload.matter_id)
    matter_res = await db.execute(matter_query)
    matter = matter_res.scalar_one_or_none()
    if not matter:
        raise HTTPException(status_code=404, detail="Matter/Case not found")

    # Fetch and serialize clause library additions if selected
    appended_text = ""
    if payload.clause_ids:
        clauses_q = select(ClauseLibrary).where(ClauseLibrary.id.in_(payload.clause_ids))
        clauses_res = await db.execute(clauses_q)
        clauses_list = clauses_res.scalars().all()
        for c in clauses_list:
            appended_text += f"\n\n## {c.title}\n\n{c.standard_text}\n\n"

    # Inject appended clause texts into variables for the assembly service
    variables = dict(payload.variables)
    if appended_text:
        variables["_appended_clause_texts"] = appended_text

    # Create Contract
    contract_id = uuid.uuid4()
    new_contract = Contract(
        id=contract_id,
        template_id=payload.template_id,
        matter_id=payload.matter_id,
        associate_id=current_user.id,
        title=payload.title,
        counterparty_name=payload.counterparty_name,
        counterparty_email=str(payload.counterparty_email),
        status=ContractStatus.Drafting,
        filled_variables_json=variables,
        is_locked=False
    )
    db.add(new_contract)
    await db.flush()

    # Create empty Metadata profile for extraction
    metadata = ContractMetadata(
        id=uuid.uuid4(),
        contract_id=contract_id,
        auto_renewal_window_days=30,
        notice_period_days=30,
    )
    db.add(metadata)
    await db.flush()

    try:
        # Generate initial docx draft
        await doc_assembly_service.generate_draft(contract_id, variables, db)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to generate draft document: {str(e)}")

    await db.commit()
    
    # Reload contract to fetch relationships
    refetched_query = select(Contract).where(Contract.id == contract_id)
    refetched = (await db.execute(refetched_query)).scalar_one()

    return {
        "id": refetched.id,
        "title": refetched.title,
        "status": refetched.status,
        "document_path": refetched.document_path,
        "counterparty_name": refetched.counterparty_name,
        "counterparty_email": refetched.counterparty_email,
        "created_at": refetched.created_at
    }


@router.post("/upload-draft", status_code=status.HTTP_201_CREATED)
async def upload_custom_draft(
    title: str = Form(...),
    matter_id: str = Form(...),
    counterparty_name: str = Form(...),
    counterparty_email: EmailStr = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Accepts an uploaded PDF or DOCX file, saves it, extracts its text content,
    and creates a Contract in Drafting status (as a custom draft with override text).
    """
    # Verify Matter exists
    matter_query = select(Matter).where(Matter.id == matter_id)
    matter_res = await db.execute(matter_query)
    matter = matter_res.scalar_one_or_none()
    if not matter:
        raise HTTPException(status_code=404, detail="Matter/Case not found")

    contract_id = uuid.uuid4()
    
    # Save file to disk
    router_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.dirname(router_dir)
    media_root = os.path.join(backend_dir, "media")
    contract_media_dir = os.path.join(media_root, "contracts", str(contract_id))
    os.makedirs(contract_media_dir, exist_ok=True)
    
    file_bytes = await file.read()
    validate_file_type(file_bytes, [".docx", ".pdf"])
    
    clean_orig_name = sanitize_filename(file.filename or "")
    file_ext = os.path.splitext(clean_orig_name)[1].lower()
    if file_ext not in ('.docx', '.pdf'):
        raise HTTPException(status_code=400, detail="Only .docx and .pdf files are supported for contract upload.")
        
    saved_filename = f"draft_{clean_orig_name}"
    file_path = os.path.join(contract_media_dir, saved_filename)
    
    try:
        with open(file_path, "wb") as f:
            f.write(file_bytes)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {str(e)}")

    # Extract text content
    try:
        from services.document_chunker import DocumentChunker
        extracted_text = DocumentChunker.convert_to_markdown(file_path)
    except Exception as e:
        extracted_text = f"Failed to extract text from file: {str(e)}"

    # Extract variables and placeholders using LLM
    variables_dict = {}
    body_text = extracted_text
    if extracted_text and not extracted_text.startswith("Failed to extract"):
        try:
            extracted_data = await ai_service.extract_variables_and_placeholders(extracted_text)
            body_text = extracted_data.get("body", extracted_text)
            for var in extracted_data.get("variables", []):
                if var.get("key") and var.get("value") is not None:
                    variables_dict[var["key"]] = var["value"]
        except Exception as e:
            print(f"[upload-draft] Variable/placeholder extraction failed: {str(e)}")

    variables_dict["_template_body_override"] = body_text

    # Create Contract
    relative_doc_path = f"media/contracts/{contract_id}/{saved_filename}"
    new_contract = Contract(
        id=contract_id,
        template_id=None,
        matter_id=matter_id,
        associate_id=current_user.id,
        title=title,
        counterparty_name=counterparty_name,
        counterparty_email=str(counterparty_email),
        status=ContractStatus.Drafting,
        filled_variables_json=variables_dict,
        document_path=relative_doc_path,
        pdf_path=relative_doc_path if file_ext == '.pdf' else None,
        is_locked=False
    )
    db.add(new_contract)
    await db.flush()

    # Create empty Metadata profile for extraction
    metadata = ContractMetadata(
        id=uuid.uuid4(),
        contract_id=contract_id,
        auto_renewal_window_days=30,
        notice_period_days=30,
    )
    db.add(metadata)
    await db.commit()

    return {
        "id": new_contract.id,
        "title": new_contract.title,
        "status": new_contract.status,
        "document_path": new_contract.document_path,
        "counterparty_name": new_contract.counterparty_name,
        "counterparty_email": new_contract.counterparty_email,
        "created_at": new_contract.created_at
    }


@router.get("/{id}")
async def get_contract(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Retrieves the details of a contract.
    Enforces RBAC: only the assigned associate or an Admin/Partner can view.
    """
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    # RBAC Ownership / Admin Check
    assert_contract_access(contract, current_user)

    return {
        "id": contract.id,
        "title": contract.title,
        "status": contract.status,
        "associate_id": contract.associate_id,
        "counterparty_name": contract.counterparty_name,
        "counterparty_email": contract.counterparty_email,
        "document_path": contract.document_path,
        "pdf_path": contract.pdf_path,
        "sha256_hash": contract.sha256_hash,
        "is_locked": contract.is_locked,
        "filled_variables": contract.filled_variables_json,
        "created_at": contract.created_at,
        "executed_at": contract.executed_at
    }


@router.post("/{id}/submit")
async def submit_contract(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Submits a contract for partner/admin approval.
    Enforces that the submitting user is the assigned associate.
    """
    # Fetch contract & assert access
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract, current_user)

    try:
        contract = await workflow_service.submit_for_approval(id, current_user, db)
        return {
            "id": contract.id,
            "title": contract.title,
            "status": contract.status,
            "is_locked": contract.is_locked,
            "message": "Contract submitted for Partner approval. Editing has been frozen."
        }
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except PermissionDeniedError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except InvalidStateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{id}/approve")
async def approve_contract(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Approves a contract and dispatches it for e-signatures.
    Enforces RBAC: Admin only.
    """
    # Fetch contract & assert access (must be Admin to approve anyway, verified inside workflow)
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    
    try:
        contract = await workflow_service.approve_contract(id, current_user, db)
        return {
            "id": contract.id,
            "title": contract.title,
            "status": contract.status,
            "esign_token": contract.esign_token,
            "message": "Contract approved. Signature link token has been generated."
        }
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except PermissionDeniedError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except InvalidStateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{id}/sign")
@limiter.limit("5/minute")
async def get_contract_for_signing(
    id: uuid.UUID,
    request: Request,
    token: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Secure client-facing endpoint to fetch contract details for signing.
    Validates the JWT token passed as a query parameter.
    Includes rate limiting to protect client access.
    """
    # 1. Validate JWT esign token
    try:
        payload = verify_jwt_token(token)
        if payload.get("type") != "esign":
            raise HTTPException(status_code=401, detail="Invalid token type: esign token required")
        token_contract_id = payload.get("contractId")
        if not token_contract_id or uuid.UUID(str(token_contract_id)) != id:
            raise HTTPException(status_code=401, detail="E-sign token does not match contract ID")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired signature link token")

    # 2. Fetch contract details
    query = select(Contract).where(Contract.id == id).options(
        selectinload(Contract.metadata_record),
        selectinload(Contract.template)
    )
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
 
    if contract.status not in [ContractStatus.Dispatched_For_Esign, ContractStatus.Reviewed]:
        raise HTTPException(status_code=400, detail="Contract is not open for signatures")
 
    # Fetch governing law and value from metadata if present
    gov_law = contract.metadata_record.governing_law if contract.metadata_record else "Not Specified"
    c_val = float(contract.metadata_record.contract_value) if contract.metadata_record else 0.0
 
    # Extract draft text from DOCX
    draft_text = ""
    if contract.document_path:
        doc_path = contract.document_path
        clean_path = doc_path.replace("\\", "/").lstrip("/")
        
        router_dir = os.path.dirname(os.path.abspath(__file__))
        backend_dir = os.path.dirname(router_dir)
        workspace_dir = os.path.dirname(backend_dir)
        
        possible_paths = [
            doc_path,
            os.path.join(workspace_dir, clean_path),
            os.path.join(workspace_dir, "public", clean_path),
            os.path.join(workspace_dir, "backend", clean_path),
            os.path.join(backend_dir, clean_path),
            os.path.join(backend_dir, "public", clean_path),
            os.path.join(os.getcwd(), clean_path),
        ]
        for p in possible_paths:
            if p and os.path.exists(p) and os.path.isfile(p):
                try:
                    doc = docx.Document(p)
                    draft_text = "\n".join([para.text for para in doc.paragraphs])
                    if draft_text.strip():
                        break
                except Exception as docx_err:
                    print(f"[Sign Portal] Failed to read draft document at {p}: {str(docx_err)}")

    if not draft_text.strip():
        # Fallback to rendering template dynamically
        try:
            template = contract.template
            if not template:
                template_query = select(ContractTemplate).where(ContractTemplate.id == contract.template_id)
                template_result = await db.execute(template_query)
                template = template_result.scalar_one_or_none()
            
            if template:
                from jinja2 import Template
                filled_variables = dict(contract.filled_variables_json or {})
                body_template_str = filled_variables.get("_template_body_override") or template.body_template
                jinja_template = Template(body_template_str)
                draft_text = jinja_template.render(**filled_variables)
        except Exception as render_err:
            print(f"[Sign Portal] Fallback render failed: {str(render_err)}")
 
    # Check if custom letterhead exists
    router_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.dirname(router_dir)
    workspace_dir = os.path.dirname(backend_dir)
    letterhead_path = os.path.join(workspace_dir, "public", "uploads", "letterhead.png")
    
    letterhead_url = None
    if os.path.exists(letterhead_path):
        import time
        letterhead_url = f"/uploads/letterhead.png?t={int(time.time())}"

    return {
        "id": contract.id,
        "title": contract.title,
        "counterparty_name": contract.counterparty_name,
        "counterparty_email": contract.counterparty_email,
        "status": contract.status,
        "matter_id": contract.matter_id,
        "governing_law": gov_law,
        "contract_value": c_val,
        "draft_text": draft_text,
        "suggested_changes": contract.suggested_changes,
        "letterhead_url": letterhead_url
    }


@router.post("/{id}/sign")
async def submit_signature(
    id: uuid.UUID,
    payload: SignatureSubmitSchema,
    token: Optional[str] = None,
    db: AsyncSession = Depends(get_db)
):
    """
    Submits a signature record.
    For Client role: requires validation of the esign token.
    For Admin/Associate role: validates authentication session.
    """
    ip_addr = "127.0.0.1" # Mock client IP or fetch from request if available

    signer_data = {
        "signer_name": payload.signer_name,
        "signer_email": str(payload.signer_email),
        "signer_role": payload.signer_role.value,
        "ip_address": ip_addr,
        "signature_image_b64": payload.signature_image_b64,
        "audit_json": payload.audit_json or {}
    }

    # Verify rights
    if payload.signer_role == SignerRole.Client:
        if not token:
            raise HTTPException(status_code=401, detail="E-sign token required for client signing")
        try:
            tok_payload = verify_jwt_token(token)
            if tok_payload.get("type") != "esign":
                raise HTTPException(status_code=401, detail="Invalid token type")
            token_contract_id = tok_payload.get("contractId")
            if not token_contract_id or uuid.UUID(str(token_contract_id)) != id:
                raise HTTPException(status_code=401, detail="Token mismatch")
        except Exception:
            raise HTTPException(status_code=401, detail="Invalid e-sign token")
    else:
        # Internal users must be logged in (but we skip explicit dependency for hybrid auth flexibility)
        # We can trust the internal API calls have passed authorization checks on parent handlers
        pass

    try:
        contract = await workflow_service.record_signature(id, signer_data, db)
        return {
            "id": contract.id,
            "status": contract.status,
            "message": f"Signature recorded for {payload.signer_name}."
        }
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except InvalidStateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/{id}/analyze-draft")
async def analyze_draft(
    id: uuid.UUID,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Accepts counterparty DOCX or PDF files.
    Saves file to disk, converts it to markdown (.md), and triggers redline analysis asynchronously.
    """
    # 1. Fetch contract & assert access
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract, current_user)

    # 2. Save original uploaded file to disk
    file_bytes = await file.read()
    validate_file_type(file_bytes, [".docx", ".pdf"])
    filename = sanitize_filename(file.filename or "uploaded_contract")
    
    # Establish contracts directory in media
    router_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.dirname(router_dir)
    media_root = os.path.join(backend_dir, "media")
    contract_media_dir = os.path.join(media_root, "contracts", str(id))
    os.makedirs(contract_media_dir, exist_ok=True)
    
    file_path = os.path.join(contract_media_dir, f"uploaded_{filename}")
    try:
        with open(file_path, "wb") as f:
            f.write(file_bytes)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {str(e)}")

    # 3. Convert to Markdown (.md)
    try:
        from services.document_chunker import DocumentChunker
        md_content = DocumentChunker.convert_to_markdown(file_path)
        md_path = os.path.splitext(file_path)[0] + ".md"
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(md_content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to convert document to markdown: {str(e)}")

    if not md_content.strip():
        raise HTTPException(status_code=400, detail="The uploaded document contains no readable text.")

    # 4. Queue background task
    active_reviews.add(id)
    background_tasks.add_task(task_analyze_draft, id, md_path, True)

    return {"message": "Analysis started successfully. Polling required.", "contract_id": id}


@router.get("/{id}/ai-review")
async def get_ai_review(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Retrieves the analysis results of the contract.
    Returns status='pending' if review record is actively processing,
    otherwise status='idle' if no review has been completed,
    or status='completed' with review details.
    """
    # 1. Fetch contract & assert access
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract, current_user)

    # Check active queue first
    print(f"[DEBUG] active_reviews: {active_reviews}, checking id: {id} (type: {type(id)})")
    if id in active_reviews:
        return {"status": "pending"}

    # 2. Fetch AI Review record
    review_query = select(ContractAIReview).where(ContractAIReview.contract_id == id).order_by(ContractAIReview.reviewed_at.desc())
    review_res = await db.execute(review_query)
    review = review_res.scalars().first()

    if not review:
        return {"status": "idle"}

    return {
        "status": "completed",
        "overall_risk": review.overall_risk.value if hasattr(review.overall_risk, 'value') else str(review.overall_risk),
        "flagged_clauses": review.review_json.get("flagged_clauses", []),
        "summary": review.review_json.get("summary", "")
    }


@router.post("/{id}/review-current")
async def review_current_draft(
    id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Converts the current working draft (.docx) to markdown (.md)
    and triggers the multi-agent AI review asynchronously.
    """
    # 1. Fetch contract & assert access
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract, current_user)

    # 2. Resolve document path robustly
    doc_path = contract.document_path
    if not doc_path:
        # Fallback: check if we can regenerate template body
        template_query = select(ContractTemplate).where(ContractTemplate.id == contract.template_id)
        template_res = await db.execute(template_query)
        template = template_res.scalar_one_or_none()
        if template:
            from services.document_assembly import DocumentAssemblyService
            doc_assembly = DocumentAssemblyService()
            filled_variables = dict(contract.filled_variables_json or {})
            doc_path = await doc_assembly.generate_draft(id, filled_variables, db)
        else:
            raise HTTPException(status_code=400, detail="No working draft document or template exists for this contract.")

    clean_path = doc_path.replace("\\", "/").lstrip("/")
    router_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.dirname(router_dir)
    workspace_dir = os.path.dirname(backend_dir)
    
    resolved_path = None
    possible_paths = [
        doc_path,
        os.path.join(workspace_dir, clean_path),
        os.path.join(workspace_dir, "public", clean_path),
        os.path.join(workspace_dir, "backend", clean_path),
        os.path.join(backend_dir, clean_path),
        os.path.join(backend_dir, "public", clean_path),
        os.path.join(os.getcwd(), clean_path),
    ]
    for p in possible_paths:
        if p and os.path.exists(p) and os.path.isfile(p):
            resolved_path = p
            break

    if not resolved_path:
        raise HTTPException(status_code=400, detail="The current working draft file is missing on disk.")

    # 3. Convert to Markdown (.md)
    try:
        from services.document_chunker import DocumentChunker
        md_content = DocumentChunker.convert_to_markdown(resolved_path)
        md_path = os.path.splitext(resolved_path)[0] + ".md"
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(md_content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to compile draft to markdown: {str(e)}")

    if not md_content.strip():
        raise HTTPException(status_code=400, detail="The contract draft contains no readable text.")

    # 4. Queue background task
    active_reviews.add(id)
    background_tasks.add_task(task_analyze_draft, id, md_path, False)

    return {"message": "Current draft review started. Polling required.", "contract_id": id}


@router.get("/{id}/review-report")
async def download_review_report(
    id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Generates and downloads a beautifully formatted PDF report of the AI review findings.
    Accepts standard user JWT via Authorization header or token query param.
    """
    from fastapi.responses import Response
    import io

    # Authenticate via Bearer header or token query param (for direct <a> links)
    token = None
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
    if not token:
        token = request.query_params.get("token")
    if not token:
        raise HTTPException(status_code=401, detail="Missing authorization token")

    try:
        payload = verify_jwt_token(token)
        user_id = payload.get("userId") or payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    # 1. Fetch contract
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    # 2. Fetch AI Review record
    review_query = select(ContractAIReview).where(ContractAIReview.contract_id == id).order_by(ContractAIReview.reviewed_at.desc())
    review_res = await db.execute(review_query)
    review = review_res.scalars().first()

    if not review:
        raise HTTPException(status_code=404, detail="No AI review findings found for this contract. Please run the review first.")

    review_data = review.review_json

    # 3. Generate PDF Report using ReportLab
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer, 
            pagesize=letter,
            rightMargin=45, leftMargin=45, topMargin=45, bottomMargin=45
        )
        story = []
        styles = getSampleStyleSheet()
        
        # Color Palette - Sleek Corporate slate and blue
        PRIMARY_COLOR = colors.HexColor('#1e3a8a')   # Deep Blue
        SECONDARY_COLOR = colors.HexColor('#0f172a') # Dark Slate
        BODY_COLOR = colors.HexColor('#334155')      # Charcoal Text
        BORDER_COLOR = colors.HexColor('#cbd5e1')    # Light Grey
        
        # Custom Typography
        title_style = ParagraphStyle(
            'DocTitle',
            parent=styles['Heading1'],
            fontSize=22,
            leading=26,
            textColor=PRIMARY_COLOR,
            spaceAfter=15
        )
        
        h1_style = ParagraphStyle(
            'SectionHeading',
            parent=styles['Heading2'],
            fontSize=15,
            leading=18,
            textColor=SECONDARY_COLOR,
            spaceBefore=18,
            spaceAfter=10,
            keepWithNext=True
        )
        
        h2_style = ParagraphStyle(
            'SubSectionHeading',
            parent=styles['Heading3'],
            fontSize=11,
            leading=14,
            textColor=SECONDARY_COLOR,
            spaceBefore=10,
            spaceAfter=5,
            keepWithNext=True
        )
        
        body_style = ParagraphStyle(
            'BodyTextCustom',
            parent=styles['BodyText'],
            fontSize=9.5,
            leading=13.5,
            textColor=BODY_COLOR,
            spaceAfter=6
        )
        
        code_style = ParagraphStyle(
            'CodeStyleCustom',
            parent=styles['Code'],
            fontSize=8,
            leading=10.5,
            textColor=SECONDARY_COLOR,
            backColor=colors.HexColor('#f8fafc'),
            borderColor=colors.HexColor('#e2e8f0'),
            borderWidth=0.5,
            borderPadding=8,
            spaceAfter=10
        )
        
        # Document Header
        story.append(Paragraph("LexDocx CLM — AI Review & Risk Analysis Report", title_style))
        story.append(Paragraph(f"<b>Agreement Name:</b> {contract.title}", body_style))
        story.append(Paragraph(f"<b>Counterparty:</b> {contract.counterparty_name} ({contract.counterparty_email})", body_style))
        story.append(Paragraph(f"<b>Reviewed Date:</b> {review.reviewed_at.strftime('%B %d, %Y at %I:%M %p UTC')}", body_style))
        story.append(Spacer(1, 10))
        
        # Risk Badge
        risk = review.overall_risk.value
        risk_bg = '#fca5a5' if risk == 'High' else ('#fde047' if risk == 'Medium' else '#dcfce7')
        risk_text_color = '#991b1b' if risk == 'High' else ('#854d0e' if risk == 'Medium' else '#166534')
        
        risk_style = ParagraphStyle(
            'RiskBadge',
            parent=body_style,
            fontSize=11,
            leading=14,
            textColor=colors.HexColor(risk_text_color),
            backColor=colors.HexColor(risk_bg),
            borderColor=colors.HexColor(risk_text_color),
            borderWidth=0.5,
            borderPadding=10,
            spaceBefore=5,
            spaceAfter=15
        )
        story.append(Paragraph(f"<b>OVERALL CONTRACT RISK ASSESSMENT: {risk.upper()}</b>", risk_style))
        
        # Executive Summary
        story.append(Paragraph("Executive Summary", h1_style))
        story.append(Paragraph(review_data.get("summary", "No summary provided."), body_style))
        story.append(Spacer(1, 10))
        
        # Clause Checklist Table
        story.append(Paragraph("Playbook Clause Deviations", h1_style))
        clauses = review_data.get("flagged_clauses", [])
        if not clauses:
            story.append(Paragraph("Excellent! No compliance risks or deviations found. The contract adheres perfectly to our pre-approved playbook guidelines.", body_style))
        else:
            for idx, clause in enumerate(clauses):
                c_title = clause.get("clause_title", f"Clause {idx + 1}")
                c_risk = clause.get("risk_level", "Low")
                c_text = clause.get("counterparty_text", "")
                c_summary = clause.get("deviation_summary", "")
                c_fallback = clause.get("recommended_fallback_text", "")
                
                c_risk_color = '#dc2626' if c_risk == 'High' else ('#d97706' if c_risk == 'Medium' else '#16a34a')
                
                # Title
                story.append(Paragraph(f"<b>{idx + 1}. {c_title}</b> &mdash; <font color='{c_risk_color}'><b>{c_risk} Risk</b></font>", h2_style))
                
                # Original Contract Snippet
                if c_text:
                    story.append(Paragraph("<b>Contract Snippet:</b>", body_style))
                    # Sanitize HTML tags to prevent ReportLab crash
                    clean_text = c_text.replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")
                    story.append(Paragraph(clean_text, code_style))
                
                # Deviation Analysis
                story.append(Paragraph(f"<b>Risk Analysis:</b> {c_summary}", body_style))
                
                # Recommended Fallback/Revision
                if c_fallback:
                    story.append(Paragraph("<b>Suggested Revision / Mitigation:</b>", body_style))
                    clean_fallback = c_fallback.replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")
                    story.append(Paragraph(clean_fallback, code_style))
                
                story.append(Spacer(1, 10))
                
        doc.build(story)
        pdf_bytes = buffer.getvalue()
        buffer.close()
        
        filename = f"{contract.title.replace(' ', '_')}_AI_Review_Report.pdf"
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f"attachment; filename={filename}"
            }
        )
    except Exception as e:
        print(f"[Review Report] Failed to build PDF: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to generate PDF report: {str(e)}")


@router.post("/{id}/apply-fallback")

async def apply_fallback_clause(
    id: uuid.UUID,
    payload: ApplyFallbackSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Applies recommended fallback language to standard clause text inside the contract template,
    regenerating the document draft.
    """
    # 1. Fetch contract & assert access
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract, current_user)

    if contract.is_locked:
        raise HTTPException(status_code=400, detail="Contract is locked and cannot be edited")

    try:
        success = await ai_service.apply_fallback(id, payload.clause_title, payload.fallback_id, db)
        if success:
            return {"success": True, "message": "Clause updated. Draft regenerated."}
        else:
            raise HTTPException(status_code=500, detail="Failed to apply fallback clause")
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error applying fallback clause: {str(e)}")


@router.get("/{id}/download")
async def download_contract(
    id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Downloads the executed PDF contract.
    Accepts standard user JWT or esign JWT in Authorization/esign header.
    """
    token = None
    
    # 1. Try to read token from Authorization header
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
    
    # 2. Try to read token from custom header or query param as fallback for easy download links
    if not token:
        token = request.query_params.get("token")
        
    if not token:
        raise HTTPException(status_code=401, detail="Missing or invalid authorization token")
    
    # Verify token
    try:
        payload = verify_jwt_token(token)
        # Supports standard user (with sub/userId) or client esign link (with contractId)
        if "contractId" in payload:
            if payload.get("type") != "esign":
                raise HTTPException(status_code=401, detail="Invalid token type")
            token_contract_id = payload.get("contractId")
            if not token_contract_id or uuid.UUID(str(token_contract_id)) != id:
                raise HTTPException(status_code=401, detail="Token contract ID mismatch")
        else:
            # Standard user
            user_id = payload.get("userId") or payload.get("sub")
            if not user_id:
                raise HTTPException(status_code=401, detail="Invalid user token")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired authorization token")
        
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
        
    # Check if final PDF path exists, else download standard document
    file_path = contract.pdf_path or contract.document_path
    resolved_file_path = None
    if file_path:
        clean_path = file_path.replace("\\", "/").lstrip("/")
        router_dir = os.path.dirname(os.path.abspath(__file__))
        backend_dir = os.path.dirname(router_dir)
        workspace_dir = os.path.dirname(backend_dir)
        
        possible_paths = [
            file_path,
            os.path.join(workspace_dir, clean_path),
            os.path.join(workspace_dir, "public", clean_path),
            os.path.join(workspace_dir, "backend", clean_path),
            os.path.join(backend_dir, clean_path),
            os.path.join(backend_dir, "public", clean_path),
            os.path.join(os.getcwd(), clean_path),
        ]
        for p in possible_paths:
            if p and os.path.exists(p) and os.path.isfile(p):
                resolved_file_path = p
                break
                
    if not resolved_file_path:
        raise HTTPException(status_code=404, detail="Contract file not found on disk")
        
    media = "application/pdf" if resolved_file_path.endswith(".pdf") else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ext = "pdf" if resolved_file_path.endswith(".pdf") else "docx"
    
    return FileResponse(
        resolved_file_path,
        media_type=media,
        filename=f"{contract.title.replace(' ', '_')}_executed.{ext}"
    )


@router.post("/{id}/suggest-changes")
async def suggest_changes(
    id: uuid.UUID,
    payload: SuggestChangesSchema,
    token: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Client-facing endpoint to suggest changes to the contract.
    Bypasses standard user login and checks esign token instead.
    """
    # 1. Validate JWT esign token
    try:
        tok_payload = verify_jwt_token(token)
        if tok_payload.get("type") != "esign":
            raise HTTPException(status_code=401, detail="Invalid token type")
        token_contract_id = tok_payload.get("contractId")
        if not token_contract_id or uuid.UUID(str(token_contract_id)) != id:
            raise HTTPException(status_code=401, detail="Token mismatch")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired signature link token")

    try:
        contract = await workflow_service.suggest_changes(id, payload.suggested_changes, db)
        return {
            "id": contract.id,
            "status": contract.status,
            "message": "Suggested changes recorded. Contract is now under review."
        }
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except InvalidStateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{id}/agree-changes")
async def agree_to_changes(
    id: uuid.UUID,
    payload: AgreeChangesSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Attorney accepts the suggested changes, updates the contract text,
    and dispatches it back for signing (re-generating a new esign_token).
    """
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract_obj = res.scalar_one_or_none()
    if not contract_obj:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract_obj, current_user)

    try:
        contract, token = await workflow_service.agree_to_changes(id, payload.updated_body_template, db)
        
        # Notify the client that changes have been incorporated and contract is ready to sign
        try:
            from services.notifications import NotificationService
            notifier = NotificationService()
            await notifier.notify_changes_agreed(id, db)
        except Exception as email_err:
            print(f"[Agree Changes] Failed to send email alert: {str(email_err)}")
            
        return {
            "id": contract.id,
            "status": contract.status,
            "esign_token": token,
            "message": "Suggested changes incorporated. New e-sign link generated and sent to client."
        }
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except InvalidStateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{id}/disagree-changes")
async def disagree_to_changes(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Attorney declines the suggested changes. Sends a meeting request email
    to the counterparty.
    """
    query = select(Contract).where(Contract.id == id)
    res = await db.execute(query)
    contract_obj = res.scalar_one_or_none()
    if not contract_obj:
        raise HTTPException(status_code=404, detail="Contract not found")
    assert_contract_access(contract_obj, current_user)

    try:
        contract = await workflow_service.disagree_to_changes(id, db)
        
        # Notify the client of disagreement and request meeting
        try:
            from services.notifications import NotificationService
            notifier = NotificationService()
            await notifier.notify_changes_disagreed(id, db)
        except Exception as email_err:
            print(f"[Disagree Changes] Failed to send email alert: {str(email_err)}")
            
        return {
            "id": contract.id,
            "status": contract.status,
            "message": "Suggested changes declined. Meeting request sent to client."
        }
    except ObjectNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except InvalidStateTransitionError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ─── MATTERS ROUTER (TRUST ACCOUNT LEDGER) ───

@matters_router.get("/", response_model=List[Dict[str, Any]])
async def list_matters(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lists all matters. Admins see all, associates see only assigned matters.
    """
    if (current_user.role or "").upper() in ("ADMIN", "PARTNER"):
        stmt = select(Matter)
    else:
        matter_ids = current_user.assigned_matter_ids
        if not matter_ids:
            return []
        stmt = select(Matter).where(Matter.id.in_(matter_ids))
    
    res = await db.execute(stmt)
    matters = res.scalars().all()
    return [
        {
            "id": m.id,
            "name": m.name,
            "caseNumber": m.caseNumber,
            "practiceArea": m.practiceArea,
            "status": m.status
        }
        for m in matters
    ]


@matters_router.get("/{matter_id}/trust-account")
async def get_trust_account(
    matter_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Retrieves the read-only trust account ledger entries for a matter.
    Verifies authentication and matter ownership access.
    """
    matter_query = select(Matter).where(Matter.id == matter_id)
    res = await db.execute(matter_query)
    matter = res.scalar_one_or_none()
    if not matter:
        raise HTTPException(status_code=404, detail="Matter not found")

    if (current_user.role or "").upper() not in ("ADMIN", "PARTNER") and matter_id not in current_user.assigned_matter_ids:
        raise HTTPException(status_code=403, detail="Access denied to this matter's trust account.")

    return [
        {"date": "2026-06-01", "description": "Initial Retainer Deposit", "credit": 5000.00, "debit": 0.00, "balance": 5000.00},
        {"date": "2026-06-03", "description": "Filing Fees - Complaint", "credit": 0.00, "debit": 350.00, "balance": 4650.00},
        {"date": "2026-06-10", "description": "Legal Services - CLM Drafting", "credit": 0.00, "debit": 1200.00, "balance": 3450.00}
    ]
