import os
import re
import uuid
import hashlib
import subprocess
from datetime import datetime
from html.parser import HTMLParser
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

# Pinned/standard libraries for document manipulation
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

from models.clm import Contract, ContractTemplate
from core.exceptions import ObjectNotFoundError


class DocxHTMLParser(HTMLParser):
    def __init__(self, doc):
        super().__init__()
        self.doc = doc
        self.current_paragraph = None
        self.active_styles = [] # List of tuples (tag, style_dict)
        self.alignment = None
        self.heading_level = None

    def handle_starttag(self, tag, attrs):
        attr_dict = dict(attrs)
        tag_lower = tag.lower()
        
        # Block elements: create paragraph
        if tag_lower in ['p', 'h1', 'h2', 'h3', 'div']:
            self.alignment = WD_ALIGN_PARAGRAPH.LEFT
            self.heading_level = None
            
            # Parse style for text-alignment
            style = attr_dict.get('style', '')
            if 'text-align: center' in style or 'text-align:center' in style:
                self.alignment = WD_ALIGN_PARAGRAPH.CENTER
            elif 'text-align: right' in style or 'text-align:right' in style:
                self.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            elif 'text-align: justify' in style or 'text-align:justify' in style:
                self.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                
            if tag_lower == 'h1':
                self.current_paragraph = self.doc.add_paragraph()
                self.heading_level = 1
            elif tag_lower == 'h2':
                self.current_paragraph = self.doc.add_paragraph()
                self.heading_level = 2
            elif tag_lower == 'h3':
                self.current_paragraph = self.doc.add_paragraph()
                self.heading_level = 3
            else:
                self.current_paragraph = self.doc.add_paragraph()
                
            self.current_paragraph.alignment = self.alignment
            
        # Inline elements: push styles
        current_style = {
            'bold': False,
            'italic': False,
            'underline': False,
            'font_name': None,
            'font_size': None,
            'font_color': None
        }
        
        if tag_lower in ['strong', 'b']:
            current_style['bold'] = True
        elif tag_lower in ['em', 'i']:
            current_style['italic'] = True
        elif tag_lower in ['u']:
            current_style['underline'] = True
        elif tag_lower in ['span', 'font']:
            # Parse inline styles
            style_str = attr_dict.get('style', '')
            if style_str:
                font_family_match = re.search(r'font-family:\s*([^;]+)', style_str, re.IGNORECASE)
                if font_family_match:
                    current_style['font_name'] = font_family_match.group(1).strip().replace("'", "").replace('"', '')
                
                font_size_match = re.search(r'font-size:\s*([^;]+)', style_str, re.IGNORECASE)
                if font_size_match:
                    size_val = font_size_match.group(1).strip()
                    pt_match = re.search(r'(\d+(?:\.\d+)?)', size_val)
                    if pt_match:
                        pt_val = float(pt_match.group(1))
                        if 'px' in size_val:
                            current_style['font_size'] = pt_val * 0.75
                        else:
                            current_style['font_size'] = pt_val
                            
                color_match = re.search(r'color:\s*#?([0-9a-fA-F]{6})', style_str, re.IGNORECASE)
                if color_match:
                    current_style['font_color'] = color_match.group(1)
                    
        self.active_styles.append((tag_lower, current_style))

    def handle_endtag(self, tag):
        tag_lower = tag.lower()
        # Remove tag and its styles from active styles
        for i in range(len(self.active_styles) - 1, -1, -1):
            if self.active_styles[i][0] == tag_lower:
                self.active_styles.pop(i)
                break
        
        if tag_lower in ['p', 'h1', 'h2', 'h3', 'div']:
            self.current_paragraph = None

    def handle_data(self, data):
        if not self.current_paragraph:
            self.current_paragraph = self.doc.add_paragraph()
            
        clean_data = data.strip('\r\n')
        if not clean_data:
            if data == ' ':
                clean_data = ' '
            else:
                return

        # Replace standard HTML entities manually for data compatibility
        data = data.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
        run = self.current_paragraph.add_run(data)
        
        # Apply accumulated formatting styles
        is_bold = False
        is_italic = False
        is_underline = False
        font_name = None
        font_size = None
        font_color = None
        
        # Apply defaults for headings
        if self.heading_level == 1:
            is_bold = True
            font_size = 16
            font_color = "031635"
        elif self.heading_level == 2:
            is_bold = True
            font_size = 14
            font_color = "031635"
        elif self.heading_level == 3:
            is_bold = True
            font_size = 12
            font_color = "031635"
            
        for tag, style in self.active_styles:
            if style.get('bold'): is_bold = True
            if style.get('italic'): is_italic = True
            if style.get('underline'): is_underline = True
            if style.get('font_name'): font_name = style['font_name']
            if style.get('font_size'): font_size = style['font_size']
            if style.get('font_color'): font_color = style['font_color']
            
        run.bold = is_bold
        run.italic = is_italic
        run.underline = is_underline
        if font_name:
            run.font.name = font_name
        if font_size:
            run.font.size = Pt(font_size)
        if font_color:
            hex_color = font_color.replace("#", "")
            if len(hex_color) == 6:
                r = int(hex_color[0:2], 16)
                g = int(hex_color[2:4], 16)
                b = int(hex_color[4:6], 16)
                run.font.color.rgb = RGBColor(r, g, b)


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

        template = None
        if contract.template_id:
            template_query = select(ContractTemplate).where(ContractTemplate.id == contract.template_id)
            template_result = await db.execute(template_query)
            template = template_result.scalar_one_or_none()
            if not template:
                raise ObjectNotFoundError(f"Contract Template with id {contract.template_id} not found")

        # 2. Compile Template with Jinja2
        from jinja2 import Template
        body_template_str = filled_variables.get("_template_body_override") or (template.body_template if template else "")
        jinja_template = Template(body_template_str)
        compiled_text = jinja_template.render(**filled_variables)
        if filled_variables.get("_appended_clause_texts"):
            compiled_text += filled_variables["_appended_clause_texts"]

        # 3. Create formatted .docx using python-docx
        doc = docx.Document()
        
        # Style Definitions
        styles = doc.styles
        normal_style = styles['Normal']
        normal_style.font.name = 'Arial'
        normal_style.font.size = Pt(11)

        # Resolve letterhead path
        services_dir = os.path.dirname(os.path.abspath(__file__))
        backend_dir = os.path.dirname(services_dir)
        workspace_root = os.path.dirname(backend_dir)
        letterhead_path = os.path.join(workspace_root, "public", "uploads", "letterhead.png")

        if os.path.exists(letterhead_path):
            header_para = doc.add_paragraph()
            header_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
            try:
                run_img = header_para.add_run()
                run_img.add_picture(letterhead_path, width=Inches(2.5))
            except Exception as e:
                print(f"[DocAssembly] Image insertion failed: {str(e)}")
                run_logo = header_para.add_run("LEXDOCX ENTERPRISE LEGAL ARCHITECTURE\n[ LOGO IMAGE LOAD ERROR ]\n")
                run_logo.bold = True
                run_logo.font.size = Pt(12)
            
            run_date = header_para.add_run(f"\nDate Generated: {datetime.utcnow().strftime('%B %d, %Y')}\n")
            run_date.font.size = Pt(9)
        else:
            # Letterhead Default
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

        # Check if compiled_text contains HTML tags
        has_html = '<' in compiled_text and '>' in compiled_text
        if not has_html:
            # Convert plain text to HTML paragraphs/headings
            html_parts = []
            for line in compiled_text.split('\n'):
                line_str = line.strip()
                if not line_str:
                    continue
                is_header = line_str.startswith("SECTION") or line_str.startswith("ARTICLE") or (len(line_str) < 60 and line_str.endswith(":"))
                if is_header:
                    html_parts.append(f"<h3>{line_str}</h3>")
                else:
                    html_parts.append(f"<p>{line_str}</p>")
            compiled_text = "".join(html_parts)

        # Parse and populate document using DocxHTMLParser
        html_parser = DocxHTMLParser(doc)
        html_parser.feed(compiled_text)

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
            backend_dir = os.path.dirname(services_dir)
            workspace_root = os.path.dirname(backend_dir)
            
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

            # Check if custom letterhead exists
            services_dir = os.path.dirname(os.path.abspath(__file__))
            backend_dir = os.path.dirname(services_dir)
            workspace_root = os.path.dirname(backend_dir)
            letterhead_path = os.path.join(workspace_root, "public", "uploads", "letterhead.png")

            if os.path.exists(letterhead_path):
                img_flowable = Image(letterhead_path, width=150, height=50)
                img_flowable.hAlign = 'CENTER'
                story.append(img_flowable)
                story.append(Spacer(1, 10))
                
                # Render centered Date Compiled
                date_style = ParagraphStyle(
                    'DocDateCentered',
                    parent=body_style,
                    alignment=1  # Centered
                )
                story.append(Paragraph(f"Date Compiled: {datetime.utcnow().strftime('%B %d, %Y')}", date_style))
            else:
                story.append(Paragraph("<b>LEXDOCX ENTERPRISE LEGAL ARCHITECTURE</b>", title_style))
                story.append(Paragraph("<i>FIRM LETTERHEAD & LEGAL PRECEDE (REPORTLAB FALLBACK)</i>", body_style))
                story.append(Paragraph(f"Date Compiled: {datetime.utcnow().strftime('%B %d, %Y')}", body_style))
            
            story.append(Spacer(1, 10))
            
            # Divider line (centered)
            line_style = ParagraphStyle(
                'DocLineCentered',
                parent=body_style,
                alignment=1,  # Centered
                textColor=colors.HexColor('#bd8a12')
            )
            story.append(Paragraph("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━", line_style))
            story.append(Spacer(1, 15))

            # Read and construct ReportLab paragraphs from docx runs
            doc = docx.Document(docx_path)
            for p in doc.paragraphs:
                para_text = p.text.strip()
                if not para_text:
                    continue
                
                # Skip original docx header lines as we just built a reportlab header
                if para_text.startswith("LEXDOCX") or para_text.startswith("Date Generated") or para_text.startswith("━") or para_text.startswith("Date Compiled") or "FIRM LETTERHEAD" in para_text:
                    continue
                
                para_markup = ""
                for run in p.runs:
                    run_text = run.text
                    if not run_text:
                        continue
                    
                    # Escape XML special characters
                    run_text = run_text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
                    
                    open_tags = ""
                    close_tags = ""
                    
                    if run.bold:
                        open_tags += "<b>"
                        close_tags = "</b>" + close_tags
                    if run.italic:
                        open_tags += "<i>"
                        close_tags = "</i>" + close_tags
                    if run.underline:
                        open_tags += "<u>"
                        close_tags = "</u>" + close_tags
                        
                    font_color = None
                    if run.font.color and run.font.color.rgb:
                        font_color = f"#{run.font.color.rgb}"
                        
                    font_size = None
                    if run.font.size:
                        font_size = run.font.size.pt
                        
                    font_face = run.font.name
                    
                    if font_color or font_size or font_face:
                        font_attrs = []
                        if font_color:
                            font_attrs.append(f'color="{font_color}"')
                        if font_size:
                            font_attrs.append(f'size="{min(font_size, 24)}"')
                        if font_face:
                            face_lower = font_face.lower()
                            if 'times' in face_lower or 'georgia' in face_lower:
                                font_attrs.append('face="Times-Roman"')
                            elif 'courier' in face_lower:
                                font_attrs.append('face="Courier"')
                            else:
                                font_attrs.append('face="Helvetica"')
                        
                        open_tags += f'<font {" ".join(font_attrs)}>'
                        close_tags = "</font>" + close_tags
                        
                    para_markup += f"{open_tags}{run_text}{close_tags}"

                alignment = 0  # Default Left
                if p.alignment == WD_ALIGN_PARAGRAPH.CENTER:
                    alignment = 1
                elif p.alignment == WD_ALIGN_PARAGRAPH.RIGHT:
                    alignment = 2
                elif p.alignment == WD_ALIGN_PARAGRAPH.JUSTIFY:
                    alignment = 4
                
                is_header = para_text.isupper() or para_text.startswith("SECTION") or para_text.startswith("ARTICLE")
                p_style = ParagraphStyle(
                    f'PStyle_{uuid.uuid4().hex[:6]}',
                    parent=header_style if is_header else body_style,
                    alignment=alignment
                )
                
                story.append(Paragraph(para_markup, p_style))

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
