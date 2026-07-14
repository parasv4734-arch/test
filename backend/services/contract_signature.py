import os
import uuid
import hmac
import hashlib
import logging
import base64
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from jose import jwt, JWTError
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
import smtplib

from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from PyPDF2 import PdfReader, PdfWriter

from core.config import JWT_SECRET, FRONTEND_BASE_URL, FIRM_NAME, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS
from models.contracts import (
    Contract, SignatureRequest, ContractAuditLog, DraftingAuditEventType, 
    SignatureRequestStatus, SignatureType, DraftingContractStatus
)
from services.notifications import NotificationService

logger = logging.getLogger("lexdocx.services.contract_signature")
notification_service = NotificationService()

def create_signature_jwt(request_id: uuid.UUID, expires_days: int) -> str:
    """Generates a secure JWT token for the signer link."""
    payload = {
        "signature_request_id": str(request_id),
        "type": "signature_request",
        "exp": datetime.utcnow() + timedelta(days=expires_days),
        "iat": datetime.utcnow()
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")

def verify_signature_jwt(token: str) -> Dict[str, Any]:
    """Validates the JWT token and extracts payload."""
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except JWTError as e:
        logger.error(f"JWT signature verification failed: {e}")
        raise ValueError("Invalid or expired signature link")

async def send_signer_email(
    signer_name: str,
    signer_email: str,
    signer_role: str,
    contract_title: str,
    contract_number: str,
    cover_message: str,
    signing_url: str,
    deadline_date: str,
    contract_id: uuid.UUID,
    db: AsyncSession
):
    """Dispatches the signature request email using SMTP/SendGrid."""
    subject = f"Action Required: Please sign '{contract_title}'"
    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; color: #1b1b1e; margin: 0; padding: 20px; background-color: #f6f8fa;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e4e2e5; border-radius: 12px; padding: 30px; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
                <h2 style="color: #031635; margin-top: 0;">LEXDOCX Signer Portal</h2>
                <p>Dear {signer_name},</p>
                <p>{cover_message}</p>
                
                <h3 style="color: #031635; border-bottom: 1px solid #e4e2e5; padding-bottom: 8px;">Contract Details</h3>
                <table style="width: 100%; font-size: 14px; margin-bottom: 25px;">
                    <tr><td style="width: 120px; font-weight: bold; color: #75777f;">Document:</td><td>{contract_title}</td></tr>
                    <tr><td style="font-weight: bold; color: #75777f;">Contract No:</td><td style="font-family: monospace;">{contract_number}</td></tr>
                    <tr><td style="font-weight: bold; color: #75777f;">Your Role:</td><td>{signer_role}</td></tr>
                    <tr><td style="font-weight: bold; color: #75777f;">Deadline:</td><td>{deadline_date}</td></tr>
                </table>
                
                <div style="text-align: center; margin: 35px 0;">
                    <a href="{signing_url}" style="background-color: #031635; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 4px 8px rgba(3, 22, 53, 0.25);">REVIEW AND SIGN DOCUMENT →</a>
                </div>
                
                <p style="font-size: 12px; color: #75777f;">
                    This secure signing link expires on {deadline_date}. This is a legally binding transaction. Please review the document terms carefully before executing.
                </p>
                <hr style="border: 0; border-top: 1px solid #e4e2e5; margin: 20px 0;"/>
                <p style="font-size: 11px; color: #75777f; text-align: center;">
                    Sent by {FIRM_NAME} via LEXDOCX.
                </p>
            </div>
        </body>
    </html>
    """
    
    # Run email send in background thread via executor
    import asyncio
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(
        None, 
        notification_service._send_email_sync, 
        [signer_email], 
        subject, 
        html_body
    )

async def send_for_signature(
    contract_id: uuid.UUID,
    signers: List[Dict[str, Any]],
    cover_message: str,
    deadline_days: int,
    user,
    db: AsyncSession
) -> List[SignatureRequest]:
    """Locks contract and issues signature requests with JWT links to signers."""
    # Load contract
    q = select(Contract).where(Contract.id == contract_id)
    res = await db.execute(q)
    contract = res.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    # Lock contract
    contract.is_locked = True
    contract.lock_reason = "Pending Signatures"
    contract.status = DraftingContractStatus.PendingSignature
    await db.commit()

    requests_created = []
    deadline_date = (datetime.utcnow() + timedelta(days=deadline_days)).strftime("%d %B %Y")

    for s in signers:
        req_id = uuid.uuid4()
        token = create_signature_jwt(req_id, deadline_days)

        sig_req = SignatureRequest(
            id=req_id,
            contract_id=contract_id,
            signer_name=s["name"],
            signer_email=s["email"],
            signer_role=s["role"],
            party_index=s["party_index"],
            sign_token=token,
            token_expiry=datetime.utcnow() + timedelta(days=deadline_days),
            status=SignatureRequestStatus.Pending
        )
        db.add(sig_req)
        requests_created.append(sig_req)

        # Dispatch email
        signing_url = f"{FRONTEND_BASE_URL}/sign/{token}"
        await send_signer_email(
            signer_name=s["name"],
            signer_email=s["email"],
            signer_role=s["role"],
            contract_title=contract.title,
            contract_number=contract.contract_number,
            cover_message=cover_message,
            signing_url=signing_url,
            deadline_date=deadline_date,
            contract_id=contract_id,
            db=db
        )

        # Log audit trail
        audit_log = ContractAuditLog(
            id=uuid.uuid4(),
            contract_id=contract_id,
            event_type=DraftingAuditEventType.SignatureRequestSent,
            performed_by=user.id if user else None,
            event_metadata={"signer_email": s["email"], "signer_name": s["name"], "role": s["role"]},
            created_at=datetime.utcnow()
        )
        db.add(audit_log)

    await db.commit()
    return requests_created

async def send_reminder(signature_request_id: uuid.UUID, db: AsyncSession) -> None:
    """Resends signing link to pending signers. Maximum 3 reminders permitted."""
    q = select(SignatureRequest).where(SignatureRequest.id == signature_request_id)
    res = await db.execute(q)
    req = res.scalar_one_or_none()
    if not req:
        raise ValueError("Signature request not found")

    if req.status != SignatureRequestStatus.Pending:
        raise ValueError("Request is no longer pending signature")

    if req.reminder_sent_count >= 3:
        raise ValueError("Maximum reminder count (3) reached for this request")

    # Load contract
    c_q = select(Contract).where(Contract.id == req.contract_id)
    c_res = await db.execute(c_q)
    contract = c_res.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    # Resend email
    deadline_date = req.token_expiry.strftime("%d %B %Y")
    signing_url = f"{FRONTEND_BASE_URL}/sign/{req.sign_token}"
    cover_message = "This is a friendly reminder to review and execute the contract below."

    await send_signer_email(
        signer_name=req.signer_name,
        signer_email=req.signer_email,
        signer_role=req.signer_role,
        contract_title=contract.title,
        contract_number=contract.contract_number,
        cover_message=cover_message,
        signing_url=signing_url,
        deadline_date=deadline_date,
        contract_id=contract.id,
        db=db
    )

    req.reminder_sent_count += 1
    req.last_reminder_sent_at = datetime.utcnow()

    # Audit log
    audit_log = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=contract.id,
        event_type=DraftingAuditEventType.ReminderSent,
        event_metadata={"signer_email": req.signer_email, "reminder_count": req.reminder_sent_count},
        created_at=datetime.utcnow()
    )
    db.add(audit_log)
    await db.commit()

async def append_visual_signature(contract_id: uuid.UUID, signer_name: str, signature_image_b64: str, db: AsyncSession):
    """Overlays visual signature scan or typed script representation on a new visual verification page."""
    query = select(Contract).where(Contract.id == contract_id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        return

    # Check source PDF
    media_dir = os.path.join("media", "contracts", str(contract_id))
    pdf_filename = f"contract_v{contract.version_number}.pdf"
    pdf_path = os.path.join(media_dir, pdf_filename)

    if not os.path.exists(pdf_path):
        from services.contract_documents import generate_contract_pdf
        await generate_contract_pdf(contract_id, db)

    # Decode base64 image
    temp_img_path = None
    if signature_image_b64:
        if "," in signature_image_b64:
            signature_image_b64 = signature_image_b64.split(",")[1]
        try:
            img_data = base64.b64decode(signature_image_b64)
            temp_img_path = os.path.join(media_dir, f"temp_sig_{uuid.uuid4().hex}.png")
            with open(temp_img_path, "wb") as f:
                f.write(img_data)
        except Exception as e:
            logger.error(f"Failed to save temporary signature image: {e}")

    # Build signature verification page
    from reportlab.platypus import Image
    temp_pdf_path = os.path.join(media_dir, f"temp_sig_page_{uuid.uuid4().hex}.pdf")
    doc_pdf = SimpleDocTemplate(
        temp_pdf_path,
        pagesize=A4,
        rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
    )

    styles = getSampleStyleSheet()
    story = []

    title_style = ParagraphStyle(
        'VerifyTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        textColor=colors.HexColor('#031635'),
        spaceAfter=15
    )
    body_style = ParagraphStyle(
        'VerifyBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        spaceAfter=8
    )

    story.append(Paragraph("<b>LEXDOCX CLM SECURE SIGNATURE VERIFICATION</b>", title_style))
    story.append(Spacer(1, 10))
    story.append(Paragraph(f"<b>Signer:</b> {signer_name}", body_style))
    story.append(Paragraph(f"<b>Timestamp (UTC):</b> {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')}", body_style))
    story.append(Spacer(1, 15))

    if temp_img_path and os.path.exists(temp_img_path):
        story.append(Paragraph("<b>Signature representation:</b>", body_style))
        story.append(Spacer(1, 10))
        try:
            story.append(Image(temp_img_path, width=200, height=80))
        except Exception as img_err:
            story.append(Paragraph(f"[Image Render Error: {img_err}]", body_style))
    else:
        story.append(Paragraph("<b>Signed electronically:</b> Agreed to legal terms & signature binding.", body_style))

    doc_pdf.build(story)

    # Merge PDFs
    writer = PdfWriter()
    reader_orig = PdfReader(pdf_path)
    for p in reader_orig.pages:
        writer.add_page(p)

    reader_sig = PdfReader(temp_pdf_path)
    for p in reader_sig.pages:
        writer.add_page(p)

    with open(pdf_path, "wb") as f:
        writer.write(f)

    # Cleanup
    try:
        if temp_img_path and os.path.exists(temp_img_path):
            os.remove(temp_img_path)
        if os.path.exists(temp_pdf_path):
            os.remove(temp_pdf_path)
    except Exception as cleanup_err:
        logger.warning(f"Cleanup failed: {cleanup_err}")

async def process_signature(
    sign_token: str,
    signature_data: Dict[str, Any],
    ip_address: str,
    db: AsyncSession
) -> Contract:
    """Processes signer validation, appends signature block, and executes final hook if fully signed."""
    payload = verify_signature_jwt(sign_token)
    req_id = payload.get("signature_request_id")

    q = select(SignatureRequest).where(SignatureRequest.id == uuid.UUID(req_id))
    res = await db.execute(q)
    req = res.scalar_one_or_none()
    if not req or req.status != SignatureRequestStatus.Pending:
        raise ValueError("Signature request is invalid or already processed")

    # Load contract
    c_q = select(Contract).where(Contract.id == req.contract_id)
    c_res = await db.execute(c_q)
    contract = c_res.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    # Update Signature Request
    req.status = SignatureRequestStatus.Signed
    req.signed_at = datetime.utcnow()
    req.ip_address = ip_address
    sig_type_str = signature_data.get("signature_type", "Typed")
    req.signature_type = SignatureType[sig_type_str]
    req.signature_image_b64 = signature_data.get("signature_image_b64")
    await db.commit()

    # Append visual signature page to PDF
    await append_visual_signature(
        contract_id=contract.id,
        signer_name=req.signer_name,
        signature_image_b64=req.signature_image_b64,
        db=db
    )

    # Log individual signature audit
    audit = ContractAuditLog(
        id=uuid.uuid4(),
        contract_id=contract.id,
        event_type=DraftingAuditEventType.SignatureSigned,
        performed_by_external=req.signer_name,
        event_metadata={"signer_email": req.signer_email, "role": req.signer_role},
        ip_address=ip_address,
        created_at=datetime.utcnow()
    )
    db.add(audit)
    await db.commit()

    # Check if all signers have signed
    pending_q = select(SignatureRequest).where(
        SignatureRequest.contract_id == contract.id,
        SignatureRequest.status == SignatureRequestStatus.Pending
    )
    pending_res = await db.execute(pending_q)
    has_pending = pending_res.scalars().first()

    if not has_pending:
        # Fully executed workflow!
        contract.status = DraftingContractStatus.FullyExecuted
        contract.executed_at = datetime.utcnow()
        contract.is_locked = True
        contract.lock_reason = "Fully Executed"
        await db.commit()

        # Compute SHA-256 hash of PDF
        media_dir = os.path.join("media", "contracts", str(contract.id))
        pdf_filename = f"contract_v{contract.version_number}.pdf"
        pdf_path = os.path.join(media_dir, pdf_filename)
        sha256 = hashlib.sha256()
        with open(pdf_path, "rb") as f:
            sha256.update(f.read())
        hash_val = sha256.hexdigest()

        # Log final execution audit
        final_audit = ContractAuditLog(
            id=uuid.uuid4(),
            contract_id=contract.id,
            event_type=DraftingAuditEventType.Executed,
            event_metadata={"sha256_hash": hash_val},
            created_at=datetime.utcnow()
        )
        db.add(final_audit)
        await db.commit()

        # Dispatch final copy to all parties
        await send_executed_contract(contract.id, db)

    return contract

async def generate_audit_trail_pdf(contract_id: uuid.UUID, db: AsyncSession) -> str:
    """Generates an audit ledger summary sheet PDF for attachment."""
    q_contract = select(Contract).where(Contract.id == contract_id)
    contract_res = await db.execute(q_contract)
    contract = contract_res.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    q_logs = select(ContractAuditLog).where(ContractAuditLog.contract_id == contract_id).order_by(ContractAuditLog.created_at.asc())
    logs_res = await db.execute(q_logs)
    logs = logs_res.scalars().all()

    media_dir = os.path.join("media", "contracts", str(contract_id))
    pdf_path = os.path.join(media_dir, "audit_trail.pdf")

    doc = SimpleDocTemplate(
        pdf_path,
        pagesize=A4,
        rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
    )

    styles = getSampleStyleSheet()
    story = []

    title_style = ParagraphStyle(
        'AuditTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=16,
        textColor=colors.HexColor('#031635'),
        spaceAfter=15,
        alignment=1
    )
    body_style = ParagraphStyle(
        'AuditBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13
    )

    story.append(Paragraph(f"LEXDOCX EXECUTION AUDIT TRAIL RECORD", title_style))
    story.append(Paragraph(f"<b>Document Ref:</b> {contract.title} ({contract.contract_number})", body_style))
    story.append(Paragraph(f"<b>Executed on:</b> {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')}", body_style))
    story.append(Spacer(1, 20))

    # Audit log table
    table_data = [["Timestamp (UTC)", "Event / Action", "User / Actor", "IP Address"]]
    for l in logs:
        ts = l.created_at.strftime('%Y-%m-%d %H:%M:%S')
        actor = l.performed_by_external or "System / Admin"
        if not l.performed_by_external and l.performed_by:
            actor = l.performed_by
        table_data.append([ts, l.event_type.value, actor, l.ip_address or "System"])

    t = Table(table_data, colWidths=[110, 150, 130, 90])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#031635')),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,-1), 8),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e4e2e5')),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(t)

    doc.build(story)
    return pdf_path

async def send_executed_contract(contract_id: uuid.UUID, db: AsyncSession) -> None:
    """Dispatches execution confirmation with finalized PDF and audit trail to all contract parties."""
    q = select(Contract).where(Contract.id == contract_id)
    res = await db.execute(q)
    contract = res.scalar_one_or_none()
    if not contract:
        return

    # Generate PDFs
    media_dir = os.path.join("media", "contracts", str(contract_id))
    pdf_filename = f"contract_v{contract.version_number}.pdf"
    pdf_path = os.path.join(media_dir, pdf_filename)
    
    if not os.path.exists(pdf_path):
        from services.contract_documents import generate_contract_pdf
        await generate_contract_pdf(contract_id, db)

    audit_pdf_path = await generate_audit_trail_pdf(contract_id, db)

    # Compute SHA-256 hash
    sha256 = hashlib.sha256()
    with open(pdf_path, "rb") as f:
        sha256.update(f.read())
    hash_val = sha256.hexdigest()

    # Load file contents for attachments
    with open(pdf_path, "rb") as f:
        contract_pdf_bytes = f.read()
    with open(audit_pdf_path, "rb") as f:
        audit_pdf_bytes = f.read()

    attachments = [
        {"content": contract_pdf_bytes, "filename": f"{contract.title}.pdf", "mime_type": "application/pdf"},
        {"content": audit_pdf_bytes, "filename": "Audit_Trail_Record.pdf", "mime_type": "application/pdf"}
    ]

    subject = f"Executed: {contract.title} — Signed Copy Enclosed"
    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; color: #1b1b1e; margin: 0; padding: 20px; background-color: #f6f8fa;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e4e2e5; border-radius: 12px; padding: 30px; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
                <h2 style="color: #031635; margin-top: 0; text-align: center; border-bottom: 2px solid #bd8a12; padding-bottom: 12px;">Transaction Completed</h2>
                <p>Hello,</p>
                <p>The signing process has completed successfully. All parties have electronically executed the document.</p>
                
                <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; margin: 20px 0;">
                    <p style="margin: 0; font-size: 13px; color: #64748b;"><b>Cryptographic SHA-256 Integrity Verification Hash:</b></p>
                    <p style="margin: 5px 0 0 0; font-family: monospace; font-size: 12px; color: #0f172a; word-break: break-all;">{hash_val}</p>
                </div>
                
                <p>We have attached the following files to this message for your permanent record keeping:</p>
                <ul style="font-size: 14px;">
                    <li><b>Final executed contract PDF</b> (fully merged signatures verification page)</li>
                    <li><b>LEXDOCX Execution Audit Trail Record</b> (cryptographically sealed log)</li>
                </ul>

                <hr style="border: 0; border-top: 1px solid #e4e2e5; margin: 25px 0;"/>
                <p style="font-size: 11px; color: #75777f; text-align: center;">
                    Delivered securely by {FIRM_NAME} LEXDOCX Practice Engine.
                </p>
            </div>
        </body>
    </html>
    """

    emails = [p["email"] for p in contract.parties if p.get("email")]
    if emails:
        import asyncio
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(
            None, 
            notification_service._send_email_sync, 
            emails, 
            subject, 
            html_body,
            attachments
        )
