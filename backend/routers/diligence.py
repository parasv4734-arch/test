import os
import uuid
import asyncio
import logging
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks, Request
from pydantic import BaseModel
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from core.rbac import get_db, get_current_user
from models.clm import User, Matter
from models.diligence import DiligenceProject, DiligenceDocument, DiscoveredRiskItem, ProjectStatus
from services.diligence_ai import analyze_document
from services.notifications import NotificationService

router = APIRouter(prefix="/diligence", tags=["diligence"])
logger = logging.getLogger("lexdocx.routers.diligence")

# ─── PYDANTIC SCHEMAS ───
class ProjectCreate(BaseModel):
    matter_id: str
    title: str
    assigned_associate_id: str | None = None  # Optional: directly assign an associate to the project

class ProjectAssign(BaseModel):
    assigned_associate_id: str | None = None  # Set to None to unassign

class ForwardRiskRequest(BaseModel):
    recipient_emails: List[str]
    note: str

# ─── RBAC HELPER ───
def assert_diligence_access(project: DiligenceProject, user: User):
    """
    Asserts that the user has access to the diligence project.
    A user has access if:
      1. They are an Admin/ADMIN, OR
      2. They are explicitly assigned to this project (project.assigned_associate_id == user.id), OR
      3. They are the assigned associate of the linked Matter (backward compatibility)
    """
    if user.role in ("Admin", "ADMIN"):
        return  # Admins always have access
    if project.assigned_associate_id and project.assigned_associate_id == user.id:
        return  # Directly assigned to this project
    if project.matter_id in user.assigned_matter_ids:
        return  # Assigned to the underlying matter (backward compat)
    raise HTTPException(
        status_code=403,
        detail="Access denied: You do not have permissions for this diligence project."
    )

# ─── ENDPOINTS ───

@router.get("/projects/", response_model=List[Dict[str, Any]])
async def list_projects(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Lists all due diligence projects that the current user can access.
    Admins see all projects. Associates see projects where:
      - They are explicitly assigned (project.assigned_associate_id == user.id), OR
      - The linked Matter's assigned_associate_id is theirs.
    """
    if current_user.role in ("Admin", "ADMIN"):
        stmt = select(DiligenceProject).options(selectinload(DiligenceProject.documents))
    else:
        matter_ids = current_user.assigned_matter_ids
        # Include projects where the user is directly assigned OR linked via matter
        from sqlalchemy import or_
        conditions = [DiligenceProject.assigned_associate_id == current_user.id]
        if matter_ids:
            conditions.append(DiligenceProject.matter_id.in_(matter_ids))
        stmt = select(DiligenceProject).where(or_(*conditions)).options(
            selectinload(DiligenceProject.documents)
        )

    res = await db.execute(stmt)
    projects = res.scalars().all()

    result = []
    for proj in projects:
        # Load matter to get matter name
        matter_stmt = select(Matter).where(Matter.id == proj.matter_id)
        matter_res = await db.execute(matter_stmt)
        matter = matter_res.scalar_one_or_none()
        matter_name = matter.name if matter else "Unknown Matter"

        # Load assigned associate name if present
        assigned_associate_name = None
        if proj.assigned_associate_id:
            assoc_stmt = select(User).where(User.id == proj.assigned_associate_id)
            assoc_res = await db.execute(assoc_stmt)
            assoc = assoc_res.scalar_one_or_none()
            if assoc:
                assigned_associate_name = f"{assoc.firstName} {assoc.lastName}"

        # Calculate document count and aggregate risk score
        doc_count = len(proj.documents)
        completed_docs = [d for d in proj.documents if d.status.value == "Complete" or d.status == "Complete"]
        completed_docs_with_scores = [d for d in completed_docs if d.aggregate_risk_score is not None]

        if completed_docs_with_scores:
            avg_score = sum(d.aggregate_risk_score for d in completed_docs_with_scores) / len(completed_docs_with_scores)
        else:
            avg_score = None

        result.append({
            "id": str(proj.id),
            "matter_id": proj.matter_id,
            "matter_name": matter_name,
            "title": proj.title,
            "status": proj.status.value if hasattr(proj.status, "value") else str(proj.status),
            "created_by": proj.created_by,
            "assigned_associate_id": proj.assigned_associate_id,
            "assigned_associate_name": assigned_associate_name,
            "created_at": proj.created_at.isoformat(),
            "document_count": doc_count,
            "aggregate_risk_score": avg_score
        })
    return result


@router.post("/projects/", response_model=Dict[str, Any])
async def create_project(payload: ProjectCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Creates a DiligenceProject linked to matter_id. Admin only.
    Optionally assigns an associate directly via assigned_associate_id.
    """
    if current_user.role not in ("Admin", "ADMIN"):
        raise HTTPException(
            status_code=403,
            detail="Access denied: Only administrators can create due diligence projects."
        )

    # Verify Matter exists
    matter_stmt = select(Matter).where(Matter.id == payload.matter_id)
    matter_res = await db.execute(matter_stmt)
    matter = matter_res.scalar_one_or_none()
    if not matter:
        raise HTTPException(
            status_code=404,
            detail=f"Matter with ID {payload.matter_id} not found."
        )

    # Verify assigned associate exists (if provided)
    assigned_associate_id = payload.assigned_associate_id
    if assigned_associate_id:
        assoc_stmt = select(User).where(User.id == assigned_associate_id)
        assoc_res = await db.execute(assoc_stmt)
        if not assoc_res.scalar_one_or_none():
            raise HTTPException(status_code=404, detail=f"User with ID {assigned_associate_id} not found.")
    else:
        # Auto-assign the matter's associate if not explicitly set
        assigned_associate_id = matter.assigned_associate_id or None

    project = DiligenceProject(
        id=uuid.uuid4(),
        matter_id=payload.matter_id,
        title=payload.title,
        status=ProjectStatus.Active,
        created_by=current_user.id,
        assigned_associate_id=assigned_associate_id
    )
    db.add(project)
    await db.commit()

    return {
        "id": str(project.id),
        "matter_id": project.matter_id,
        "title": project.title,
        "status": project.status.value if hasattr(project.status, "value") else str(project.status),
        "created_by": project.created_by,
        "assigned_associate_id": project.assigned_associate_id,
        "created_at": project.created_at.isoformat()
    }


@router.patch("/projects/{project_id}/assign", response_model=Dict[str, Any])
async def assign_associate(
    project_id: uuid.UUID,
    payload: ProjectAssign,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Assigns (or unassigns) an associate to a diligence project. Admin only.
    Send {"assigned_associate_id": "user-id"} to assign, or {"assigned_associate_id": null} to unassign.
    """
    if current_user.role not in ("Admin", "ADMIN"):
        raise HTTPException(status_code=403, detail="Access denied: Only administrators can assign associates.")

    project_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    project_res = await db.execute(project_stmt)
    project = project_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Diligence project not found.")

    if payload.assigned_associate_id is not None:
        assoc_stmt = select(User).where(User.id == payload.assigned_associate_id)
        assoc_res = await db.execute(assoc_stmt)
        assoc = assoc_res.scalar_one_or_none()
        if not assoc:
            raise HTTPException(status_code=404, detail=f"User {payload.assigned_associate_id} not found.")
        project.assigned_associate_id = payload.assigned_associate_id
        assigned_name = f"{assoc.firstName} {assoc.lastName}"
    else:
        project.assigned_associate_id = None
        assigned_name = None

    await db.commit()
    return {
        "id": str(project.id),
        "title": project.title,
        "assigned_associate_id": project.assigned_associate_id,
        "assigned_associate_name": assigned_name,
        "message": "Associate assignment updated successfully."
    }



@router.delete("/projects/{project_id}", response_model=Dict[str, Any])
async def delete_project(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Deletes a due diligence project and all associated documents, risks, and media files.
    Admin only.
    """
    if current_user.role not in ("Admin", "ADMIN"):
        raise HTTPException(
            status_code=403,
            detail="Access denied: Only administrators can delete due diligence projects."
        )

    project_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id).options(
        selectinload(DiligenceProject.documents)
    )
    project_res = await db.execute(project_stmt)
    project = project_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Diligence project not found.")

    # Delete media files from disk
    media_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "media"))
    project_media_dir = os.path.join(media_root, "diligence", str(project_id))
    if os.path.isdir(project_media_dir):
        import shutil
        shutil.rmtree(project_media_dir, ignore_errors=True)

    # Delete from DB (cascade handles documents and risks)
    await db.delete(project)
    await db.commit()

    return {"message": "Project deleted successfully.", "project_id": str(project_id)}


