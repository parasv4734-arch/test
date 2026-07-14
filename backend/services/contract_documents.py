import os
import re
import uuid
import difflib
import logging
from datetime import datetime
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

# ReportLab imports
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.pdfgen import canvas

# Docx imports
import docx
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement

from models.contracts import Contract, ContractVersion

logger = logging.getLogger("lexdocx.services.contract_documents")

class NumberedCanvas(canvas.Canvas):
    """Custom canvas to dynamically compute and draw headers/footers with total page count."""
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        # Page 1 is the cover page. Draw Cover details.
        if self._pageNumber == 1:
            self.saveState()
            self.setFont('Helvetica', 10)
            self.setFillColor(colors.HexColor('#031635'))
            # Get variables set on the canvas
            cover_date = getattr(self, 'cover_date', '_________________')
            contract_number = getattr(self, 'contract_number', 'CTR/PENDING')
            self.drawString(54, 50, f"Date: {cover_date}")
            self.drawRightString(self._pagesize[0] - 54, 50, f"Contract No: {contract_number}")
            self.restoreState()
            return

        self.saveState()
        contract_title = getattr(self, 'contract_title', 'Legal Agreement')
        contract_number = getattr(self, 'contract_number', 'CTR/PENDING')

        # Draw Header
        self.setFont('Helvetica-Bold', 8)
        self.setFillColor(colors.HexColor('#75777f'))
        self.drawString(54, self._pagesize[1] - 40, contract_title[:50])
        self.drawRightString(self._pagesize[0] - 54, self._pagesize[1] - 40, f"Contract No: {contract_number}")
        # Header Line
        self.setStrokeColor(colors.HexColor('#e4e2e5'))
        self.setLineWidth(0.5)
        self.line(54, self._pagesize[1] - 45, self._pagesize[0] - 54, self._pagesize[1] - 45)

        # Draw Footer
        self.setFont('Helvetica', 8)
        self.setFillColor(colors.HexColor('#75777f'))
        self.drawString(54, 40, "Confidential")
        self.drawCentredString(self._pagesize[0] / 2.0, 40, contract_number)
        self.drawRightString(self._pagesize[0] - 54, 40, f"Page {self._pageNumber} of {page_count}")
        # Footer Line
        self.line(54, 50, self._pagesize[0] - 54, 50)
        self.restoreState()


def convert_md_to_html(text: str) -> str:
    """Converts markdown bold, italic, and placeholders to HTML-like ReportLab tags."""
    if not text:
        return ""
    # Underlined blank spaces for variable placeholders
    html = re.sub(r'\{\{[A-Za-z0-9_]+\}\}', '<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u>', text)
    # Bold **text**
    html = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', html)
    # Italic *text*
    html = re.sub(r'\*(.*?)\*', r'<i>\1</i>', html)
    return html


def parse_markdown_to_story(md_text: str, story: list, styles, body_style, h1_style, h2_style):
    """Parses markdown block by block and adds corresponding Flowables to the story."""
    lines = md_text.split("\n")
    for line in lines:
        line_strip = line.strip()
        if not line_strip:
            story.append(Spacer(1, 8))
            continue

        if line_strip.startswith("# "):
            text = line_strip[2:]
            story.append(Paragraph(f"<u>{convert_md_to_html(text)}</u>", h1_style))
            story.append(Spacer(1, 6))
        elif line_strip.startswith("## "):
            text = line_strip[3:]
            story.append(Paragraph(convert_md_to_html(text), h2_style))
            story.append(Spacer(1, 4))
        elif line_strip.startswith("### "):
            text = line_strip[4:]
            story.append(Paragraph(convert_md_to_html(text), h2_style))
            story.append(Spacer(1, 4))
        elif line_strip.startswith("- ") or line_strip.startswith("* "):
            text = line_strip[2:]
            bullet_style = ParagraphStyle(
                'Bullet',
                parent=body_style,
                leftIndent=20,
                firstLineIndent=-10
            )
            story.append(Paragraph(f"&bull; {convert_md_to_html(text)}", bullet_style))
        elif re.match(r'^\d+\.\s+', line_strip):
            match = re.match(r'^(\d+\.)\s+(.*)', line_strip)
            num = match.group(1)
            text = match.group(2)
            num_style = ParagraphStyle(
                'Num',
                parent=body_style,
                leftIndent=20,
                firstLineIndent=-10
            )
            story.append(Paragraph(f"{num} {convert_md_to_html(text)}", num_style))
        else:
            story.append(Paragraph(convert_md_to_html(line_strip), body_style))


