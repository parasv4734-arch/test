import os
import uuid
import base64
import hmac
import hashlib
import json
from datetime import datetime
from typing import Dict, Any, List

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from PyPDF2 import PdfReader, PdfWriter

from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Image
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

from models.clm import Contract, SignatureRecord, User
from core.exceptions import ObjectNotFoundError


class ESignatureService:
    def __init__(self, media_dir: str = "media"):
        self.media_dir = media_dir
        self.secret_key = os.getenv("SECRET_KEY", "lexdocx-default-signature-key-9876543210")

    async def append_signature_block(self, contract_id: uuid.UUID, signer_data: dict, db: AsyncSession) -> str:
        """
        Appends a visual signature execution page to the end of the existing contract PDF
        using ReportLab to generate the page and PyPDF2 to merge the files.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        pdf_path = contract.pdf_path
        if not pdf_path or not os.path.exists(pdf_path):
            raise ObjectNotFoundError(f"Source PDF file not found at: {pdf_path}")

        # 1. Decode base64 signature image to temporary file
        sig_image_b64 = signer_data.get("signature_image_b64")
        temp_img_path = None
        if sig_image_b64:
            # Handle headers if present (e.g. data:image/png;base64,...)
            if "," in sig_image_b64:
                sig_image_b64 = sig_image_b64.split(",")[1]
            try:
                img_data = base64.b64decode(sig_image_b64)
                temp_img_path = os.path.join(self.media_dir, f"temp_sig_{uuid.uuid4().hex}.png")
                os.makedirs(os.path.dirname(temp_img_path), exist_ok=True)
                with open(temp_img_path, "wb") as img_f:
                    img_f.write(img_data)
            except Exception as e:
                print(f"Failed to decode signature image: {str(e)}")

        # 2. Build single page PDF for execution block using ReportLab
        temp_pdf_path = os.path.join(self.media_dir, f"temp_sig_page_{uuid.uuid4().hex}.pdf")
        os.makedirs(os.path.dirname(temp_pdf_path), exist_ok=True)

        doc_pdf = SimpleDocTemplate(
            temp_pdf_path,
            pagesize=letter,
            rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
        )
        
        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            'SigTitle',
            parent=styles['Normal'],
            fontName='Helvetica-Bold',
            fontSize=14,
            textColor=colors.HexColor('#031635'),
            spaceAfter=15
        )
        body_style = ParagraphStyle(
            'SigBody',
            parent=styles['Normal'],
            fontName='Helvetica',
            fontSize=10,
            leading=14,
            spaceAfter=8
        )
        footer_style = ParagraphStyle(
            'SigFooter',
            parent=styles['Normal'],
            fontName='Helvetica-Oblique',
            fontSize=8,
            textColor=colors.HexColor('#75777f'),
            spaceBefore=30,
            alignment=1  # Centered
        )

        story = []
        story.append(Paragraph("<b>LEXDOCX CLM E-SIGNATURE VERIFICATION PAGE</b>", title_style))
        story.append(Spacer(1, 10))
        story.append(Paragraph("This page serves as proof of electronic signature execution for the attached agreement.", body_style))
        story.append(Spacer(1, 15))

        # Render signer details
        story.append(Paragraph(f"<b>Signer Name:</b> {signer_data['signer_name']}", body_style))
        story.append(Paragraph(f"<b>Signer Email:</b> {signer_data['signer_email']}", body_style))
        story.append(Paragraph(f"<b>Signer Role:</b> {signer_data['signer_role']}", body_style))
        story.append(Paragraph(f"<b>Signing Date/Time (UTC):</b> {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')}", body_style))
        story.append(Paragraph(f"<b>Signing IP Address:</b> {signer_data.get('ip_address') or 'Unknown'}", body_style))
        story.append(Spacer(1, 15))

        # Add image if decoded
        if temp_img_path and os.path.exists(temp_img_path):
            story.append(Paragraph("<b>Visual Signature:</b>", body_style))
            story.append(Spacer(1, 5))
            try:
                story.append(Image(temp_img_path, width=200, height=80))
            except Exception as img_err:
                story.append(Paragraph(f"[Signature Image Error: {str(img_err)}]", body_style))
        else:
            story.append(Paragraph("<b>Visual Signature:</b> Signed electronically.", body_style))

        story.append(Paragraph("Digitally executed via LEXDOCX Contract Lifecycle Management Service.", footer_style))
        doc_pdf.build(story)

        # 3. Merge PDFs using PyPDF2
        writer = PdfWriter()
        
        # Add original PDF pages
        reader_orig = PdfReader(pdf_path)
        for page in reader_orig.pages:
            writer.add_page(page)

        # Add signature verification page
        reader_sig = PdfReader(temp_pdf_path)
        for page in reader_sig.pages:
            writer.add_page(page)

        # Overwrite original
        with open(pdf_path, "wb") as out_f:
            writer.write(out_f)

        # 4. Clean up temporary files
        try:
            if temp_img_path and os.path.exists(temp_img_path):
                os.remove(temp_img_path)
            if os.path.exists(temp_pdf_path):
                os.remove(temp_pdf_path)
        except Exception as cleanup_err:
            print(f"Cleanup warning: {str(cleanup_err)}")

        return pdf_path

    async def generate_audit_ledger(self, contract_id: uuid.UUID, db: AsyncSession) -> Dict[str, Any]:
        """
        Retrieves all SignatureRecord rows for a contract, constructs a JSON audit ledger,
        signs it with HMAC-SHA256 using the SECRET_KEY, saves it in the database on all associated
        SignatureRecords, and returns the ledger dictionary.
        """
        # Fetch contract
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        # Fetch all signature records
        sig_query = select(SignatureRecord).where(SignatureRecord.contract_id == contract_id)
        sig_result = await db.execute(sig_query)
        signatures = sig_result.scalars().all()

        events = []
        for s in signatures:
            events.append({
                "timestamp": s.signed_at.isoformat() + "Z",
                "actor": s.signer_name,
                "role": s.signer_role.value,
                "action": "Signed Contract",
                "ip_address": s.ip_address or "Unknown"
            })

        # Base Ledger Dict
        ledger = {
            "contract_id": str(contract.id),
            "contract_title": contract.title,
            "sha256_hash": contract.sha256_hash or "Pending Execution",
            "events": events
        }

        # Sign with HMAC-SHA256
        ledger_str = json.dumps(ledger, sort_keys=True)
        hmac_sig = hmac.new(
            self.secret_key.encode("utf-8"),
            ledger_str.encode("utf-8"),
            hashlib.sha256
        ).hexdigest()

        ledger["ledger_hmac"] = hmac_sig

        # Save to SignatureRecord.audit_json
        for s in signatures:
            s.audit_json = ledger
        
        await db.commit()
        return ledger