@router.delete("/projects/{project_id}/documents/{doc_id}", response_model=Dict[str, Any])
async def delete_document(
    project_id: uuid.UUID,
    doc_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Deletes a single document from a due diligence project. Removes DB record and file from disk.
    Admin or assigned associate only.
    """
    project_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    project_res = await db.execute(project_stmt)
    project = project_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Diligence project not found.")

    assert_diligence_access(project, current_user)

    doc_stmt = select(DiligenceDocument).where(
        (DiligenceDocument.id == doc_id) & (DiligenceDocument.project_id == project_id)
    )
    doc_res = await db.execute(doc_stmt)
    doc = doc_res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found in this project.")

    # Delete file from disk
    if doc.file_path and os.path.isfile(doc.file_path):
        try:
            os.remove(doc.file_path)
        except OSError:
            pass  # Don't block DB deletion if file is missing

    # Delete markdown if present and different
    if doc.markdown_path and doc.markdown_path != doc.file_path and os.path.isfile(doc.markdown_path):
        try:
            os.remove(doc.markdown_path)
        except OSError:
            pass

    await db.delete(doc)
    await db.commit()

    return {"message": "Document deleted successfully.", "document_id": str(doc_id)}


@router.get("/projects/{project_id}", response_model=Dict[str, Any])
async def get_project(project_id: uuid.UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Returns the project details and all associated documents with status + scores.
    """
    # Load project with documents
    project_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id).options(
        selectinload(DiligenceProject.documents)
    )
    project_res = await db.execute(project_stmt)
    project = project_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Diligence project not found.")

    assert_diligence_access(project, current_user)

    from models.diligence import Invoice, BankTransaction
    from sqlalchemy import func

    documents_list = []
    for doc in project.documents:
        doc_dict = {
            "id": str(doc.id),
            "filename": doc.filename,
            "file_size_kb": doc.file_size_kb,
            "status": doc.status.value if hasattr(doc.status, "value") else str(doc.status),
            "document_type": doc.document_type,
            "total_chunks": doc.total_chunks,
            "chunks_processed": doc.chunks_processed,
            "aggregate_risk_score": doc.aggregate_risk_score,
            "critical_flag_count": doc.critical_flag_count,
            "processing_started_at": doc.processing_started_at.isoformat() if doc.processing_started_at else None,
            "processing_completed_at": doc.processing_completed_at.isoformat() if doc.processing_completed_at else None,
            "error_message": doc.error_message,
            "invoice_metadata": None,
            "statement_metadata": None
        }

        if doc.document_type == "Invoice":
            inv_stmt = select(Invoice).where(Invoice.document_id == doc.id)
            invoices_res = await db.execute(inv_stmt)
            invoices_db = invoices_res.scalars().all()
            if invoices_db:
                # Aggregate info for display
                invoice_number = ", ".join(inv.invoice_number for inv in invoices_db if inv.invoice_number)
                vendor_name = ", ".join(set(inv.vendor_name for inv in invoices_db if inv.vendor_name))
                invoice_dates = sorted(list(set(inv.invoice_date.isoformat() for inv in invoices_db if inv.invoice_date)))
                invoice_date_str = ", ".join(invoice_dates) if invoice_dates else None
                
                due_dates = sorted(list(set(inv.due_date.isoformat() for inv in invoices_db if inv.due_date)))
                due_date_str = ", ".join(due_dates) if due_dates else None
                
                currency = invoices_db[0].currency if invoices_db else "INR"
                total_amount = float(sum(inv.total_amount for inv in invoices_db if inv.total_amount is not None))
                tax_amount = float(sum(inv.tax_amount for inv in invoices_db if inv.tax_amount is not None))
                
                # Combine all line items
                combined_line_items = []
                for inv in invoices_db:
                    if isinstance(inv.line_items, list):
                        combined_line_items.extend(inv.line_items)

                doc_dict["invoice_metadata"] = {
                    "invoice_number": invoice_number,
                    "vendor_name": vendor_name,
                    "invoice_date": invoice_date_str,
                    "due_date": due_date_str,
                    "currency": currency,
                    "total_amount": total_amount,
                    "tax_amount": tax_amount,
                    "line_items": combined_line_items
                }
        elif doc.document_type == "BankStatement":
            tx_count_stmt = select(func.count(BankTransaction.id)).where(BankTransaction.document_id == doc.id)
            tx_count = (await db.execute(tx_count_stmt)).scalar() or 0
            doc_dict["statement_metadata"] = {
                "transaction_count": tx_count
            }

        documents_list.append(doc_dict)

    return {
        "id": str(project.id),
        "matter_id": project.matter_id,
        "title": project.title,
        "status": project.status,
        "created_by": project.created_by,
        "created_at": project.created_at.isoformat(),
        "documents": documents_list
    }


