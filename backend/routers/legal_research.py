import os
import uuid
import json
import asyncio
import logging
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field
from datetime import date, datetime

import io
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import delete

from core.rbac import get_db, get_current_user, RoleChecker
from core.validators import validate_file_type, sanitize_filename, sanitize_ai_input
from models.clm import User, Matter
from models.legal_research import (
    ResearchSession, ResearchMessage, ResearchDocument, ResearchOutput,
    TrainingFeedback, LegalKnowledgeBase, ResearchType, Jurisdiction,
    SessionStatus, MessageRole, MessageType, DocumentFormat, ProcessingStatus,
    OutputType, EntryType, TrainingDataset, TrainingPair, PromptVersion,
    ResearchAnalytics, DatasetStatus, QualityLabel, SourceType
)
from services.legal_research_ai import LegalResearchAIService
from services.research_file_pipeline import ResearchFilePipeline
from services.knowledge_base import KnowledgeBaseService
from services.training_pipeline import TrainingPipelineService
from services.prompt_manager import PromptManager
from sqlalchemy import func

logger = logging.getLogger("lexdocx.routers.legal_research")
router = APIRouter(prefix="/research", tags=["Legal Research"])


# ─── PYDANTIC SCHEMAS ───

class SessionCreateSchema(BaseModel):
    title: str
    matter_id: Optional[str] = None
    research_type: ResearchType
    jurisdiction: Jurisdiction
    jurisdiction_custom: Optional[str] = None


class MessageCreateSchema(BaseModel):
    query: str
    message_type: MessageType
    document_id: Optional[uuid.UUID] = None


class OutputGenerateSchema(BaseModel):
    output_type: OutputType


class FeedbackSchema(BaseModel):
    accuracy_rating: int = Field(..., ge=1, le=5)
    citation_correct: bool
    added_annotations: Optional[str] = None


class KnowledgeBaseCreateSchema(BaseModel):
    entry_type: EntryType
    title: str
    citation: str
    court: str
    date_of_judgment: Optional[date] = None
    area_of_law: str
    headnotes: str
    full_text: Optional[str] = None


# ─── BACKGROUND PROCESSING HELPER ───

async def run_document_pipeline_bg(doc_id: uuid.UUID):
    """Background task to run file pipeline processing using its own DB session."""
    from models.clm import async_session
    async with async_session() as session:
        try:
            await ResearchFilePipeline.process_document(doc_id, session)
        except Exception as e:
            logger.error(f"Background document processing failed for {doc_id}: {str(e)}")


# ─── ROUTE HANDLERS ───

