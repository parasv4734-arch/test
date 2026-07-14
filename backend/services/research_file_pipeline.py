import os
import re
import uuid
import unicodedata
import shutil
import logging
from typing import List
from datetime import datetime

import docx
try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None
from PIL import Image, ImageFilter
import pytesseract
from pytesseract import Output
import ftfy
from langdetect import detect, LangDetectException

from sqlalchemy import select
from models.legal_research import (
    ResearchDocument, DocumentChunk, ProcessingStatus, DocumentFormat
)

logger = logging.getLogger("lexdocx.research_file_pipeline")

# Try to resolve Tesseract OCR path on Windows
tesseract_possible_paths = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    r"C:\Users\91958\AppData\Local\Programs\Tesseract-OCR\tesseract.exe",
    r"C:\Users\91958\AppData\Local\Tesseract-OCR\tesseract.exe",
]
tesseract_found = shutil.which("tesseract")
if tesseract_found:
    pytesseract.pytesseract.tesseract_cmd = tesseract_found
else:
    for p in tesseract_possible_paths:
        if os.path.exists(p):
            pytesseract.pytesseract.tesseract_cmd = p
            break


class ResearchFilePipeline:

    @staticmethod
    def detect_format(file_path: str) -> str:
        """Read first 8 bytes (magic bytes) to detect format."""
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"File not found: {file_path}")
            
        with open(file_path, "rb") as f:
            magic = f.read(8)
            
        if magic.startswith(b'%PDF'):
            return "PDF"
        elif magic.startswith(b'PK\x03\x04'):
            return "DOCX"
        else:
            return "TXT"

    @staticmethod
    def is_text_comprehensible(text: str, page_count: int) -> bool:
        """
        Verifies if extracted text is comprehensible:
        comprehensible if: avg words per page > 20 AND ratio of readable chars to total > 0.85
        """
        if not text or not text.strip():
            return False
            
        words = text.split()
        avg_words = len(words) / max(page_count, 1)
        if avg_words <= 20:
            return False
            
        total_chars = len(text)
        if total_chars == 0:
            return False
            
        readable_chars = sum(1 for c in text if c.isprintable() or c in "\n\r\t")
        ratio = readable_chars / total_chars
        return ratio > 0.85

    @classmethod
    async def extract_text(cls, file_path: str, doc: ResearchDocument, db) -> str:
        """Extracts text based on document format, handles scanned PDFs via OCR."""
        fmt = doc.original_format.value if hasattr(doc.original_format, 'value') else str(doc.original_format)

        if fmt == "DOCX":
            doc_obj = docx.Document(file_path)
            output_parts = []
            
            # Iterate in order over paragraphs and tables
            for child in doc_obj.element.body:
                if child.tag.endswith('p'):
                    p = docx.text.paragraph.Paragraph(child, doc_obj)
                    p_text = p.text.strip()
                    if p_text:
                        style_name = p.style.name if p.style else ""
                        if style_name.startswith("Heading"):
                            try:
                                # extract heading level e.g. Heading 1 -> level 1
                                match = re.search(r'\d+', style_name)
                                level = int(match.group()) if match else 1
                                prefix = "#" * (level + 1) + " "
                            except Exception:
                                prefix = "## "
                            output_parts.append(f"{prefix}{p_text}")
                        else:
                            output_parts.append(p_text)
                            
                elif child.tag.endswith('tbl'):
                    t = docx.table.Table(child, doc_obj)
                    table_md = []
                    for r_idx, row in enumerate(t.rows):
                        row_cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
                        table_md.append("| " + " | ".join(row_cells) + " |")
                        if r_idx == 0:
                            table_md.append("| " + " | ".join(["---"] * len(row_cells)) + " |")
                    output_parts.append("\n".join(table_md))
                    
            return "\n\n".join(output_parts)

        elif fmt == "PDF":
            if fitz is None:
                raise ImportError("PyMuPDF (fitz) is not installed or failed to load. Please wait for installation to complete.")
            # Try digital PDF extraction first
            pdf_doc = fitz.open(file_path)
            pages_text = []
            page_count = len(pdf_doc)
            
            for page_num in range(page_count):
                page = pdf_doc.load_page(page_num)
                text = page.get_text("text")
                if len(text.strip()) > 50:
                    pages_text.append(f"\n\n[PAGE {page_num+1}]\n{text}")
                    
            full_text = "".join(pages_text)
            
            # Check if digital text is comprehensible
            if cls.is_text_comprehensible(full_text, page_count):
                pdf_doc.close()
                return full_text
                
            # If not comprehensible, fall back to OCR Branch
            logger.info(f"Digital text for document {doc.id} not comprehensible. Initiating OCR branch.")
            doc.processing_status = ProcessingStatus.OCR_Processing
            await db.commit()
            
            ocr_pages_text = []
            page_confidences = []
            
            for page_num in range(page_count):
                page = pdf_doc.load_page(page_num)
                # Render page to 300 DPI pixmap
                pix = page.get_pixmap(dpi=300)
                # Convert to PIL Image
                img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                
                # Pre-processing with Pillow:
                # 1. Grayscale
                img_gray = img.convert('L')
                # 2. Threshold
                img_thresh = img_gray.point(lambda x: 0 if x < 128 else 255)
                # 3. Median filter
                img_processed = img_thresh.filter(ImageFilter.MedianFilter(size=3))
                
                # Run PyTesseract OCR
                try:
                    text = pytesseract.image_to_string(
                        img_processed,
                        lang="eng",
                        config="--psm 6 --oem 3"
                    )
                    
                    # Compute mean of confidence values > 0
                    data = pytesseract.image_to_data(img_processed, output_type=Output.DICT)
                    conf_vals = [float(c) for c in data['conf'] if c is not None and float(c) > 0]
                    mean_conf = sum(conf_vals) / len(conf_vals) if conf_vals else 0.0
                    
                    page_confidences.append(mean_conf)
                    ocr_pages_text.append(f"\n\n[PAGE {page_num+1}]\n{text}")
                except Exception as ocr_err:
                    logger.error(f"OCR failed for page {page_num+1}: {str(ocr_err)}")
                    ocr_pages_text.append(f"\n\n[PAGE {page_num+1}]\n[OCR ERROR: Failed to extract text from page]")
                    page_confidences.append(0.0)
                    
            pdf_doc.close()
            
            # Compute overall score
            overall_confidence = (sum(page_confidences) / len(page_confidences)) / 100.0 if page_confidences else 0.0
            doc.ocr_used = True
            doc.ocr_confidence_score = overall_confidence
            
            full_ocr_text = "".join(ocr_pages_text)
            if overall_confidence < 0.60:
                warning_msg = f"\n\n[OCR WARNING: Low confidence scan ({overall_confidence:.0%}). Manual review recommended before relying on this text.]"
                full_ocr_text += warning_msg
                
            return full_ocr_text

        else:  # TXT format
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                return f.read()

    @staticmethod
    def clean_markdown(raw_text: str) -> str:
        """Apply the 9 cleaning rules in order."""
        # 1. Fix encoding artifacts with ftfy
        text = ftfy.fix_text(raw_text)
        
        # 2. Normalize unicode: NFKC
        text = unicodedata.normalize("NFKC", text)
        
        # 3. Remove page header/footer artifacts
        text = re.sub(r'Page \d+ of \d+', '', text)
        # Lone page numbers
        text = re.compile(r'^\s*\d+\s*$', re.MULTILINE).sub('', text)
        # - \d+ -
        text = re.sub(r'-\s*\d+\s*-', '', text)
        # ___ and ===
        text = re.sub(r'_{3,}', '', text)
        text = re.sub(r'={3,}', '', text)
        
        # 4. Collapse 3+ consecutive newlines to double newline
        text = re.sub(r'\n{3,}', '\n\n', text)
        
        # 5. Remove null bytes and control characters (except \n \t)
        text = "".join(c for c in text if c == '\n' or c == '\t' or (ord(c) >= 32 and c != 0x7f))
        
        # 6. Fix broken hyphenated words across line breaks
        text = re.sub(r'(\w+)-\n(\w+)', r'\1\2', text)
        
        # 7. Detect and preserve legal section markers: Section 138, Article 21, Order VI Rule 1
        # wrap in bold: **Section 138**
        section_pattern = r'\b(Section\s+\d+[A-Z]?|Article\s+\d+|Order\s+[IVXLCDM\d]+\s+Rule\s+\d+)\b'
        def bold_section_repl(match):
            val = match.group(1)
            start = match.start()
            end = match.end()
            # Avoid wrapping if already wrapped in stars
            if start >= 2 and text[start-2:start] == '**' and end <= len(text)-2 and text[end:end+2] == '**':
                return val
            return f"**{val}**"
        text = re.sub(section_pattern, bold_section_repl, text)
        
        # 8. Normalize citation patterns: (YYYY) N SCC N
        text = re.sub(r'\((\d{4})\)\s+(\d+)\s+SCC\s+(\d+)', r'**(\1) \2 SCC \3**', text)
        
        return text

    @staticmethod
    async def split_into_chunks(text: str, document_id: uuid.UUID, db) -> List[DocumentChunk]:
        """Clause-aware chunking strategy."""
        CHUNK_SIZE = 1200
        OVERLAP = 150
        
        citation_regex = re.compile(
            r'\((\d{4})\)\s+(\d+)\s+SCC\s+(\d+)|'
            r'AIR\s+(\d{4})\s+(\w+)\s+(\d+)|'
            r'\[(\d{4})\]\s+(\d+)\s+SCR\s+(\d+)|'
            r'MANU/\w+/\d+/\d+'
        )
        
        # 1. Prepare logical segments
        raw_paragraphs = text.split("\n\n")
        segments = []
        
        for rp in raw_paragraphs:
            rp_strip = rp.strip()
            if not rp_strip:
                continue
                
            word_cnt = len(rp_strip.split())
            if word_cnt > CHUNK_SIZE:
                # If paragraph contains a citation pattern, keep it whole
                if citation_regex.search(rp_strip):
                    segments.append(rp_strip)
                else:
                    # Split on sentence boundary ('. ')
                    sentences = re.split(r'(?<=\.)\s+', rp_strip)
                    temp_sentence = ""
                    for s in sentences:
                        s_strip = s.strip()
                        if not s_strip:
                            continue
                        if len((temp_sentence + " " + s_strip).split()) <= CHUNK_SIZE:
                            temp_sentence = (temp_sentence + " " + s_strip).strip()
                        else:
                            if temp_sentence:
                                segments.append(temp_sentence)
                            temp_sentence = s_strip
                    if temp_sentence:
                        segments.append(temp_sentence)
            else:
                segments.append(rp_strip)
                
        # Track pages for each segment
        current_page = 1
        segment_pages = []
        for seg in segments:
            pages = [int(p) for p in re.findall(r'\[PAGE (\d+)\]', seg)]
            start_p = current_page
            if pages:
                current_page = pages[-1]
                end_p = current_page
            else:
                end_p = current_page
            segment_pages.append((start_p, end_p))
            
        # 2. Build chunks
        chunks_data = []
        current_group = []
        current_words = 0
        group_indices = []
        
        for idx, seg in enumerate(segments):
            seg_words = len(seg.split())
            
            # Never split between "WHEREAS" and the next clause
            # Force continue if segment contains "WHEREAS" (case-insensitive)
            force_continue = "WHEREAS" in seg.upper()
            
            if current_words + seg_words <= CHUNK_SIZE or force_continue:
                current_group.append(seg)
                current_words += seg_words
                group_indices.append(idx)
            else:
                if current_group:
                    chunk_text = "\n\n".join(current_group)
                    chunks_data.append((chunk_text, group_indices[0], group_indices[-1]))
                    
                    # Start new chunk with carry-over (last OVERLAP words)
                    carry_over_words = chunk_text.split()[-OVERLAP:]
                    carry_over_text = " ".join(carry_over_words)
                    
                    current_group = [carry_over_text, seg]
                    current_words = len(carry_over_words) + seg_words
                    group_indices = [idx]
                else:
                    chunks_data.append((seg, idx, idx))
                    current_group = []
                    current_words = 0
                    group_indices = []
                    
        if current_group:
            chunks_data.append(("\n\n".join(current_group), group_indices[0], group_indices[-1]))
            
        # 3. Create database DocumentChunk rows
        chunk_rows = []
        for chunk_idx, (chunk_content, start_idx, end_idx) in enumerate(chunks_data):
            p_start = segment_pages[start_idx][0]
            p_end = segment_pages[end_idx][1]
            
            chunk_row = DocumentChunk(
                id=uuid.uuid4(),
                document_id=document_id,
                chunk_index=chunk_idx,
                content=chunk_content,
                word_count=len(chunk_content.split()),
                page_start=p_start,
                page_end=p_end,
                embedding_json=None
            )
            db.add(chunk_row)
            chunk_rows.append(chunk_row)
            
        await db.flush()
        return chunk_rows

    @classmethod
    async def process_document(cls, document_id: uuid.UUID, db) -> ResearchDocument:
        """Master orchestrator for document processing."""
        # Load ResearchDocument
        query = select(ResearchDocument).where(ResearchDocument.id == document_id)
        result = await db.execute(query)
        doc = result.scalar_one_or_none()
        
        if not doc:
            raise ValueError(f"ResearchDocument with id {document_id} not found.")
            
        try:
            doc.processing_status = ProcessingStatus.Converting
            await db.commit()
            
            fmt = cls.detect_format(doc.file_path)
            doc.original_format = DocumentFormat[fmt]
            
            # Extract raw text
            raw_text = await cls.extract_text(doc.file_path, doc, db)
            
            # Clean text
            clean_text = cls.clean_markdown(raw_text)
            
            # Save clean markdown file to media directory
            workspace_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            actual_md_path = os.path.join(workspace_root, "media", "research", "docs", f"{document_id}.md")
            os.makedirs(os.path.dirname(actual_md_path), exist_ok=True)
            
            with open(actual_md_path, "w", encoding="utf-8") as f:
                f.write(clean_text)
                
            doc.markdown_path = f"/media/research/docs/{document_id}.md"
            
            # Count [PAGE N] markers
            page_markers = re.findall(r'\[PAGE\s+\d+\]', raw_text, re.IGNORECASE)
            doc.page_count = len(page_markers) if page_markers else 1
            
            doc.processing_status = ProcessingStatus.Chunking
            await db.commit()
            
            # Chunk and insert
            chunks = await cls.split_into_chunks(clean_text, document_id, db)
            
            # Update word count and chunks count
            doc.total_chunks = len(chunks)
            doc.word_count = len(clean_text.split())
            doc.processing_status = ProcessingStatus.Ready
            await db.commit()
            
            return doc
            
        except Exception as e:
            logger.error(f"Failed to process document {document_id}: {str(e)}", exc_info=True)
            doc.processing_status = ProcessingStatus.Failed
            doc.error_message = str(e)
            await db.commit()
            raise