@router.post("/projects/{project_id}/documents/upload", response_model=Dict[str, Any])
async def upload_document(
    project_id: uuid.UUID,
    document_type: str = "Agreement",
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Accepts a multipart file (.pdf or .docx only, max 50MB).
    Saves file, creates DiligenceDocument row, and fires the background analysis task.
    """
    project_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    project_res = await db.execute(project_stmt)
    project = project_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Diligence project not found.")

    assert_diligence_access(project, current_user)

    # Validate file type
    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ('.pdf', '.docx', '.md'):
        raise HTTPException(
            status_code=400,
            detail="Invalid file format. Only PDF (.pdf), Word (.docx), and Markdown (.md) files are supported."
        )

    # Read content to check file size (limit 50MB)
    content = await file.read()
    file_size_bytes = len(content)
    max_size_bytes = 50 * 1024 * 1024
    if file_size_bytes > max_size_bytes:
        raise HTTPException(
            status_code=400,
            detail="File size exceeds the maximum limit of 50MB."
        )

    # Save to media directory
    media_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "media"))
    project_media_dir = os.path.join(media_root, "diligence", str(project_id))
    os.makedirs(project_media_dir, exist_ok=True)
    
    file_path = os.path.join(project_media_dir, filename)
    with open(file_path, "wb") as f:
        f.write(content)

    # Resolve original filename and markdown path
    original_filename = filename
    if filename.endswith(".md"):
        original_filename = filename[:-3]
    markdown_path = file_path if ext == '.md' else None

    # Create DiligenceDocument row
    doc = DiligenceDocument(
        id=uuid.uuid4(),
        project_id=project_id,
        filename=filename,
        file_path=file_path,
        file_size_kb=int(file_size_bytes / 1024),
        status="Pending",
        original_filename=original_filename,
        markdown_path=markdown_path,
        document_type=document_type
    )
    db.add(doc)
    await db.commit()

    # Fire background task as asyncio task so that API returns immediately
    if document_type == "Agreement":
        asyncio.create_task(analyze_document(doc.id))

    return {
        "document_id": str(doc.id),
        "status": doc.status
    }


@router.get("/documents/{document_id}", response_model=Dict[str, Any])
async def get_document_details(document_id: uuid.UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Returns document details and all DiscoveredRiskItem rows grouped by severity.
    """
    # Load document and project
    doc_stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id).options(
        selectinload(DiligenceDocument.project),
        selectinload(DiligenceDocument.risks)
    )
    doc_res = await db.execute(doc_stmt)
    doc = doc_res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Diligence document not found.")

    assert_diligence_access(doc.project, current_user)

    # Group risks by severity
    grouped_risks = {
        "Critical": [],
        "Medium": [],
        "Informational": []
    }

    for risk in doc.risks:
        severity_group = risk.severity.value if hasattr(risk.severity, "value") else str(risk.severity)
        if severity_group not in grouped_risks:
            grouped_risks[severity_group] = []
        
        grouped_risks[severity_group].append({
            "id": str(risk.id),
            "severity": severity_group,
            "category": risk.category.value if hasattr(risk.category, "value") else str(risk.category),
            "title": risk.title,
            "extracted_text": risk.extracted_text,
            "page_number": risk.page_number,
            "statutory_reference": risk.statutory_reference,
            "ai_recommendation": risk.ai_recommendation,
            "chunk_index": risk.chunk_index,
            "created_at": risk.created_at.isoformat()
        })

    return {
        "document": {
            "id": str(doc.id),
            "project_id": str(doc.project_id),
            "filename": doc.filename,
            "file_size_kb": doc.file_size_kb,
            "status": doc.status,
            "total_chunks": doc.total_chunks,
            "chunks_processed": doc.chunks_processed,
            "aggregate_risk_score": doc.aggregate_risk_score,
            "critical_flag_count": doc.critical_flag_count,
            "processing_started_at": doc.processing_started_at.isoformat() if doc.processing_started_at else None,
            "processing_completed_at": doc.processing_completed_at.isoformat() if doc.processing_completed_at else None,
            "error_message": doc.error_message
        },
        "risks": grouped_risks
    }