async def generate_contract_pdf(contract_id: uuid.UUID, db: AsyncSession) -> str:
    """Generates a professional contract PDF using ReportLab."""
    query = select(Contract).where(Contract.id == contract_id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    media_dir = os.path.join("media", "contracts", str(contract_id))
    os.makedirs(media_dir, exist_ok=True)
    pdf_filename = f"contract_v{contract.version_number}.pdf"
    pdf_path = os.path.join(media_dir, pdf_filename)

    doc_pdf = SimpleDocTemplate(
        pdf_path,
        pagesize=A4,
        rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
    )

    story = []
    styles = getSampleStyleSheet()

    # Define custom styles
    title_style = ParagraphStyle(
        'CoverTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=30,
        textColor=colors.HexColor('#031635'),
        alignment=1,  # Centered
        spaceAfter=15
    )
    center_text_style = ParagraphStyle(
        'CoverCenter',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        textColor=colors.HexColor('#bd8a12'),
        alignment=1,  # Centered
        spaceAfter=15
    )
    party_text_style = ParagraphStyle(
        'CoverParty',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=11,
        leading=16,
        textColor=colors.HexColor('#1b1b1e'),
        alignment=1,  # Centered
        spaceAfter=10
    )
    body_style = ParagraphStyle(
        'BodyJustified',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        spaceAfter=6,
        alignment=4  # Justified
    )
    h1_style = ParagraphStyle(
        'SectionH1',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=16,
        spaceBefore=14,
        spaceAfter=6,
        textColor=colors.HexColor('#031635')
    )
    h2_style = ParagraphStyle(
        'SectionH2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        spaceBefore=10,
        spaceAfter=4,
        textColor=colors.HexColor('#031635')
    )

    # ─── PAGE 1: COVER PAGE ───
    # Firm letterhead (simulate text-based letterhead)
    letterhead_title = ParagraphStyle(
        'LetterheadTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        textColor=colors.HexColor('#031635'),
        alignment=1,
        spaceAfter=2
    )
    letterhead_sub = ParagraphStyle(
        'LetterheadSub',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=8,
        textColor=colors.HexColor('#75777f'),
        alignment=1,
        spaceAfter=30
    )
    story.append(Paragraph("LEXDOCX LEGAL PARTNERS &amp; ASSOCIATES", letterhead_title))
    story.append(Paragraph("Enterprise Practice Management &amp; Legal Counsel", letterhead_sub))
    story.append(Spacer(1, 50))

    # Contract Type/Category
    category_formatted = " ".join(re.findall(r'[A-Z][a-z]*', contract.category.value))
    story.append(Paragraph(category_formatted.upper(), title_style))
    story.append(Spacer(1, 40))

    # Parties details
    story.append(Paragraph("BETWEEN", center_text_style))
    story.append(Spacer(1, 10))

    party_a = contract.parties[0] if len(contract.parties) > 0 else {"name": "Party A", "entity_type": "Individual"}
    party_b = contract.parties[1] if len(contract.parties) > 1 else {"name": "Party B", "entity_type": "Individual"}

    party_a_desc = f"<b>{party_a['name']}</b><br/>({party_a.get('entity_type', 'Company')}, Role: {party_a.get('role', 'Discloser')})"
    story.append(Paragraph(party_a_desc, party_text_style))
    story.append(Spacer(1, 20))

    story.append(Paragraph("AND", center_text_style))
    story.append(Spacer(1, 20))

    party_b_desc = f"<b>{party_b['name']}</b><br/>({party_b.get('entity_type', 'Company')}, Role: {party_b.get('role', 'Recipient')})"
    story.append(Paragraph(party_b_desc, party_text_style))

    story.append(PageBreak())

    # ─── BODY PAGES ───
    parse_markdown_to_story(contract.body_markdown, story, styles, body_style, h1_style, h2_style)
    story.append(Spacer(1, 20))

    # ─── SIGNATURE PAGE ───
    story.append(Paragraph("<b>IN WITNESS WHEREOF</b> the parties have executed this Agreement as of the date first written above.", body_style))
    story.append(Spacer(1, 15))

    # Compile parties into side-by-side signature block table
    sig_cell_style = ParagraphStyle(
        'SigCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13
    )

    cells = []
    # Party A
    cell_a = []
    if party_a.get("entity_type") in ["Company", "LLP", "Partnership"]:
        cell_a.append(f"<b>For and on behalf of {party_a['name']}:</b><br/><br/>")
    else:
        cell_a.append(f"<b>{party_a['name']}:</b><br/><br/>")
    cell_a.append("Signed by: _______________________<br/>")
    cell_a.append(f"Name: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{party_a.get('authorized_signatory') or '_______________________'}<br/>")
    cell_a.append(f"Title: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{party_a.get('signatory_designation') or '_______________________'}<br/>")
    cell_a.append("Date: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;_______________________")
    cells.append(Paragraph("".join(cell_a), sig_cell_style))

    # Party B
    cell_b = []
    if party_b.get("entity_type") in ["Company", "LLP", "Partnership"]:
        cell_b.append(f"<b>For and on behalf of {party_b['name']}:</b><br/><br/>")
    else:
        cell_b.append(f"<b>{party_b['name']}:</b><br/><br/>")
    cell_b.append("Signed by: _______________________<br/>")
    cell_b.append(f"Name: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{party_b.get('authorized_signatory') or '_______________________'}<br/>")
    cell_b.append(f"Title: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{party_b.get('signatory_designation') or '_______________________'}<br/>")
    cell_b.append("Date: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;_______________________")
    cells.append(Paragraph("".join(cell_b), sig_cell_style))

    sig_table = Table([cells], colWidths=[240, 240])
    sig_table.setStyle(TableStyle([
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('BOTTOMPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(sig_table)

    # Dynamic canvas maker to inject contract context variables
    eff_date = contract.effective_date.strftime('%d %B %Y') if contract.effective_date else '_________________'
    def make_canvas(*args, **kwargs):
        c = NumberedCanvas(*args, **kwargs)
        c.cover_date = eff_date
        c.contract_number = contract.contract_number
        c.contract_title = contract.title
        return c

    doc_pdf.build(story, canvasmaker=make_canvas)
    return pdf_path


async def generate_contract_docx(contract_id: uuid.UUID, db: AsyncSession) -> str:
    """Generates a styled Microsoft Word .docx file with track revisions enabled."""
    query = select(Contract).where(Contract.id == contract_id)
    res = await db.execute(query)
    contract = res.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    media_dir = os.path.join("media", "contracts", str(contract_id))
    os.makedirs(media_dir, exist_ok=True)
    docx_filename = f"contract_v{contract.version_number}.docx"
    docx_path = os.path.join(media_dir, docx_filename)

    doc = docx.Document()

    # Normal Style settings
    style_normal = doc.styles['Normal']
    style_normal.font.name = 'Arial'
    style_normal.font.size = Pt(10)
    style_normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    # Add a track changes enabled notice
    notice = doc.add_paragraph()
    run = notice.add_run("[SYSTEM: CO-DRAFTING TRACK REVISIONS ACTIVE]")
    run.font.bold = True
    run.font.size = Pt(8)
    run.font.color.rgb = RGBColor(117, 119, 127)

    # Add Main Title
    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_run = title_p.add_run(contract.title.upper())
    title_run.font.bold = True
    title_run.font.size = Pt(16)
    title_run.font.color.rgb = RGBColor(3, 22, 53)

    # Add Body Paragraphs
    lines = contract.body_markdown.split("\n")
    for line in lines:
        line_strip = line.strip()
        if not line_strip:
            continue

        if line_strip.startswith("# "):
            text = line_strip[2:]
            p = doc.add_paragraph()
            run = p.add_run(text)
            run.font.bold = True
            run.font.size = Pt(12)
            run.font.underline = True
            run.font.color.rgb = RGBColor(3, 22, 53)
            p.paragraph_format.space_before = Pt(14)
            p.paragraph_format.space_after = Pt(6)
        elif line_strip.startswith("## ") or line_strip.startswith("### "):
            text = line_strip.replace("## ", "").replace("### ", "")
            p = doc.add_paragraph()
            run = p.add_run(text)
            run.font.bold = True
            run.font.size = Pt(11)
            run.font.color.rgb = RGBColor(3, 22, 53)
            p.paragraph_format.space_before = Pt(10)
            p.paragraph_format.space_after = Pt(4)
        elif line_strip.startswith("- ") or line_strip.startswith("* "):
            text = line_strip[2:]
            p = doc.add_paragraph(style='List Bullet')
            # Render bold/italic within line if present
            # For simplicity, render raw or simple replacements
            text_clean = text.replace("**", "").replace("*", "")
            p.add_run(text_clean)
        else:
            p = doc.add_paragraph()
            text_clean = line_strip.replace("**", "").replace("*", "")
            p.add_run(text_clean)
            p.paragraph_format.space_after = Pt(6)

    # Add Signature block
    doc.add_paragraph().paragraph_format.space_before = Pt(20)
    sig_p = doc.add_paragraph()
    sig_run = sig_p.add_run("IN WITNESS WHEREOF the parties have executed this Agreement as of the date first written above.")
    sig_run.font.italic = True

    # Enable Track Changes (Revision Tracking) in Word document settings
    try:
        settings = doc.settings._element
        track_changes = OxmlElement('w:trackRevisions')
        settings.append(track_changes)
    except Exception as track_err:
        logger.warning(f"Failed to enable track changes XML: {track_err}")

    doc.save(docx_path)
    return docx_path


async def generate_redline_pdf(
    contract_id: uuid.UUID,
    version_a: int,
    version_b: int,
    db: AsyncSession
) -> str:
    """Generates a comparison PDF showing deleted text in red strikethrough and added in green underline."""
    # Load version A
    qa = select(ContractVersion).where(
        ContractVersion.contract_id == contract_id,
        ContractVersion.version_number == version_a
    )
    res_a = await db.execute(qa)
    ver_a = res_a.scalar_one_or_none()

    # Load version B
    qb = select(ContractVersion).where(
        ContractVersion.contract_id == contract_id,
        ContractVersion.version_number == version_b
    )
    res_b = await db.execute(qb)
    ver_b = res_b.scalar_one_or_none()

    # Fallback to contract current if versions not found
    q_contract = select(Contract).where(Contract.id == contract_id)
    res_c = await db.execute(q_contract)
    contract = res_c.scalar_one_or_none()
    if not contract:
        raise ValueError("Contract not found")

    text_a = ver_a.body_markdown if ver_a else contract.body_markdown
    text_b = ver_b.body_markdown if ver_b else contract.body_markdown

    # Word-level comparison using difflib
    words_a = text_a.split()
    words_b = text_b.split()

    matcher = difflib.SequenceMatcher(None, words_a, words_b)
    redline_words = []

    for op, i1, i2, j1, j2 in matcher.get_opcodes():
        if op == 'equal':
            redline_words.append(" ".join(words_a[i1:i2]))
        elif op == 'replace':
            # Red strikethrough for deleted text
            deleted = " ".join(words_a[i1:i2])
            redline_words.append(f'<font color="red"><strike>{deleted}</strike></font>')
            # Green underline for added text
            added = " ".join(words_b[j1:j2])
            redline_words.append(f'<font color="green"><u>{added}</u></font>')
        elif op == 'delete':
            deleted = " ".join(words_a[i1:i2])
            redline_words.append(f'<font color="red"><strike>{deleted}</strike></font>')
        elif op == 'insert':
            added = " ".join(words_b[j1:j2])
            redline_words.append(f'<font color="green"><u>{added}</u></font>')

    redline_markdown = " ".join(redline_words)

    # Compile reportlab PDF
    media_dir = os.path.join("media", "contracts", str(contract_id))
    os.makedirs(media_dir, exist_ok=True)
    pdf_filename = f"redline_v{version_a}_vs_v{version_b}.pdf"
    pdf_path = os.path.join(media_dir, pdf_filename)

    doc_pdf = SimpleDocTemplate(
        pdf_path,
        pagesize=A4,
        rightMargin=54, leftMargin=54, topMargin=54, bottomMargin=54
    )

    story = []
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        'RedlineTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=18,
        textColor=colors.HexColor('#751313'),
        alignment=1,
        spaceAfter=15
    )
    body_style = ParagraphStyle(
        'RedlineBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=15,
        spaceAfter=10,
        alignment=4
    )

    story.append(Paragraph(f"CONTRACT COMPARISON REDLINE", title_style))
    story.append(Paragraph(f"Comparing Version {version_a} vs Version {version_b} (Red Strikethrough = Deleted, Green Underline = Added)", ParagraphStyle('InfoStyle', parent=styles['Normal'], fontName='Helvetica-Oblique', fontSize=9, textColor=colors.HexColor('#75777f'), alignment=1, spaceAfter=20)))

    # Process and add redline content
    story.append(Paragraph(redline_markdown, body_style))

    # Numbered canvas for headers/footers
    def make_canvas(*args, **kwargs):
        c = NumberedCanvas(*args, **kwargs)
        c.cover_date = datetime.utcnow().strftime('%d %B %Y')
        c.contract_number = f"{contract.contract_number} (REDLINE)"
        c.contract_title = f"Redline comparison v{version_a} vs v{version_b}"
        return c

    doc_pdf.build(story, canvasmaker=make_canvas)
    return pdf_path
