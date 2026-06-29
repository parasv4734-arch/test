import os
import uuid
import hashlib
import subprocess
from datetime import datetime
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

# Pinned/standard libraries for document manipulation
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

from models.clm import Contract, ContractTemplate
from core.exceptions import ObjectNotFoundError


class DocumentAssemblyService:
    def __init__(self, media_dir: str = "media"):
        self.media_dir = media_dir

    def _ensure_dir(self, contract_id: str) -> str:
        """Ensures that the directory for storing contract files exists."""
        path = os.path.join(self.media_dir, "contracts", contract_id)
        os.makedirs(path, exist_ok=True)
        return path

    async def generate_draft(self, contract_id: uuid.UUID, filled_variables: dict, db: AsyncSession) -> str:
        """
        Loads the Contract and ContractTemplate, compiles the template with Jinja2,
        generates a formatted DOCX document with a letterhead and signature block,
        and stores the resulting file path in the database.
        """
        # 1. Fetch Contract and Template
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        template_query = select(ContractTemplate).where(ContractTemplate.id == contract.template_id)
        template_result = await db.execute(template_query)
        template = template_result.scalar_one_or_none()
        if not template:
            raise ObjectNotFoundError(f"Contract Template with id {contract.template_id} not found")

        # 2. Compile Template with Jinja2
        from jinja2 import Template
        body_template_str = filled_variables.get("_template_body_override") or template.body_template
        jinja_template = Template(body_template_str)
        compiled_text = jinja_template.render(**filled_variables)

        # 3. Create formatted .docx using python-docx
        doc = docx.Document()
        
        # Style Definitions
        styles = doc.styles
        normal_style = styles['Normal']
        normal_style.font.name = 'Arial'
        normal_style.font.size = Pt(11)

        # Letterhead
        header_para = doc.add_paragraph()
        header_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run_title = header_para.add_run("LEXDOCX ENTERPRISE LEGAL ARCHITECTURE\n")
        run_title.bold = True
        run_title.font.size = Pt(16)
        run_title.font.color.rgb = RGBColor(3, 22, 53)  # Deep Command Blue #031635

        run_subtitle = header_para.add_run("FIRM LETTERHEAD & LEGAL PRECEDE\n")
        run_subtitle.italic = True
        run_subtitle.font.size = Pt(10)
        run_subtitle.font.color.rgb = RGBColor(189, 138, 18)  # Amber #bd8a12

        run_logo = header_para.add_run("[ LOGO PLACEHOLDER ]\n")
        run_logo.bold = True
        run_logo.font.size = Pt(8)
        run_logo.font.color.rgb = RGBColor(120, 120, 120)

        run_date = header_para.add_run(f"Date Generated: {datetime.utcnow().strftime('%B %d, %Y')}\n")
        run_date.font.size = Pt(9)

        # Add a border line
        p_border = doc.add_paragraph()
        p_border.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_border.add_run("━" * 50).font.color.rgb = RGBColor(189, 138, 18)

        # Contract Title
        title_para = doc.add_paragraph()
        title_para.alignment = WD_ALIGN_PARAGRAPH.LEFT
        run_ct = title_para.add_run(f"\n{contract.title.upper()}\n")
        run_ct.bold = True
        run_ct.font.size = Pt(14)
        run_ct.font.color.rgb = RGBColor(3, 22, 53)

        # Body Text (split by newline to preserve paragraph formatting)
        for line in compiled_text.split("\n"):
            line_str = line.strip()
            if not line_str:
                continue
            
            # Simple header detection (e.g. "Section", "Article", "1.")
            p = doc.add_paragraph()
            if (line_str.startswith("SECTION") or 
                line_str.startswith("ARTICLE") or 
                (len(line_str) < 60 and line_str.endswith(":"))):
                r = p.add_run(line_str)
                r.bold = True
                r.font.size = Pt(12)
                r.font.color.rgb = RGBColor(3, 22, 53)
            else:
                p.add_run(line_str)

        # Add Signature Block
        doc.add_paragraph("\n\n━" * 15)
        sig_intro = doc.add_paragraph()
        sig_run = sig_intro.add_run("IN WITNESS WHEREOF, the parties hereto have executed this Agreement:")
        sig_run.bold = True
        sig_run.font.size = Pt(10)

        table = doc.add_table(rows=4, cols=2)
        table.autofit = True
        
        # Row 0: Labels
        table.cell(0, 0).paragraphs[0].add_run("PARTY A (LexDocx Firm Representative):").bold = True
        table.cell(0, 1).paragraphs[0].add_run("PARTY B (Counterparty / Client):").bold = True

        # Row 1: Signature Lines
        table.cell(1, 0).paragraphs[0].add_run("\nSignature: __________________________\n")
        table.cell(1, 1).paragraphs[0].add_run("\nSignature: __________________________\n")

        # Row 2: Signer Details
        table.cell(2, 0).paragraphs[0].add_run(f"Name: {contract.associate.firstName} {contract.associate.lastName}")
        table.cell(2, 1).paragraphs[0].add_run(f"Name: {contract.counterparty_name}")

        # Row 3: Date Lines
        table.cell(3, 0).paragraphs[0].add_run("Date: ____________________")
        table.cell(3, 1).paragraphs[0].add_run("Date: ____________________")

        # Save to /media/contracts/{contract_id}/draft.docx
        dir_path = self._ensure_dir(str(contract_id))
        docx_filename = "draft.docx"
        full_docx_path = os.path.join(dir_path, docx_filename)
        doc.save(full_docx_path)

        # Update Contract Model
        contract.document_path = full_docx_path
        contract.filled_variables_json = filled_variables
        await db.commit()

        return full_docx_path

    async def compile_to_pdf(self, contract_id: uuid.UUID, db: AsyncSession = None) -> str:
        """
        Converts the .docx file to a final PDF using LibreOffice headless command.
        Falls back to reportlab to generate the PDF if LibreOffice is unavailable.
        """
        # Fetch contract details to find paths and text
        if db:
            from sqlalchemy.orm import selectinload
            query = select(Contract).where(Contract.id == contract_id).options(selectinload(Contract.associate))
            result = await db.execute(query)
            contract = result.scalar_one_or_none()
            if not contract:
                raise ObjectNotFoundError(f"Contract with id {contract_id} not found")
            docx_path = contract.document_path
            pdf_out_dir = self._ensure_dir(str(contract_id))
            pdf_path = os.path.join(pdf_out_dir, "final.pdf")
        else:
            docx_path = os.path.join(self.media_dir, "contracts", str(contract_id), "draft.docx")
            pdf_out_dir = os.path.join(self.media_dir, "contracts", str(contract_id))
            pdf_path = os.path.join(pdf_out_dir, "final.pdf")

        # Resolve path robustly (especially on Windows where /contracts/... is treated as root of drive)
        resolved_docx_path = None
        if docx_path:
            clean_path = docx_path.replace("\\", "/").lstrip("/")
            services_dir = os.path.dirname(os.path.abspath(__file__))
            workspace_root = os.path.dirname(services_dir)
            
            possible_paths = [
                docx_path,
                os.path.join(workspace_root, clean_path),
                os.path.join(workspace_root, "public", clean_path),
                os.path.join(workspace_root, "backend", clean_path),
                os.path.join(workspace_root, "public/contracts", os.path.basename(clean_path))
            ]
            for p in possible_paths:
                if p and os.path.exists(p) and os.path.isfile(p):
                    resolved_docx_path = p
                    break

        if not resolved_docx_path:
            raise ObjectNotFoundError(f"Source DOCX file not found at: {docx_path}")
        
        docx_path = resolved_docx_path

        # Check if LibreOffice is available
        libreoffice_available = False
        try:
            # Check for soffice on PATH
            subprocess.run(["soffice", "--version"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
            libreoffice_available = True
        except (subprocess.SubprocessError, FileNotFoundError):
            pass

        if libreoffice_available:
            try:
                # Convert using LibreOffice headless
                cmd = [
                    "soffice",
                    "--headless",
                    "--convert-to",
                    "pdf",
                    docx_path,
                    "--outdir",
                    pdf_out_dir
                ]
                subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                
                # LibreOffice names the output file the same as input but with .pdf extension
                generated_pdf = docx_path.replace(".docx", ".pdf")
                if os.path.exists(generated_pdf) and generated_pdf != pdf_path:
                    # Rename generated pdf to final.pdf
                    if os.path.exists(pdf_path):
                        os.remove(pdf_path)
                    os.rename(generated_pdf, pdf_path)
                
                if db:
                    contract.pdf_path = pdf_path
                    await db.commit()
                return pdf_path
            except Exception as e:
                print(f"LibreOffice conversion failed: {str(e)}. Falling back to reportlab...")

        # FALLBACK: Generate PDF using reportlab by parsing the DOCX file content or contract model
        try:
            # Read text from docx
            doc = docx.Document(docx_path)
            paragraphs_text = []
            for p in doc.paragraphs:
                txt = p.text.strip()
                if txt:
                    paragraphs_text.append(txt)

            # Build PDF using ReportLab
            doc_pdf = SimpleDocTemplate(
                pdf_path,
                pagesize=letter,
                rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
            )
            story = []
            
            # Setup styles
            styles = getSampleStyleSheet()
            
            title_style = ParagraphStyle(
                'DocTitle',
                parent=styles['Normal'],
                fontName='Helvetica-Bold',
                fontSize=14,
                textColor=colors.HexColor('#031635'),
                spaceAfter=15,
                alignment=0  # Left
            )
            
            body_style = ParagraphStyle(
                'DocBody',
                parent=styles['Normal'],
                fontName='Helvetica',
                fontSize=10,
                leading=14,
                spaceAfter=8
            )
            
            header_style = ParagraphStyle(
                'DocHeader',
                parent=styles['Normal'],
                fontName='Helvetica-Bold',
                fontSize=12,
                textColor=colors.HexColor('#031635'),
                spaceBefore=10,
                spaceAfter=6
            )

            # Rebuild structure
            story.append(Paragraph("<b>LEXDOCX ENTERPRISE LEGAL ARCHITECTURE</b>", title_style))
            story.append(Paragraph("<i>FIRM LETTERHEAD & LEGAL PRECEDE (REPORTLAB FALLBACK)</i>", body_style))
            story.append(Paragraph(f"Date Compiled: {datetime.utcnow().strftime('%B %d, %Y')}", body_style))
            story.append(Spacer(1, 10))
            story.append(Paragraph("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━", body_style))
            story.append(Spacer(1, 15))

            for text in paragraphs_text:
                if text.startswith("LEXDOCX") or text.startswith("Date Generated") or text.startswith("━"):
                    # Skip original docx header lines as we just built a reportlab header
                    continue
                if text.isupper() or text.startswith("SECTION") or text.startswith("ARTICLE"):
                    story.append(Paragraph(text, header_style))
                else:
                    story.append(Paragraph(text, body_style))

            # Signature Block table
            story.append(Spacer(1, 20))
            story.append(Paragraph("<b>IN WITNESS WHEREOF, the parties hereto have executed this Agreement:</b>", body_style))
            story.append(Spacer(1, 10))

            party_a_name = f"{contract.associate.firstName} {contract.associate.lastName}" if (db and contract.associate) else "LexDocx Firm Representative"
            party_b_name = contract.counterparty_name if (db and contract) else "Client Counterparty"

            data = [
                ["PARTY A (LexDocx Firm Representative):", "PARTY B (Counterparty / Client):"],
                ["\nSignature: __________________________\n", "\nSignature: __________________________\n"],
                [f"Name: {party_a_name}", f"Name: {party_b_name}"],
                ["Date: ____________________", "Date: ____________________"]
            ]
            
            sig_table = Table(data, colWidths=[250, 250])
            sig_table.setStyle(TableStyle([
                ('TEXTCOLOR', (0,0), (-1,-1), colors.HexColor('#1b1b1e')),
                ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
                ('FONTSIZE', (0,0), (-1,-1), 9),
                ('VALIGN', (0,0), (-1,-1), 'TOP'),
                ('BOTTOMPADDING', (0,0), (-1,-1), 4),
            ]))
            story.append(sig_table)

            doc_pdf.build(story)

            if db and contract:
                contract.pdf_path = pdf_path
                await db.commit()
            return pdf_path

        except Exception as fallback_err:
            raise RuntimeError(f"Both LibreOffice and ReportLab compilation failed. Details: {str(fallback_err)}")

    async def compute_and_store_hash(self, contract_id: uuid.UUID, db: AsyncSession) -> str:
        """
        Reads the compiled PDF file, computes the SHA-256 integrity hash,
        stores it in the database for the given Contract, and returns the hex digest.
        """
        query = select(Contract).where(Contract.id == contract_id)
        result = await db.execute(query)
        contract = result.scalar_one_or_none()
        if not contract:
            raise ObjectNotFoundError(f"Contract with id {contract_id} not found")

        pdf_path = contract.pdf_path
        if not pdf_path or not os.path.exists(pdf_path):
            # Try to compile if missing
            pdf_path = await self.compile_to_pdf(contract_id, db)

        # Compute SHA-256 hash
        sha256 = hashlib.sha256()
        with open(pdf_path, "rb") as f:
            for byte_block in iter(lambda: f.read(4096), b""):
                sha256.update(byte_block)
        
        file_hash = sha256.hexdigest()
        
        contract.sha256_hash = file_hash
        await db.commit()

        return file_hash