@router.post("/risks/{risk_id}/forward", response_model=Dict[str, Any])
async def forward_risk(
    risk_id: uuid.UUID,
    payload: ForwardRiskRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Forwards a single DiscoveredRiskItem to provided recipients via email.
    """
    # Load risk with document and project
    risk_stmt = select(DiscoveredRiskItem).where(DiscoveredRiskItem.id == risk_id).options(
        selectinload(DiscoveredRiskItem.document).selectinload(DiligenceDocument.project)
    )
    risk_res = await db.execute(risk_stmt)
    risk = risk_res.scalar_one_or_none()
    if not risk:
        raise HTTPException(status_code=404, detail="Risk item not found.")

    assert_diligence_access(risk.document.project, current_user)

    # Format email body
    severity_str = risk.severity.value if hasattr(risk.severity, "value") else str(risk.severity)
    category_str = risk.category.value if hasattr(risk.category, "value") else str(risk.category)
    
    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
            <h2 style="color: #031635; border-bottom: 2px solid #031635; padding-bottom: 8px;">Shared Risk Clause Detail</h2>
            <p>An attorney has forwarded a due diligence risk clause to you from the LEXDOCX platform.</p>
            
            <div style="background-color: #f9f9f9; border-left: 5px solid #031635; padding: 12px; margin: 15px 0;">
                <p style="margin: 0 0 8px 0;"><b>Attorney Note:</b></p>
                <p style="margin: 0; font-style: italic; color: #555;">"{payload.note}"</p>
            </div>

            <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                <tr>
                    <td style="padding: 6px 0; width: 180px; font-weight: bold;">Document Source:</td>
                    <td>{risk.document.filename}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; font-weight: bold;">Risk Headline:</td>
                    <td>{risk.title}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; font-weight: bold;">Severity:</td>
                    <td style="color: {'#d9534f' if severity_str == 'Critical' else '#f0ad4e' if severity_str == 'Medium' else '#5bc0de'}; font-weight: bold;">{severity_str}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; font-weight: bold;">Category:</td>
                    <td>{category_str}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; font-weight: bold;">Page Number:</td>
                    <td>{risk.page_number if risk.page_number else 'N/A'}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 0; font-weight: bold;">Statutory Ref:</td>
                    <td>{risk.statutory_reference if risk.statutory_reference else 'N/A'}</td>
                </tr>
            </table>

            <h3 style="color: #031635; margin-top: 20px; border-bottom: 1px solid #eee; padding-bottom: 4px;">Extracted Clause Verbatim</h3>
            <blockquote style="background-color: #fcfcfc; border: 1px solid #eee; padding: 12px; margin: 0; font-family: monospace; font-size: 13px; white-space: pre-wrap;">{risk.extracted_text}</blockquote>

            <h3 style="color: #031635; margin-top: 20px; border-bottom: 1px solid #eee; padding-bottom: 4px;">AI Recommendation</h3>
            <p style="background-color: #f0f4f8; padding: 12px; border-radius: 4px; color: #1e3d59; font-weight: bold; margin: 0;">{risk.ai_recommendation}</p>

            <p style="font-size: 11px; color: #777; margin-top: 30px; border-top: 1px solid #eee; padding-top: 8px;">
                Sent via LEXDOCX Legal Partners Platform.
            </p>
        </body>
    </html>
    """

    notification_service = NotificationService()
    subject = f"[LEXDOCX ALERT] Diligence Risk Clause Shared: {risk.title}"
    
    for email in payload.recipient_emails:
        await notification_service._send_email(email, subject, html_body)

    return {"success": True, "recipients_sent": len(payload.recipient_emails)}


@router.get("/documents/{document_id}/status", response_model=Dict[str, Any])
async def get_document_status(document_id: uuid.UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Returns the processing status metadata for UI polling.
    """
    doc_stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id).options(
        selectinload(DiligenceDocument.project)
    )
    doc_res = await db.execute(doc_stmt)
    doc = doc_res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Diligence document not found.")

    assert_diligence_access(doc.project, current_user)

    return {
        "status": doc.status,
        "chunks_processed": doc.chunks_processed,
        "total_chunks": doc.total_chunks,
        "critical_flag_count": doc.critical_flag_count
    }


# ─── NEW PYDANTIC SCHEMAS FOR EXTENSIONS ───
from typing import Optional
from datetime import datetime
from fastapi.responses import FileResponse

class ClauseCompareRequest(BaseModel):
    document_a_id: uuid.UUID
    document_b_id: uuid.UUID
    clause_title: str

class MatchReportsRequest(BaseModel):
    source_document_id: uuid.UUID
    target_document_id: uuid.UUID

class ChecklistItemCreate(BaseModel):
    category: str  # Corporate, Financial, Legal, Tax, IP, Employment, Environmental, Regulatory
    item_label: str
    assigned_to: Optional[str] = None
    due_date: Optional[str] = None  # YYYY-MM-DD
    notes: Optional[str] = None

class ChecklistItemUpdate(BaseModel):
    status: Optional[str] = None  # Pending, InProgress, Complete, NA, Flagged
    assigned_to: Optional[str] = None
    due_date: Optional[str] = None  # YYYY-MM-DD
    notes: Optional[str] = None
    evidence_document_id: Optional[uuid.UUID] = None

class CommentCreate(BaseModel):
    body: str
    parent_comment_id: Optional[uuid.UUID] = None

class ReportGenerateRequest(BaseModel):
    report_type: str  # Full, Executive, RiskOnly, Reconciliation


def assert_admin(user: User):
    if user.role not in ("Admin", "ADMIN"):
        raise HTTPException(
            status_code=403,
            detail="Access denied: Admin role required for this action."
        )


# ─── NEW EXTENSION ENDPOINTS ───

# 1. Clause Comparison Endpoints
@router.post("/projects/{project_id}/compare-clauses", response_model=Dict[str, Any])
async def trigger_clause_comparison(
    project_id: uuid.UUID,
    payload: ClauseCompareRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from models.diligence import ClauseComparison
    from services.diligence_ai import compare_clauses
    
    # Check project access
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        comp = await compare_clauses(
            project_id=project_id,
            doc_a_id=payload.document_a_id,
            doc_b_id=payload.document_b_id,
            clause_title=payload.clause_title
        )
        return {
            "id": str(comp.id),
            "clause_title": comp.clause_title,
            "text_a": comp.text_a,
            "text_b": comp.text_b,
            "similarity_score": comp.similarity_score,
            "deviation_summary": comp.deviation_summary,
            "risk_delta": comp.risk_delta.value if hasattr(comp.risk_delta, "value") else str(comp.risk_delta)
        }
    except Exception as e:
        logger.exception("Clause comparison failed")
        raise HTTPException(status_code=500, detail=f"Clause comparison failed: {str(e)}")

@router.get("/projects/{project_id}/compare-clauses", response_model=List[Dict[str, Any]])
async def list_clause_comparisons(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import ClauseComparison
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    comp_stmt = select(ClauseComparison).where(ClauseComparison.project_id == project_id)
    comp_res = await db.execute(comp_stmt)
    comps = comp_res.scalars().all()
    
    return [{
        "id": str(c.id),
        "clause_title": c.clause_title,
        "document_a_id": str(c.document_a_id),
        "document_b_id": str(c.document_b_id),
        "text_a": c.text_a,
        "text_b": c.text_b,
        "similarity_score": c.similarity_score,
        "deviation_summary": c.deviation_summary,
        "risk_delta": c.risk_delta.value if hasattr(c.risk_delta, "value") else str(c.risk_delta)
    } for c in comps]


# 2. Report Cross-Matching Endpoints
@router.post("/projects/{project_id}/match-reports", response_model=Dict[str, Any])
async def trigger_report_matching(
    project_id: uuid.UUID,
    payload: MatchReportsRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from models.diligence import ReportMatch
    from services.diligence_ai import match_reports
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        match_record = await match_reports(
            project_id=project_id,
            doc_a_id=payload.source_document_id,
            doc_b_id=payload.target_document_id
        )
        return {
            "id": str(match_record.id),
            "match_type": match_record.match_type.value if hasattr(match_record.match_type, "value") else str(match_record.match_type),
            "matched_sections": match_record.matched_sections,
            "contradiction_summary": match_record.contradiction_summary,
            "overall_match_score": match_record.overall_match_score
        }
    except Exception as e:
        logger.exception("Report matching failed")
        raise HTTPException(status_code=500, detail=f"Report matching failed: {str(e)}")

@router.get("/projects/{project_id}/match-reports", response_model=List[Dict[str, Any]])
async def list_report_matches(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import ReportMatch
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    match_stmt = select(ReportMatch).where(ReportMatch.project_id == project_id)
    match_res = await db.execute(match_stmt)
    matches = match_res.scalars().all()
    
    return [{
        "id": str(m.id),
        "source_document_id": str(m.source_document_id),
        "target_document_id": str(m.target_document_id),
        "match_type": m.match_type.value if hasattr(m.match_type, "value") else str(m.match_type),
        "matched_sections": m.matched_sections,
        "contradiction_summary": m.contradiction_summary,
        "overall_match_score": m.overall_match_score
    } for m in matches]


# 3. Invoice/Bank Statement Extraction & Reconciliation
@router.post("/projects/{project_id}/documents/{document_id}/extract-invoice", response_model=Dict[str, Any])
async def trigger_invoice_extraction(
    project_id: uuid.UUID,
    document_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from services.diligence_ai import extract_invoice
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        invoices = await extract_invoice(document_id)
        doc_stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id)
        doc_res = await db.execute(doc_stmt)
        doc = doc_res.scalar_one_or_none()
        if doc:
            doc.status = "Complete"
            await db.commit()
        if invoices:
            first_invoice = invoices[0]
            return {
                "id": str(first_invoice.id),
                "invoice_number": first_invoice.invoice_number,
                "vendor_name": first_invoice.vendor_name,
                "total_amount": float(first_invoice.total_amount)
            }
        else:
            return {
                "id": "",
                "invoice_number": "UNKNOWN",
                "vendor_name": "UNKNOWN",
                "total_amount": 0.0
            }
    except Exception as e:
        doc_stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id)
        doc_res = await db.execute(doc_stmt)
        doc = doc_res.scalar_one_or_none()
        if doc:
            doc.status = "Failed"
            doc.error_message = str(e)
            await db.commit()
        logger.exception("Invoice extraction failed")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/projects/{project_id}/documents/{document_id}/extract-bank-statement", response_model=Dict[str, Any])
async def trigger_bank_statement_extraction(
    project_id: uuid.UUID,
    document_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from services.diligence_ai import extract_bank_statement
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        transactions = await extract_bank_statement(document_id)
        doc_stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id)
        doc_res = await db.execute(doc_stmt)
        doc = doc_res.scalar_one_or_none()
        if doc:
            doc.status = "Complete"
            await db.commit()
        return {
            "extracted_count": len(transactions)
        }
    except Exception as e:
        doc_stmt = select(DiligenceDocument).where(DiligenceDocument.id == document_id)
        doc_res = await db.execute(doc_stmt)
        doc = doc_res.scalar_one_or_none()
        if doc:
            doc.status = "Failed"
            doc.error_message = str(e)
            await db.commit()
        logger.exception("Bank statement extraction failed")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/projects/{project_id}/reconcile", response_model=Dict[str, Any])
async def trigger_reconciliation(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from services.diligence_ai import reconcile_invoices_with_bank
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        report = await reconcile_invoices_with_bank(project_id)
        return {
            "id": str(report.id),
            "variance": float(report.variance),
            "matched_count": report.matched_count,
            "pdf_path": report.pdf_path
        }
    except Exception as e:
        logger.exception("Reconciliation failed")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/projects/{project_id}/reconcile", response_model=Dict[str, Any])
async def get_latest_reconciliation(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import ReconciliationReport
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    report_stmt = select(ReconciliationReport).where(ReconciliationReport.project_id == project_id).order_by(ReconciliationReport.generated_at.desc())
    report_res = await db.execute(report_stmt)
    report = report_res.scalars().first()
    
    if not report:
        raise HTTPException(status_code=404, detail="No reconciliation report found.")
        
    summary_data = report.summary_json
    if isinstance(summary_data, dict):
        ledger_list = []
        matched_pairs = summary_data.get("matched_pairs", [])
        unmatched_invoices = summary_data.get("unmatched_invoices", [])
        unmatched_transactions = summary_data.get("unmatched_transactions", [])
        
        for pair in matched_pairs:
            ledger_list.append({
                "invoice_number": pair.get("invoice_number", "UNKNOWN"),
                "vendor_name": pair.get("vendor_name", "UNKNOWN"),
                "amount": float(pair.get("total_amount", 0.0)),
                "status": pair.get("status", "Matched"),
                "notes": f"Matched with transaction"
            })
        for inv in unmatched_invoices:
            ledger_list.append({
                "invoice_number": inv.get("invoice_number", "UNKNOWN"),
                "vendor_name": inv.get("vendor_name", "UNKNOWN"),
                "amount": float(inv.get("total_amount", 0.0)),
                "status": "Unmatched",
                "notes": "No matching bank transaction found."
            })
        for tx in unmatched_transactions:
            ledger_list.append({
                "invoice_number": "N/A",
                "vendor_name": "N/A",
                "amount": float(tx.get("amount", 0.0)),
                "status": "Unmatched",
                "notes": f"Bank statement transaction: {tx.get('description', '')}"
            })
        summary_data = ledger_list
        
    return {
        "id": str(report.id),
        "total_invoices": report.total_invoices,
        "total_transactions": report.total_transactions,
        "matched_count": report.matched_count,
        "variance": float(report.variance),
        "summary_json": summary_data,
        "pdf_path": report.pdf_path
    }


# 4. Full Due Diligence PDF Report Generation & Download
@router.post("/projects/{project_id}/report/generate", response_model=Dict[str, Any])
async def generate_diligence_pdf_report(
    project_id: uuid.UUID,
    payload: ReportGenerateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from models.diligence import ReportType
    from services.diligence_ai import generate_full_report
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        rep_type = ReportType(payload.report_type)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid report type.")
        
    try:
        report = await generate_full_report(project_id, payload.report_type, current_user.id)
        return {
            "id": str(report.id),
            "report_type": report.report_type.value if hasattr(report.report_type, "value") else str(report.report_type),
            "risk_score_snapshot": report.risk_score_snapshot,
            "pdf_path": report.pdf_path
        }
    except Exception as e:
        logger.exception("Report generation failed")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/projects/{project_id}/report/latest", response_model=Dict[str, Any])
async def get_latest_diligence_report(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import DiligenceReport
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    rep_stmt = select(DiligenceReport).where(DiligenceReport.project_id == project_id).order_by(DiligenceReport.generated_at.desc())
    rep_res = await db.execute(rep_stmt)
    report = rep_res.scalars().first()
    
    if not report:
        raise HTTPException(status_code=404, detail="No report generated yet.")
        
    return {
        "id": str(report.id),
        "report_type": report.report_type.value if hasattr(report.report_type, "value") else str(report.report_type),
        "generated_at": report.generated_at.isoformat(),
        "pdf_path": report.pdf_path,
        "risk_score_snapshot": report.risk_score_snapshot,
        "critical_count": report.critical_count,
        "medium_count": report.medium_count,
        "informational_count": report.informational_count
    }

@router.get("/report/download", response_class=FileResponse)
async def download_report_by_path(
    request: Request,
    pdf_path: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Downloads a compiled diligence or reconciliation report PDF by its file path.
    Enforces authorization and guards against directory traversal.
    """
    from fastapi import Request
    from core.rbac import verify_jwt_token
    
    # 1. Try to read token from Authorization header
    token = None
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
    
    # 2. Fallback to query parameter
    if not token:
        token = request.query_params.get("token")
        
    if not token:
        raise HTTPException(status_code=401, detail="Missing or invalid token.")
        
    try:
        payload = verify_jwt_token(token)
        user_id = payload.get("userId") or payload.get("sub")
        email = payload.get("email")
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {str(e)}")
        
    # Verify user exists and is active
    query = select(User).where((User.id == user_id) | (User.email == email))
    res = await db.execute(query)
    user = res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User account is inactive or not found.")
        
    clean_path = pdf_path.replace("..", "").lstrip("/")
    if clean_path.startswith("media/"):
        clean_path = clean_path[6:]
        
    media_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "media"))
    filepath = os.path.abspath(os.path.join(media_root, clean_path))
    
    if not filepath.startswith(media_root):
        raise HTTPException(status_code=403, detail="Access denied.")
        
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Report file not found on disk.")
        
    return FileResponse(filepath, media_type="application/pdf", filename=os.path.basename(filepath))