@router.post("/sessions/", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_session(
    payload: SessionCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Create a new research session and initialize it with system messages."""
    session = await LegalResearchAIService.create_session(payload, current_user, db)
    return {
        "id": str(session.id),
        "title": session.title,
        "matter_id": session.matter_id,
        "research_type": session.research_type,
        "jurisdiction": session.jurisdiction,
        "jurisdiction_custom": session.jurisdiction_custom,
        "status": session.status,
        "created_by": session.created_by,
        "created_at": session.created_at.isoformat()
    }


@router.get("/sessions/", response_model=List[Dict[str, Any]])
async def list_sessions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """List all active and completed research sessions for the current user."""
    query = select(ResearchSession).where(
        ResearchSession.created_by == current_user.id,
        ResearchSession.status != SessionStatus.Archived
    ).order_by(ResearchSession.created_at.desc())
    
    result = await db.execute(query)
    sessions = result.scalars().all()
    
    return [
        {
            "id": str(s.id),
            "title": s.title,
            "matter_id": s.matter_id,
            "research_type": s.research_type,
            "jurisdiction": s.jurisdiction,
            "jurisdiction_custom": s.jurisdiction_custom,
            "status": s.status,
            "created_at": s.created_at.isoformat()
        } for s in sessions
    ]


@router.get("/sessions/{id}", response_model=Dict[str, Any])
async def get_session(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Retrieve detailed research session including all messages (excluding system prompts)."""
    session_query = select(ResearchSession).where(ResearchSession.id == id)
    session_result = await db.execute(session_query)
    session = session_result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    if session.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden: You do not own this session")
        
    # Get messages
    msg_query = select(ResearchMessage).where(
        ResearchMessage.session_id == id,
        ResearchMessage.role != MessageRole.System
    ).order_by(ResearchMessage.sequence_number.asc())
    
    msg_result = await db.execute(msg_query)
    messages = msg_result.scalars().all()

    # Get documents
    doc_query = select(ResearchDocument).where(ResearchDocument.session_id == id)
    doc_result = await db.execute(doc_query)
    documents = doc_result.scalars().all()

    # Get outputs
    out_query = select(ResearchOutput).where(ResearchOutput.session_id == id, ResearchOutput.is_saved == True)
    out_result = await db.execute(out_query)
    outputs = out_result.scalars().all()
    
    return {
        "id": str(session.id),
        "title": session.title,
        "matter_id": session.matter_id,
        "research_type": session.research_type,
        "jurisdiction": session.jurisdiction,
        "jurisdiction_custom": session.jurisdiction_custom,
        "status": session.status,
        "created_at": session.created_at.isoformat(),
        "messages": [
            {
                "id": str(m.id),
                "role": m.role,
                "content": m.content,
                "message_type": m.message_type,
                "attached_document_id": str(m.attached_document_id) if m.attached_document_id else None,
                "sequence_number": m.sequence_number,
                "created_at": m.created_at.isoformat()
            } for m in messages
        ],
        "documents": [
            {
                "id": str(d.id),
                "processing_status": d.processing_status.value if hasattr(d.processing_status, 'value') else str(d.processing_status),
                "original_filename": d.original_filename,
                "ocr_used": d.ocr_used,
                "ocr_confidence_score": d.ocr_confidence_score,
                "total_chunks": d.total_chunks,
                "word_count": d.word_count,
                "page_count": d.page_count,
                "error_message": d.error_message
            } for d in documents
        ],
        "outputs": [
            {
                "id": str(o.id),
                "title": o.title,
                "output_type": o.output_type.value if hasattr(o.output_type, 'value') else str(o.output_type),
                "markdown_content": o.markdown_content,
                "created_at": o.created_at.isoformat()
            } for o in outputs
        ]
    }


@router.delete("/sessions/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Archive a research session (soft-delete)."""
    query = select(ResearchSession).where(ResearchSession.id == id)
    result = await db.execute(query)
    session = result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    if session.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")
        
    session.status = SessionStatus.Archived
    await db.commit()


@router.post("/sessions/{id}/message")
async def send_message(
    id: uuid.UUID,
    payload: MessageCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Sends a query to the research engine and returns a Server-Sent Events (SSE) stream.
    Streams tokens in real-time, followed by detected citations and compilation confirmation.
    """
    # Verify session ownership
    session_query = select(ResearchSession).where(ResearchSession.id == id)
    session_result = await db.execute(session_query)
    session = session_result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")

    clean_query = sanitize_ai_input(payload.query)

    async def event_generator():
        full_response = ""
        # Call stream generator
        try:
            async for token in LegalResearchAIService.stream_response(
                session_id=id,
                user_query=clean_query,
                message_type=payload.message_type,
                document_id=payload.document_id,
                user=current_user,
                db=db
            ):
                full_response += token
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
        except Exception as stream_err:
            logger.error(f"Error during response streaming: {str(stream_err)}")
            yield f"data: {json.dumps({'type': 'error', 'content': str(stream_err)})}\n\n"
            return
            
        # Get the assistant message ID we just saved (the highest sequence message in session)
        async with db.begin_nested():
            ast_query = select(ResearchMessage).where(
                ResearchMessage.session_id == id,
                ResearchMessage.role == MessageRole.Assistant
            ).order_by(ResearchMessage.sequence_number.desc()).limit(1)
            ast_result = await db.execute(ast_query)
            ast_msg = ast_result.scalar_one_or_none()
            msg_id = str(ast_msg.id) if ast_msg else ""
            
        # Yield citations
        citations = LegalResearchAIService.detect_citations(full_response)
        yield f"data: {json.dumps({'type': 'citations', 'data': citations})}\n\n"
        
        # Yield done
        yield f"data: {json.dumps({'type': 'done', 'message_id': msg_id})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/sessions/{id}/documents/upload", response_model=Dict[str, Any])
async def upload_document(
    id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Upload a file to the research session. Processes it in the background."""
    # Verify session ownership
    session_query = select(ResearchSession).where(ResearchSession.id == id)
    session_result = await db.execute(session_query)
    session = session_result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")
        
    contents = await file.read()
    validate_file_type(contents, [".pdf", ".docx", ".txt"])
    
    filename = sanitize_filename(file.filename or "document")
    ext = os.path.splitext(filename)[1].lower()
    
    allowed_exts = {".pdf", ".docx", ".txt"}
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail="Invalid format. Only .pdf, .docx, and .txt allowed.")
        
    MAX_SIZE = 30 * 1024 * 1024  # 30MB
    if len(contents) > MAX_SIZE:
        raise HTTPException(status_code=413, detail="File too large. Maximum size limit is 30MB.")
        
    # Create DB record
    doc_id = uuid.uuid4()
    
    workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    upload_dir = os.path.join(workspace_root, "media", "research", "uploads")
    os.makedirs(upload_dir, exist_ok=True)
    
    actual_file_path = os.path.join(upload_dir, f"{doc_id}{ext}")
    with open(actual_file_path, "wb") as f:
        f.write(contents)
        
    # Map to document format enum
    format_mapping = {
        ".pdf": DocumentFormat.PDF,
        ".docx": DocumentFormat.DOCX,
        ".txt": DocumentFormat.TXT
    }
    
    doc = ResearchDocument(
        id=doc_id,
        session_id=id,
        original_filename=filename,
        original_format=format_mapping[ext],
        file_path=actual_file_path,  # Store the real absolute OS path
        markdown_path=None,
        processing_status=ProcessingStatus.Uploading,
        ocr_used=False,
        uploaded_by=current_user.id,
        created_at=datetime.utcnow()
    )
    db.add(doc)
    await db.commit()
    
    # Run processing pipeline in a background thread task
    asyncio.create_task(run_document_pipeline_bg(doc_id))
    
    return {"document_id": str(doc_id), "status": "Converting"}


@router.get("/documents/{id}/status", response_model=Dict[str, Any])
async def get_document_status(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get the current processing status of an uploaded research document."""
    doc_query = select(ResearchDocument).where(ResearchDocument.id == id)
    doc_result = await db.execute(doc_query)
    doc = doc_result.scalar_one_or_none()
    
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
        
    return {
        "id": str(doc.id),
        "processing_status": doc.processing_status.value if hasattr(doc.processing_status, 'value') else str(doc.processing_status),
        "ocr_used": doc.ocr_used,
        "ocr_confidence_score": doc.ocr_confidence_score,
        "total_chunks": doc.total_chunks,
        "word_count": doc.word_count,
        "page_count": doc.page_count,
        "error_message": doc.error_message
    }


@router.get("/documents/{id}/content", response_model=Dict[str, Any])
async def get_document_content(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get content of an uploaded document including all text chunks."""
    doc_query = select(ResearchDocument).where(ResearchDocument.id == id)
    doc_result = await db.execute(doc_query)
    doc = doc_result.scalar_one_or_none()
    
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
        
    chunks_query = select(DocumentChunk).where(DocumentChunk.document_id == id).order_by(DocumentChunk.chunk_index)
    chunks_result = await db.execute(chunks_query)
    chunks = chunks_result.scalars().all()
    
    chunk_list = [
        {
            "chunk_index": c.chunk_index,
            "content": c.content,
            "page_start": c.page_start,
            "page_end": c.page_end
        }
        for c in chunks
    ]
    
    full_text = "\n\n".join(c.content for c in chunks)
    if not full_text and doc.markdown_path:
        workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        abs_md_path = os.path.join(workspace_root, doc.markdown_path.lstrip("/\\"))
        if os.path.exists(abs_md_path):
            with open(abs_md_path, "r", encoding="utf-8", errors="ignore") as mf:
                full_text = mf.read()

    return {
        "id": str(doc.id),
        "filename": doc.original_filename,
        "processing_status": doc.processing_status.value if hasattr(doc.processing_status, 'value') else str(doc.processing_status),
        "total_chunks": doc.total_chunks,
        "word_count": doc.word_count,
        "full_text": full_text,
        "chunks": chunk_list
    }


@router.post("/sessions/{id}/generate", response_model=Dict[str, Any])
async def generate_output(
    id: uuid.UUID,
    payload: OutputGenerateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Compile the research session into a formal legal output (e.g. Memo, Argument Brief)."""
    # Verify session
    session_query = select(ResearchSession).where(ResearchSession.id == id)
    session_result = await db.execute(session_query)
    session = session_result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")
        
    output = await LegalResearchAIService.generate_output(id, payload.output_type, current_user, db)
    return {
        "output_id": str(output.id),
        "title": output.title,
        "output_type": output.output_type,
        "markdown_content": output.markdown_content,
        "created_at": output.created_at.isoformat()
    }


@router.get("/outputs/{id}/download")
async def download_output_pdf(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Generates the ReportLab PDF for a Compiled Research Output and downloads it."""
    # Check output ownership via session
    out_query = select(ResearchOutput).where(ResearchOutput.id == id)
    out_result = await db.execute(out_query)
    output = out_result.scalar_one_or_none()
    
    if not output:
        raise HTTPException(status_code=404, detail="Output document not found")
        
    session_query = select(ResearchSession).where(ResearchSession.id == output.session_id)
    session_result = await db.execute(session_query)
    session = session_result.scalar_one_or_none()
    
    if not session or session.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")
        
    # Generate PDF
    pdf_file_path = await LegalResearchAIService.generate_pdf(id, db)
    
    if not os.path.exists(pdf_file_path):
        raise HTTPException(status_code=500, detail="PDF generation failed")
        
    filename = f"{output.title.replace(' ', '_')}.pdf"
    return FileResponse(
        pdf_file_path,
        media_type="application/pdf",
        filename=filename
    )


@router.post("/outputs/{id}/feedback", status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    id: uuid.UUID,
    payload: FeedbackSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Submit accuracy ratings and citations feedback on a research output."""
    # Verify output exists
    out_query = select(ResearchOutput).where(ResearchOutput.id == id)
    out_result = await db.execute(out_query)
    output = out_result.scalar_one_or_none()
    
    if not output:
        raise HTTPException(status_code=404, detail="Output not found")
        
    # Check if feedback already exists
    fb_query = select(TrainingFeedback).where(TrainingFeedback.output_id == id, TrainingFeedback.reviewed_by == current_user.id)
    fb_result = await db.execute(fb_query)
    feedback = fb_result.scalar_one_or_none()
    
    if feedback:
        # Update
        feedback.accuracy_rating = payload.accuracy_rating
        feedback.citation_correct = payload.citation_correct
        feedback.added_annotations = payload.added_annotations
        feedback.reviewed_at = datetime.utcnow()
    else:
        # Create
        feedback = TrainingFeedback(
            id=uuid.uuid4(),
            output_id=id,
            reviewed_by=current_user.id,
            accuracy_rating=payload.accuracy_rating,
            citation_correct=payload.citation_correct,
            added_annotations=payload.added_annotations,
            reviewed_at=datetime.utcnow()
        )
        db.add(feedback)
        
    await db.commit()
    return {"message": "Feedback submitted successfully"}



class FlexibleKBCreateSchema(BaseModel):
    entry_type: str = "CaseLaw"
    title: str
    citation: Optional[str] = None
    court: Optional[str] = None
    area_of_law: Optional[str] = "General"
    sub_topic: Optional[str] = None
    headnotes: Optional[str] = None
    ratio_decidendi: Optional[str] = None
    key_principles: Optional[List[str]] = []
    statutory_provisions: Optional[List[str]] = []

@router.post("/knowledge-base/manual", status_code=status.HTTP_201_CREATED)
@router.post("/knowledge-base/manual/", status_code=status.HTTP_201_CREATED)
async def create_manual_kb_entry_custom(
    payload: FlexibleKBCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    try:
        etype_enum = EntryType(payload.entry_type)
    except Exception:
        if payload.entry_type == "Statute": etype_enum = EntryType.Statute
        elif payload.entry_type in ["Regulation", "Circular"]: etype_enum = EntryType.Circular
        elif payload.entry_type == "Commentary": etype_enum = EntryType.LegalPrinciple
        elif payload.entry_type == "Constitutional": etype_enum = EntryType.LegalPrinciple
        else: etype_enum = EntryType.CaseLaw

    entry = LegalKnowledgeBase(
        id=uuid.uuid4(),
        entry_type=etype_enum,
        title=payload.title,
        citation=payload.citation or f"Manual-{uuid.uuid4().hex[:6].upper()}",
        court=payload.court or "Firm Repository",
        area_of_law=payload.area_of_law or "General Law",
        sub_topic=payload.sub_topic,
        headnotes=payload.headnotes or "Manual entry created by user.",
        ratio_decidendi=payload.ratio_decidendi,
        full_text=payload.ratio_decidendi or payload.headnotes or payload.title,
        key_principles=payload.key_principles or [],
        statutory_provisions=payload.statutory_provisions or [],
        added_by=current_user.id,
        is_verified=True,
        source=SourceType.ManualEntry,
        created_at=datetime.utcnow()
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return {"id": str(entry.id), "title": entry.title, "is_verified": entry.is_verified}

@router.post("/knowledge-base/", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def add_knowledge_base_entry(
    payload: KnowledgeBaseCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Create a new manual entry in the shared Legal Knowledge Base."""
    entry = LegalKnowledgeBase(
        id=uuid.uuid4(),
        entry_type=payload.entry_type,
        title=payload.title,
        citation=payload.citation,
        court=payload.court,
        date_of_judgment=payload.date_of_judgment,
        area_of_law=payload.area_of_law,
        headnotes=payload.headnotes,
        full_text=payload.full_text,
        added_by=current_user.id,
        is_verified=False,
        created_at=datetime.utcnow()
    )
    db.add(entry)
    await db.commit()
    
    return {
        "id": str(entry.id),
        "title": entry.title,
        "citation": entry.citation,
        "is_verified": entry.is_verified
    }


# ═══════════════════════════════════════════════════════════
# KNOWLEDGE BASE EXTENDED ROUTES
# ═══════════════════════════════════════════════════════════

class KBEntryPatchSchema(BaseModel):
    title: Optional[str] = None
    citation: Optional[str] = None
    court: Optional[str] = None
    area_of_law: Optional[str] = None
    headnotes: Optional[str] = None
    ratio_decidendi: Optional[str] = None
    obiter_dicta: Optional[str] = None
    key_principles: Optional[list] = None
    statutory_provisions: Optional[list] = None
    tags: Optional[list] = None
    sub_topic: Optional[str] = None

class KBVerifySchema(BaseModel):
    corrections: dict = {}


@router.get("/knowledge-base/")
async def list_knowledge_base(
    search: Optional[str] = None,
    area_of_law: Optional[str] = None,
    jurisdiction: Optional[str] = None,
    entry_type: Optional[str] = None,
    court: Optional[str] = None,
    is_verified: Optional[bool] = None,
    training_approved: Optional[bool] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    filters = {}
    if area_of_law: filters["area_of_law"] = area_of_law
    if jurisdiction: filters["jurisdiction"] = jurisdiction
    if entry_type: filters["entry_type"] = entry_type
    if court: filters["court"] = court
    if is_verified is not None: filters["is_verified"] = is_verified
    if training_approved is not None: filters["training_approved"] = training_approved

    entries = await KnowledgeBaseService.search_knowledge_base(search or "", filters, db)

    total_q = await db.execute(select(func.count(LegalKnowledgeBase.id)))
    verified_q = await db.execute(select(func.count(LegalKnowledgeBase.id)).where(LegalKnowledgeBase.is_verified == True))
    approved_q = await db.execute(select(func.count(LegalKnowledgeBase.id)).where(LegalKnowledgeBase.training_approved == True))
    avg_q = await db.execute(select(func.avg(LegalKnowledgeBase.quality_score)))

    return {
        "total": total_q.scalar() or 0,
        "verified": verified_q.scalar() or 0,
        "training_approved": approved_q.scalar() or 0,
        "avg_quality_score": round(avg_q.scalar() or 0, 2),
        "entries": [
            {
                "id": str(e.id),
                "entry_type": e.entry_type.value if hasattr(e.entry_type, 'value') else str(e.entry_type),
                "title": e.title, "citation": e.citation, "court": e.court,
                "area_of_law": e.area_of_law, "sub_topic": e.sub_topic,
                "jurisdiction": e.jurisdiction.value if e.jurisdiction and hasattr(e.jurisdiction, 'value') else str(e.jurisdiction) if e.jurisdiction else None,
                "bench_strength": e.bench_strength.value if e.bench_strength and hasattr(e.bench_strength, 'value') else None,
                "headnotes": e.headnotes, "ratio_decidendi": e.ratio_decidendi,
                "obiter_dicta": e.obiter_dicta, "key_principles": e.key_principles or [],
                "statutory_provisions": e.statutory_provisions or [], "tags": e.tags or [],
                "is_verified": e.is_verified, "training_approved": e.training_approved,
                "quality_score": e.quality_score, "usage_count": e.usage_count,
                "last_used_at": e.last_used_at.isoformat() if e.last_used_at else None,
                "source": e.source.value if e.source and hasattr(e.source, 'value') else None,
                "created_at": e.created_at.isoformat()
            }
            for e in entries
        ]
    }


@router.get("/knowledge-base/{id}")
async def get_kb_entry(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(LegalKnowledgeBase).where(LegalKnowledgeBase.id == id)
    res = await db.execute(q)
    e = res.scalar_one_or_none()
    if not e:
        raise HTTPException(status_code=404, detail="KB entry not found")
    return {
        "id": str(e.id),
        "entry_type": e.entry_type.value if hasattr(e.entry_type, 'value') else str(e.entry_type),
        "title": e.title, "citation": e.citation, "court": e.court,
        "date_of_judgment": str(e.date_of_judgment) if e.date_of_judgment else None,
        "area_of_law": e.area_of_law, "sub_topic": e.sub_topic,
        "jurisdiction": e.jurisdiction.value if e.jurisdiction and hasattr(e.jurisdiction, 'value') else None,
        "bench_strength": e.bench_strength.value if e.bench_strength and hasattr(e.bench_strength, 'value') else None,
        "high_court_name": e.high_court_name, "headnotes": e.headnotes,
        "ratio_decidendi": e.ratio_decidendi, "obiter_dicta": e.obiter_dicta,
        "key_principles": e.key_principles or [], "statutory_provisions": e.statutory_provisions or [],
        "tags": e.tags or [], "followed_by": e.followed_by or [], "distinguished_in": e.distinguished_in or [],
        "overruled_by": e.overruled_by, "is_verified": e.is_verified, "training_approved": e.training_approved,
        "quality_score": e.quality_score, "usage_count": e.usage_count, "correction_count": e.correction_count,
        "source": e.source.value if e.source and hasattr(e.source, 'value') else None,
        "created_at": e.created_at.isoformat()
    }



@router.delete("/knowledge-base/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_kb_entry(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(LegalKnowledgeBase).where(LegalKnowledgeBase.id == id)
    res = await db.execute(q)
    entry = res.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="KB entry not found")
    await db.delete(entry)
    await db.commit()

@router.patch("/knowledge-base/{id}")
async def patch_kb_entry(
    id: uuid.UUID, payload: KBEntryPatchSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(LegalKnowledgeBase).where(LegalKnowledgeBase.id == id)
    res = await db.execute(q)
    e = res.scalar_one_or_none()
    if not e:
        raise HTTPException(status_code=404, detail="KB entry not found")
    for field, val in payload.dict(exclude_none=True).items():
        if hasattr(e, field):
            setattr(e, field, val)
    await db.commit()
    return {"id": str(e.id), "is_verified": e.is_verified}


@router.post("/knowledge-base/{id}/verify")
async def verify_kb_entry(
    id: uuid.UUID, payload: KBVerifySchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    entry = await KnowledgeBaseService.verify_entry(id, current_user, payload.corrections, db)
    return {"id": str(entry.id), "is_verified": entry.is_verified, "correction_count": entry.correction_count}


@router.post("/knowledge-base/{id}/approve-training", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def approve_kb_for_training(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    entry = await KnowledgeBaseService.approve_for_training(id, current_user, db)
    return {"id": str(entry.id), "training_approved": entry.training_approved}


@router.post("/outputs/{output_id}/extract-to-kb")
async def extract_output_to_kb(
    output_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    import asyncio
    asyncio.create_task(KnowledgeBaseService.extract_from_output(output_id, db))
    return {"status": "extraction_started", "output_id": str(output_id)}


# ═══════════════════════════════════════════════════════════
# TRAINING ROUTES
# ═══════════════════════════════════════════════════════════

class DatasetCreateSchema(BaseModel):
    name: str
    description: Optional[str] = None
    research_type: str

class GenerateFromSessionSchema(BaseModel):
    session_id: uuid.UUID

class GenerateFromKBSchema(BaseModel):
    area_of_law: str

class ReviewPairSchema(BaseModel):
    action: str
    correction: Optional[str] = None
    rejection_reason: Optional[str] = None

class ExportDatasetSchema(BaseModel):
    export_format: str


@router.get("/training/datasets/", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def list_datasets(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(TrainingDataset).order_by(TrainingDataset.created_at.desc())
    res = await db.execute(q)
    datasets = res.scalars().all()
    return [
        {
            "id": str(d.id), "name": d.name, "research_type": d.research_type,
            "status": d.status.value if hasattr(d.status, 'value') else str(d.status),
            "total_pairs": d.total_pairs, "approved_pairs": d.approved_pairs,
            "export_format": d.export_format.value if d.export_format and hasattr(d.export_format, 'value') else None,
            "file_path": d.file_path, "created_at": d.created_at.isoformat()
        }
        for d in datasets
    ]


@router.post("/training/datasets/", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def create_dataset(
    payload: DatasetCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    dataset = TrainingDataset(
        id=uuid.uuid4(), name=payload.name, description=payload.description,
        research_type=payload.research_type, status=DatasetStatus.Building,
        total_pairs=0, approved_pairs=0, created_by=current_user.id,
        created_at=datetime.utcnow(), updated_at=datetime.utcnow()
    )
    db.add(dataset)
    await db.commit()
    return {"id": str(dataset.id), "name": dataset.name, "status": dataset.status.value}


@router.post("/training/datasets/{id}/generate-from-session", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def generate_pairs_from_session(
    id: uuid.UUID, payload: GenerateFromSessionSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    pairs = await TrainingPipelineService.generate_pairs_from_session(payload.session_id, id, db)
    return {"generated": len(pairs), "dataset_id": str(id)}


@router.post("/training/datasets/{id}/generate-from-kb", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def generate_pairs_from_kb(
    id: uuid.UUID, payload: GenerateFromKBSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    pairs = await TrainingPipelineService.generate_pairs_from_kb(id, payload.area_of_law, db)
    return {"generated": len(pairs), "dataset_id": str(id)}


@router.get("/training/datasets/{id}/pairs", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def list_dataset_pairs(
    id: uuid.UUID,
    is_approved: Optional[bool] = None,
    quality_label: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(TrainingPair).where(TrainingPair.dataset_id == id)
    if is_approved is not None:
        q = q.where(TrainingPair.is_approved == is_approved)
    if quality_label:
        q = q.where(TrainingPair.quality_label == quality_label)
    q = q.order_by(TrainingPair.created_at.desc())
    res = await db.execute(q)
    pairs = res.scalars().all()
    return [
        {
            "id": str(p.id), "instruction": p.instruction, "context": p.context,
            "response": p.response,
            "quality_label": p.quality_label.value if hasattr(p.quality_label, 'value') else str(p.quality_label),
            "is_approved": p.is_approved, "rejection_reason": p.rejection_reason,
            "created_at": p.created_at.isoformat()
        }
        for p in pairs
    ]


@router.patch("/training/pairs/{id}/review", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def review_training_pair(
    id: uuid.UUID, payload: ReviewPairSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    pair = await TrainingPipelineService.review_pair(
        id, current_user, payload.action, payload.correction, payload.rejection_reason, db
    )
    return {
        "id": str(pair.id), "is_approved": pair.is_approved,
        "quality_label": pair.quality_label.value if hasattr(pair.quality_label, 'value') else str(pair.quality_label),
        "rejection_reason": pair.rejection_reason
    }


@router.post("/training/datasets/{id}/export", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def export_dataset(
    id: uuid.UUID, payload: ExportDatasetSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    file_path = await TrainingPipelineService.export_dataset(id, payload.export_format, db)
    return {"file_path": file_path, "export_format": payload.export_format}


@router.get("/training/datasets/{id}/download", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def download_dataset(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(TrainingDataset).where(TrainingDataset.id == id)
    res = await db.execute(q)
    dataset = res.scalar_one_or_none()
    if not dataset or not dataset.file_path:
        raise HTTPException(status_code=404, detail="Dataset file not found. Export it first.")
    workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    abs_path = os.path.join(workspace_root, dataset.file_path.lstrip("/\\"))
    if not os.path.exists(abs_path):
        raise HTTPException(status_code=404, detail="Dataset file missing on disk.")
    return FileResponse(abs_path, media_type="application/octet-stream", filename=os.path.basename(abs_path))


# ═══════════════════════════════════════════════════════════
# PROMPT MANAGEMENT ROUTES
# ═══════════════════════════════════════════════════════════

class PromptCreateSchema(BaseModel):
    version_tag: str
    research_type: str
    system_prompt: str
    mode_prompts: dict
    changelog: str
    performance_notes: Optional[str] = None


@router.get("/prompts/", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def list_prompt_versions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(PromptVersion).order_by(PromptVersion.created_at.desc())
    res = await db.execute(q)
    versions = res.scalars().all()
    return [
        {
            "id": str(v.id), "version_tag": v.version_tag, "research_type": v.research_type,
            "is_active": v.is_active, "changelog": v.changelog,
            "performance_notes": v.performance_notes,
            "created_at": v.created_at.isoformat(),
            "activated_at": v.activated_at.isoformat() if v.activated_at else None,
            "system_prompt_preview": v.system_prompt[:200] + "..." if len(v.system_prompt) > 200 else v.system_prompt,
            "mode_prompts": v.mode_prompts
        }
        for v in versions
    ]


@router.post("/prompts/", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def create_prompt_version(
    payload: PromptCreateSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    version = await PromptManager.create_version(payload.dict(), current_user, db)
    return {"id": str(version.id), "version_tag": version.version_tag, "is_active": version.is_active}


@router.post("/prompts/{id}/activate", dependencies=[Depends(RoleChecker(["ADMIN"]))])
async def activate_prompt_version(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    version = await PromptManager.activate_version(id, current_user, db)
    return {"id": str(version.id), "version_tag": version.version_tag, "is_active": version.is_active}


# ═══════════════════════════════════════════════════════════
# ANALYTICS ROUTES
# ═══════════════════════════════════════════════════════════

@router.get("/analytics/")
async def get_analytics(
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(ResearchAnalytics).order_by(ResearchAnalytics.period_date.asc())
    if from_date:
        q = q.where(ResearchAnalytics.period_date >= from_date)
    if to_date:
        q = q.where(ResearchAnalytics.period_date <= to_date)
    res = await db.execute(q)
    records = res.scalars().all()

    total_sessions = sum(r.total_sessions for r in records)
    total_messages = sum(r.total_messages for r in records)
    total_docs = sum(r.total_documents_processed for r in records)
    avg_accuracy = (
        sum((r.avg_accuracy_rating or 0) * r.total_messages for r in records) / max(total_messages, 1)
    )
    citations_flagged = sum(r.citations_flagged for r in records)
    kb_entries_added = sum(r.knowledge_base_entries_added for r in records)

    low_q = (
        select(ResearchOutput, ResearchSession, TrainingFeedback)
        .join(TrainingFeedback, TrainingFeedback.output_id == ResearchOutput.id)
        .join(ResearchSession, ResearchSession.id == ResearchOutput.session_id)
        .where(TrainingFeedback.accuracy_rating <= 2)
    )
    low_res = await db.execute(low_q)
    low_rows = low_res.all()

    return {
        "aggregated": {
            "total_sessions": total_sessions, "total_messages": total_messages,
            "total_documents_processed": total_docs,
            "avg_accuracy_rating": round(avg_accuracy, 2),
            "citations_flagged": citations_flagged,
            "knowledge_base_entries_added": kb_entries_added
        },
        "daily": [
            {
                "date": str(r.period_date), "total_sessions": r.total_sessions,
                "total_messages": r.total_messages,
                "avg_accuracy_rating": r.avg_accuracy_rating,
                "knowledge_base_entries_added": r.knowledge_base_entries_added,
                "training_pairs_generated": r.training_pairs_generated
            }
            for r in records
        ],
        "low_quality_outputs": [
            {
                "session_id": str(row.ResearchSession.id),
                "session_title": row.ResearchSession.title,
                "output_id": str(row.ResearchOutput.id),
                "output_type": row.ResearchOutput.output_type.value if hasattr(row.ResearchOutput.output_type, 'value') else str(row.ResearchOutput.output_type),
                "accuracy_rating": row.TrainingFeedback.accuracy_rating,
                "created_at": row.ResearchOutput.created_at.isoformat()
            }
            for row in low_rows
        ]
    }


# ═══════════════════════════════════════════════════════════
# OUTPUTS LISTING (for Admin KB extraction panel)
# ═══════════════════════════════════════════════════════════

@router.get("/outputs/")
async def list_all_outputs(
    kb_extracted: Optional[bool] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    q = select(ResearchOutput, ResearchSession).join(
        ResearchSession, ResearchSession.id == ResearchOutput.session_id
    ).order_by(ResearchOutput.created_at.desc())
    if kb_extracted is not None:
        q = q.where(ResearchOutput.kb_extracted == kb_extracted)
    res = await db.execute(q)
    rows = res.all()
    return [
        {
            "id": str(row.ResearchOutput.id),
            "session_id": str(row.ResearchOutput.session_id),
            "session_title": row.ResearchSession.title,
            "output_type": row.ResearchOutput.output_type.value if hasattr(row.ResearchOutput.output_type, 'value') else str(row.ResearchOutput.output_type),
            "title": row.ResearchOutput.title,
            "content_preview": (row.ResearchOutput.markdown_content or "")[:200],
            "kb_extracted": row.ResearchOutput.kb_extracted,
            "created_at": row.ResearchOutput.created_at.isoformat()
        }
        for row in rows
    ]


# ═══════════════════════════════════════════════════════════
# MANUAL KB ENTRY CREATION
# ═══════════════════════════════════════════════════════════

class ManualKBEntrySchema(BaseModel):
    entry_type: str = "CaseLaw"
    title: str
    citation: Optional[str] = None
    court: Optional[str] = None
    date_of_judgment: Optional[str] = None
    area_of_law: Optional[str] = None
    sub_topic: Optional[str] = None
    jurisdiction: Optional[str] = None
    headnotes: Optional[str] = None
    ratio_decidendi: Optional[str] = None
    obiter_dicta: Optional[str] = None
    key_principles: Optional[list] = []
    statutory_provisions: Optional[list] = []
    tags: Optional[list] = []
    full_text: Optional[str] = None


# ═══════════════════════════════════════════════════════════
# NEW KB & SESSION EXTENDED ENDPOINTS
# ═══════════════════════════════════════════════════════════

class SessionRenameSchema(BaseModel):
    title: str

class TextExtractSchema(BaseModel):
    text: str
    title: Optional[str] = None
    default_type: Optional[str] = "CaseLaw"

@router.patch("/sessions/{id}")
async def rename_session(
    id: uuid.UUID,
    payload: SessionRenameSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    query = select(ResearchSession).where(ResearchSession.id == id)
    res = await db.execute(query)
    session = res.scalar_one_or_none()
    if not session or session.created_by != current_user.id:
        raise HTTPException(status_code=404, detail="Session not found")
    session.title = payload.title
    await db.commit()
    return {"status": "updated", "title": session.title}

@router.post("/sessions/{id}/upload-to-kb")
async def upload_session_to_kb(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    session_query = select(ResearchSession).where(ResearchSession.id == id)
    session_res = await db.execute(session_query)
    session = session_res.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    msg_query = select(ResearchMessage).where(ResearchMessage.session_id == id, ResearchMessage.role == MessageRole.Assistant)
    msg_res = await db.execute(msg_query)
    messages = msg_res.scalars().all()
    if not messages:
        raise HTTPException(status_code=400, detail="No AI messages to extract in this session")
    
    full_text = f"SESSION TITLE: {session.title}\n\n" + "\n\n".join([m.content for m in messages])
    entries = await KnowledgeBaseService.extract_from_text(full_text, current_user.id, "CaseLaw", db)
    
    # Also create explicit session record in LegalKnowledgeBase for "Uploaded Sessions" folder
    session_kb = LegalKnowledgeBase(
        id=uuid.uuid4(),
        entry_type=EntryType.CaseLaw,
        title=f"Session: {session.title}",
        citation=f"Session-{str(session.id)[:8]}",
        court="LEXIS Research Engine",
        area_of_law=session.research_type or "General Research",
        headnotes=f"Full uploaded research session containing {len(messages)} AI analysis steps.",
        full_text=full_text[:10000],
        added_by=current_user.id,
        is_verified=True,
        sub_topic=f"Session: {session.title}",
        tags=["session", "uploaded-session"],
        source=SourceType.AIExtracted,
        created_at=datetime.utcnow()
    )
    db.add(session_kb)
    await db.commit()
    return {"status": "success", "extracted_count": len(entries) + 1}

@router.post("/extract-text-to-kb")
async def extract_text_to_kb(
    payload: TextExtractSchema,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    entries = await KnowledgeBaseService.extract_from_text(payload.text, current_user.id, payload.default_type or "CaseLaw", db)
    return {"status": "success", "extracted_count": len(entries)}

@router.post("/knowledge-base/upload-doc")
async def upload_doc_to_kb(
    file: UploadFile = File(...),
    entry_type: str = Form(...),
    area_of_law: Optional[str] = Form("General"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    content_bytes = await file.read()
    text = ""
    filename = file.filename or "uploaded_doc"
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""

    if ext == "txt":
        try: text = content_bytes.decode("utf-8")
        except Exception: text = content_bytes.decode("latin-1", errors="ignore")
    elif ext == "pdf":
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(content_bytes))
            text = "\n".join([p.extract_text() or "" for p in reader.pages])
        except Exception as pe:
            logging.warning(f"pypdf extraction warning for {filename}: {pe}")
            text = content_bytes.decode("latin-1", errors="ignore")
    elif ext in ["docx", "doc"]:
        try:
            import docx
            doc = docx.Document(io.BytesIO(content_bytes))
            text = "\n".join([p.text for p in doc.paragraphs if p.text.strip()])
        except Exception as de:
            logging.warning(f"docx extraction warning for {filename}: {de}")
            text = content_bytes.decode("latin-1", errors="ignore")
    else:
        text = content_bytes.decode("utf-8", errors="ignore")

    # Sanitize text for database columns (remove null bytes \x00)
    text = text.replace("\x00", "").replace("\0", "").strip()

    if not text:
        text = f"Ingested document content for {filename}. (Binary file uploaded successfully)"

    clean_title = filename.rsplit('.', 1)[0] if '.' in filename else filename
    
    # Map entry_type string cleanly
    try:
        etype_enum = EntryType(entry_type)
    except Exception:
        if entry_type == "Statute": etype_enum = EntryType.Statute
        elif entry_type == "Regulation" or entry_type == "Circular": etype_enum = EntryType.Circular
        elif entry_type == "Commentary": etype_enum = EntryType.LegalPrinciple
        elif entry_type == "Constitutional": etype_enum = EntryType.LegalPrinciple
        else: etype_enum = EntryType.CaseLaw

    # Guaranteed primary document entry creation in database
    doc_kb = LegalKnowledgeBase(
        id=uuid.uuid4(),
        entry_type=etype_enum,
        title=clean_title,
        citation=f"Doc-{uuid.uuid4().hex[:6].upper()}",
        court="Ingested File Repository",
        area_of_law=area_of_law or "General Law",
        headnotes=f"Uploaded repository file: {filename}. Ingested text length: {len(text)} chars.",
        full_text=text,
        added_by=current_user.id,
        is_verified=True,
        statutory_provisions=[clean_title],
        source=SourceType.ManualEntry,
        created_at=datetime.utcnow()
    )
    db.add(doc_kb)
    await db.commit()
    await db.refresh(doc_kb)

    extracted_count = 1
    try:
        sub_entries = await KnowledgeBaseService.extract_from_text(text, current_user.id, entry_type, db)
        extracted_count += len(sub_entries)
    except Exception as e:
        logging.warning(f"AI chunk extraction notice for {filename}: {str(e)}")

    return {
        "status": "success",
        "id": str(doc_kb.id),
        "filename": filename,
        "title": doc_kb.title,
        "extracted_count": extracted_count
    }