@router.get("/{project_id}/report/{report_id}/download", response_class=FileResponse)
async def download_pdf_report(
    project_id: uuid.UUID,
    report_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project access
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    from models.diligence import DiligenceReport, ReconciliationReport
    
    # Try DiligenceReport first
    rep_stmt = select(DiligenceReport).where(DiligenceReport.id == report_id, DiligenceReport.project_id == project_id)
    rep_res = await db.execute(rep_stmt)
    report = rep_res.scalar_one_or_none()
    
    pdf_path = None
    if report:
        pdf_path = report.pdf_path
    else:
        # Try ReconciliationReport
        rec_stmt = select(ReconciliationReport).where(ReconciliationReport.id == report_id, ReconciliationReport.project_id == project_id)
        rec_res = await db.execute(rec_stmt)
        recon = rec_res.scalar_one_or_none()
        if recon:
            pdf_path = recon.pdf_path
            
    if not pdf_path:
        raise HTTPException(status_code=404, detail="Report file not found.")
        
    clean_path = pdf_path.replace("..", "").lstrip("/")
    if clean_path.startswith("media/"):
        clean_path = clean_path[6:]
        
    media_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "media"))
    filepath = os.path.abspath(os.path.join(media_root, clean_path))
    
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Report file not found on disk.")
        
    return FileResponse(filepath, media_type="application/pdf", filename=os.path.basename(filepath))


# 5. Checklist Endpoints
@router.get("/projects/{project_id}/checklist", response_model=List[Dict[str, Any]])
async def list_checklist_items(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import DiligenceChecklistItem
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    items_stmt = select(DiligenceChecklistItem).where(DiligenceChecklistItem.project_id == project_id)
    items_res = await db.execute(items_stmt)
    items = items_res.scalars().all()
    
    return [{
        "id": str(i.id),
        "category": i.category.value if hasattr(i.category, "value") else str(i.category),
        "item_label": i.item_label,
        "status": i.status.value if hasattr(i.status, "value") else str(i.status),
        "assigned_to": i.assigned_to,
        "due_date": i.due_date.isoformat() if i.due_date else None,
        "notes": i.notes,
        "evidence_document_id": str(i.evidence_document_id) if i.evidence_document_id else None
    } for i in items]

@router.post("/projects/{project_id}/checklist", response_model=Dict[str, Any])
async def create_checklist_item(
    project_id: uuid.UUID,
    payload: ChecklistItemCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from models.diligence import DiligenceChecklistItem, ChecklistCategory, ChecklistStatus
    
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    
    try:
        cat = ChecklistCategory(payload.category)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid checklist category.")
        
    due_date = None
    if payload.due_date:
        due_date = datetime.strptime(payload.due_date, "%Y-%m-%d").date()
        
    item = DiligenceChecklistItem(
        id=uuid.uuid4(),
        project_id=project_id,
        category=cat,
        item_label=payload.item_label,
        status=ChecklistStatus.Pending,
        assigned_to=payload.assigned_to,
        due_date=due_date,
        notes=payload.notes
    )
    db.add(item)
    await db.commit()
    
    return {
        "id": str(item.id),
        "category": item.category.value if hasattr(item.category, "value") else str(item.category),
        "item_label": item.item_label,
        "status": item.status.value if hasattr(item.status, "value") else str(item.status)
    }

@router.patch("/checklist/{item_id}", response_model=Dict[str, Any])
async def patch_checklist_item(
    item_id: uuid.UUID,
    payload: ChecklistItemUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assert_admin(current_user)
    from models.diligence import DiligenceChecklistItem, ChecklistStatus
    
    item_stmt = select(DiligenceChecklistItem).where(DiligenceChecklistItem.id == item_id).options(
        selectinload(DiligenceChecklistItem.project)
    )
    item_res = await db.execute(item_stmt)
    item = item_res.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Checklist item not found.")
        
    assert_diligence_access(item.project, current_user)
        
    if payload.status is not None:
        try:
            item.status = ChecklistStatus(payload.status)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid status.")
            
    if payload.assigned_to is not None:
        item.assigned_to = payload.assigned_to
        
    if payload.due_date is not None:
        if payload.due_date:
            item.due_date = datetime.strptime(payload.due_date, "%Y-%m-%d").date()
        else:
            item.due_date = None
            
    if payload.notes is not None:
        item.notes = payload.notes
        
    if payload.evidence_document_id is not None:
        item.evidence_document_id = payload.evidence_document_id
        
    await db.commit()
    
    return {
        "id": str(item.id),
        "status": item.status.value if hasattr(item.status, "value") else str(item.status),
        "assigned_to": item.assigned_to,
        "notes": item.notes,
        "evidence_document_id": str(item.evidence_document_id) if item.evidence_document_id else None
    }


# 6. Inline Risk Comments
@router.get("/risks/{risk_id}/comments", response_model=List[Dict[str, Any]])
async def list_risk_comments(
    risk_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import DiligenceComment
    
    risk_stmt = select(DiscoveredRiskItem).where(DiscoveredRiskItem.id == risk_id).options(
        selectinload(DiscoveredRiskItem.document).selectinload(DiligenceDocument.project)
    )
    risk_res = await db.execute(risk_stmt)
    risk = risk_res.scalar_one_or_none()
    if not risk:
        raise HTTPException(status_code=404, detail="Risk item not found.")
        
    assert_diligence_access(risk.document.project, current_user)
    
    comment_stmt = select(DiligenceComment).where(DiligenceComment.risk_item_id == risk_id).options(
        selectinload(DiligenceComment.author)
    )
    comment_res = await db.execute(comment_stmt)
    comments = comment_res.scalars().all()
    
    return [{
        "id": str(c.id),
        "body": c.body,
        "author_name": f"{c.author.firstName} {c.author.lastName}",
        "parent_comment_id": str(c.parent_comment_id) if c.parent_comment_id else None,
        "resolved": c.resolved,
        "created_at": c.created_at.isoformat()
    } for c in comments]

@router.post("/risks/{risk_id}/comments", response_model=Dict[str, Any])
async def create_risk_comment(
    risk_id: uuid.UUID,
    payload: CommentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import DiligenceComment
    
    risk_stmt = select(DiscoveredRiskItem).where(DiscoveredRiskItem.id == risk_id).options(
        selectinload(DiscoveredRiskItem.document).selectinload(DiligenceDocument.project)
    )
    risk_res = await db.execute(risk_stmt)
    risk = risk_res.scalar_one_or_none()
    if not risk:
        raise HTTPException(status_code=404, detail="Risk item not found.")
        
    assert_diligence_access(risk.document.project, current_user)
    
    comment = DiligenceComment(
        id=uuid.uuid4(),
        risk_item_id=risk_id,
        author_id=current_user.id,
        body=payload.body,
        parent_comment_id=payload.parent_comment_id,
        resolved=False
    )
    db.add(comment)
    await db.commit()
    
    return {
        "id": str(comment.id),
        "body": comment.body,
        "resolved": comment.resolved,
        "created_at": comment.created_at.isoformat()
    }

@router.post("/comments/{comment_id}/resolve", response_model=Dict[str, Any])
async def resolve_comment_thread(
    comment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import DiligenceComment
    
    comment_stmt = select(DiligenceComment).where(DiligenceComment.id == comment_id).options(
        selectinload(DiligenceComment.risk_item).selectinload(DiscoveredRiskItem.document).selectinload(DiligenceDocument.project)
    )
    comment_res = await db.execute(comment_stmt)
    comment = comment_res.scalar_one_or_none()
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found.")
        
    assert_diligence_access(comment.risk_item.document.project, current_user)
    
    comment.resolved = True
    await db.commit()
    
    return {"success": True, "comment_id": str(comment_id), "resolved": True}


# ─── 7. INTELLIGENCE ENGINES: run + read endpoints ───

class ChatMessageCreate(BaseModel):
    query: str


async def _load_project_with_access(project_id: uuid.UUID, db: AsyncSession, current_user: User) -> DiligenceProject:
    proj_stmt = select(DiligenceProject).where(DiligenceProject.id == project_id)
    proj_res = await db.execute(proj_stmt)
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    assert_diligence_access(project, current_user)
    return project


@router.post("/{project_id}/run-full-suite", response_model=Dict[str, Any])
async def run_full_suite(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Fires the full corporate / regulatory / financial / insolvency / risk-scoring
    suite as a background task and returns immediately — mirrors the existing
    asyncio.create_task(analyze_document(...)) pattern used by document upload,
    rather than blocking the request for the full multi-engine run.
    """
    await _load_project_with_access(project_id, db, current_user)
    from services.diligence_ai import run_full_diligence_suite

    asyncio.create_task(run_full_diligence_suite(project_id))
    return {"status": "Running", "scorecard_id": None, "project_id": str(project_id)}


@router.get("/{project_id}/corporate-profile", response_model=Dict[str, Any])
async def get_corporate_profile(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    await _load_project_with_access(project_id, db, current_user)
    from models.diligence import CorporateProfile, ShareAllotmentRecord

    profile_res = await db.execute(select(CorporateProfile).where(CorporateProfile.project_id == project_id))
    profile = profile_res.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="No corporate profile extracted yet. Run the full suite first.")

    allot_res = await db.execute(select(ShareAllotmentRecord).where(ShareAllotmentRecord.project_id == project_id))
    allotments = allot_res.scalars().all()

    return {
        "id": str(profile.id),
        "company_name": profile.company_name,
        "cin": profile.cin,
        "pan": profile.pan,
        "gstin": profile.gstin,
        "date_of_incorporation": profile.date_of_incorporation.isoformat() if profile.date_of_incorporation else None,
        "registered_office": profile.registered_office,
        "company_type": profile.company_type.value if profile.company_type and hasattr(profile.company_type, "value") else profile.company_type,
        "authorized_capital": float(profile.authorized_capital) if profile.authorized_capital is not None else None,
        "paid_up_capital": float(profile.paid_up_capital) if profile.paid_up_capital is not None else None,
        "directors": profile.directors,
        "shareholders": profile.shareholders,
        "subsidiaries": profile.subsidiaries,
        "holding_companies": profile.holding_companies,
        "auditor": profile.auditor,
        "extracted_at": profile.extracted_at.isoformat(),
        "share_allotment_flags": [
            {
                "id": str(a.id),
                "allottee_name": a.allottee_name,
                "allottee_category": a.allottee_category.value if hasattr(a.allottee_category, "value") else str(a.allottee_category),
                "flag_type": a.flag_type.value if a.flag_type and hasattr(a.flag_type, "value") else a.flag_type,
                "flag_reason": a.flag_reason,
                "shares_allotted": a.shares_allotted,
                "allotment_date": a.allotment_date.isoformat() if a.allotment_date else None,
            }
            for a in allotments
        ],
    }


@router.get("/{project_id}/regulatory-alerts", response_model=Dict[str, Any])
async def get_regulatory_alerts(
    project_id: uuid.UUID,
    severity: Optional[str] = None,
    alert_source: Optional[str] = None,
    entity_type: Optional[str] = None,
    status: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    await _load_project_with_access(project_id, db, current_user)
    from models.diligence import RegulatoryAlert
    from services.regulatory_engine import build_regulatory_summary

    stmt = select(RegulatoryAlert).where(RegulatoryAlert.project_id == project_id)
    if severity:
        stmt = stmt.where(RegulatoryAlert.severity == severity)
    if alert_source:
        stmt = stmt.where(RegulatoryAlert.alert_source == alert_source)
    if entity_type:
        stmt = stmt.where(RegulatoryAlert.entity_type == entity_type)
    if status:
        stmt = stmt.where(RegulatoryAlert.status == status)

    res = await db.execute(stmt)
    alerts = res.scalars().all()
    summary = await build_regulatory_summary(project_id, db=None)

    return {
        "alerts": [
            {
                "id": str(a.id),
                "alert_source": a.alert_source.value if hasattr(a.alert_source, "value") else str(a.alert_source),
                "alert_type": a.alert_type.value if hasattr(a.alert_type, "value") else str(a.alert_type),
                "entity_name": a.entity_name,
                "entity_type": a.entity_type.value if hasattr(a.entity_type, "value") else str(a.entity_type),
                "case_number": a.case_number,
                "order_date": a.order_date.isoformat() if a.order_date else None,
                "description": a.description,
                "penalty_amount": float(a.penalty_amount) if a.penalty_amount is not None else None,
                "severity": a.severity.value if hasattr(a.severity, "value") else str(a.severity),
                "status": a.status.value if hasattr(a.status, "value") else str(a.status),
                "verified": a.verified,
                "source_url": a.source_url,
                "created_at": a.created_at.isoformat(),
            }
            for a in alerts
        ],
        "summary": summary,
    }


@router.get("/{project_id}/insolvency", response_model=Dict[str, Any])
async def get_insolvency_data(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    await _load_project_with_access(project_id, db, current_user)
    from models.diligence import InsolvencyAnalysis, AvoidanceTransaction

    analysis_res = await db.execute(select(InsolvencyAnalysis).where(InsolvencyAnalysis.project_id == project_id))
    analysis = analysis_res.scalar_one_or_none()
    if not analysis:
        raise HTTPException(status_code=404, detail="No insolvency analysis for this project. It may not contain CIRP-related documents.")

    tx_res = await db.execute(select(AvoidanceTransaction).where(AvoidanceTransaction.project_id == project_id))
    transactions = tx_res.scalars().all()

    return {
        "analysis": {
            "id": str(analysis.id),
            "corporate_debtor_name": analysis.corporate_debtor_name,
            "cin": analysis.cin,
            "cirp_commencement_date": analysis.cirp_commencement_date.isoformat() if analysis.cirp_commencement_date else None,
            "nclt_bench": analysis.nclt_bench,
            "cp_number": analysis.cp_number,
            "resolution_professional": analysis.resolution_professional,
            "rp_registration_number": analysis.rp_registration_number,
            "total_claims_admitted": float(analysis.total_claims_admitted) if analysis.total_claims_admitted is not None else None,
            "financial_creditors": analysis.financial_creditors,
            "operational_creditors": analysis.operational_creditors,
            "related_party_creditors": analysis.related_party_creditors,
            "total_assets": float(analysis.total_assets) if analysis.total_assets is not None else None,
            "total_liabilities": float(analysis.total_liabilities) if analysis.total_liabilities is not None else None,
            "resolution_plan_status": analysis.resolution_plan_status.value if analysis.resolution_plan_status and hasattr(analysis.resolution_plan_status, "value") else analysis.resolution_plan_status,
        },
        "avoidance_transactions": [
            {
                "id": str(t.id),
                "transaction_type": t.transaction_type.value if hasattr(t.transaction_type, "value") else str(t.transaction_type),
                "ibc_section": t.ibc_section.value if hasattr(t.ibc_section, "value") else str(t.ibc_section),
                "transaction_date": t.transaction_date.isoformat(),
                "amount": float(t.amount),
                "counterparty_name": t.counterparty_name,
                "counterparty_relationship": t.counterparty_relationship.value if hasattr(t.counterparty_relationship, "value") else str(t.counterparty_relationship),
                "days_before_cirp": t.days_before_cirp,
                "within_lookback_window": t.within_lookback_window,
                "description": t.description,
                "risk_level": t.risk_level.value if hasattr(t.risk_level, "value") else str(t.risk_level),
                "legal_basis": t.legal_basis,
            }
            for t in transactions
        ],
    }


@router.get("/{project_id}/financial-risk", response_model=Dict[str, Any])
async def get_financial_risk(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    await _load_project_with_access(project_id, db, current_user)
    from models.diligence import FinancialRiskProfile

    res = await db.execute(select(FinancialRiskProfile).where(FinancialRiskProfile.project_id == project_id))
    profile = res.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="No financial risk profile extracted yet. Run the full suite first.")

    return {
        "id": str(profile.id),
        "analysis_period_from": profile.analysis_period_from.isoformat() if profile.analysis_period_from else None,
        "analysis_period_to": profile.analysis_period_to.isoformat() if profile.analysis_period_to else None,
        "revenue_data": profile.revenue_data,
        "ebitda_data": profile.ebitda_data,
        "pat_data": profile.pat_data,
        "total_debt": profile.total_debt,
        "total_assets": profile.total_assets,
        "current_assets": profile.current_assets,
        "current_liabilities": profile.current_liabilities,
        "contingent_liabilities": profile.contingent_liabilities,
        "related_party_transactions": profile.related_party_transactions,
        "debt_to_equity": profile.debt_to_equity,
        "current_ratio": profile.current_ratio,
        "revenue_cagr": profile.revenue_cagr,
        "ebitda_margin_avg": profile.ebitda_margin_avg,
        "red_flags": profile.red_flags,
        "financial_risk_score": profile.financial_risk_score,
        "extracted_at": profile.extracted_at.isoformat(),
    }


@router.get("/{project_id}/scorecard", response_model=Dict[str, Any])
async def get_scorecard(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    await _load_project_with_access(project_id, db, current_user)
    from models.diligence import RiskScoreCard

    res = await db.execute(select(RiskScoreCard).where(RiskScoreCard.project_id == project_id))
    card = res.scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="No scorecard computed yet. Run the full suite first.")

    return {
        "id": str(card.id),
        "contract_risk_score": card.contract_risk_score,
        "regulatory_risk_score": card.regulatory_risk_score,
        "financial_risk_score": card.financial_risk_score,
        "corporate_risk_score": card.corporate_risk_score,
        "overall_risk_score": card.overall_risk_score,
        "risk_classification": card.risk_classification.value if hasattr(card.risk_classification, "value") else str(card.risk_classification),
        "legal_impact_score": card.legal_impact_score,
        "financial_impact_score": card.financial_impact_score,
        "operational_impact_score": card.operational_impact_score,
        "critical_count": card.critical_count,
        "high_count": card.high_count,
        "medium_count": card.medium_count,
        "low_count": card.low_count,
        "overall_confidence": card.overall_confidence,
        "data_completeness": card.data_completeness,
        "computed_at": card.computed_at.isoformat(),
        "computation_notes": card.computation_notes,
    }


@router.post("/{project_id}/chat", response_model=Dict[str, Any])
async def create_diligence_chat(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Creates a new RAG chat conversation scoped to this project."""
    await _load_project_with_access(project_id, db, current_user)
    from models.diligence import ChatConversation

    conversation = ChatConversation(
        id=uuid.uuid4(),
        project_id=project_id,
        created_by=current_user.id,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(conversation)
    await db.commit()
    return {"conversation_id": str(conversation.id), "project_id": str(project_id)}


@router.post("/chat/{conversation_id}/message")
async def send_diligence_chat_message(
    conversation_id: uuid.UUID,
    payload: ChatMessageCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    SSE stream: retrieves relevant document chunks, streams the Groq response,
    and yields token / sources / done events. Mirrors the SSE pattern used by
    /research/sessions/{id}/message in legal_research.py.
    """
    from fastapi.responses import StreamingResponse
    from models.diligence import ChatConversation
    from services.rag_engine import chat as rag_chat

    conv_res = await db.execute(select(ChatConversation).where(ChatConversation.id == conversation_id))
    conversation = conv_res.scalar_one_or_none()
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    await _load_project_with_access(conversation.project_id, db, current_user)

    async def event_generator():
        async for chunk in rag_chat(conversation_id, payload.query, current_user, db=None):
            yield chunk

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/chat/{conversation_id}/history", response_model=Dict[str, Any])
async def get_diligence_chat_history(
    conversation_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from models.diligence import ChatConversation, ChatMessage

    conv_res = await db.execute(select(ChatConversation).where(ChatConversation.id == conversation_id))
    conversation = conv_res.scalar_one_or_none()
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    await _load_project_with_access(conversation.project_id, db, current_user)

    msg_res = await db.execute(
        select(ChatMessage).where(ChatMessage.conversation_id == conversation_id).order_by(ChatMessage.sequence_number)
    )
    messages = msg_res.scalars().all()

    return {
        "conversation_id": str(conversation_id),
        "messages": [
            {
                "id": str(m.id),
                "role": m.role.value if hasattr(m.role, "value") else str(m.role),
                "content": m.content,
                "retrieved_chunks": m.retrieved_chunks,
                "sequence_number": m.sequence_number,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
        ],
    }

