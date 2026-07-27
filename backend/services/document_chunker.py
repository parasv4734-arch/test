import os
import re
import PyPDF2
import docx
try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None

class DocumentChunker:
    @staticmethod
    def extract_text(file_path: str) -> str:
        """
        Extracts text from a document file.
        Since files now arrive as .md, we read .md files directly.
        """
        ext = os.path.splitext(file_path)[1].lower()
        if ext == '.md':
            with open(file_path, 'r', encoding='utf-8') as f:
                return f.read()
        elif ext == '.pdf':
            text_parts = []
            with open(file_path, 'rb') as f:
                reader = PyPDF2.PdfReader(f)
                for page_idx, page in enumerate(reader.pages):
                    page_num = page_idx + 1
                    page_text = page.extract_text() or ""
                    text_parts.append(f"[PAGE_{page_num}]\n{page_text}")
            return "\n".join(text_parts)
        elif ext == '.docx':
            doc = docx.Document(file_path)
            paragraphs_text = [p.text for p in doc.paragraphs if p.text.strip()]
            return "[PAGE_1]\n" + "\n".join(paragraphs_text)
        else:
            raise ValueError(f"Unsupported file format: {ext}")

    @staticmethod
    def convert_to_markdown(file_path: str) -> str:
        """
        Converts a PDF or DOCX file to markdown text, extracting tables where possible.
        """
        ext = os.path.splitext(file_path)[1].lower()
        if ext == '.md':
            with open(file_path, 'r', encoding='utf-8') as f:
                return f.read()
        elif ext == '.pdf':
            if fitz is None:
                # Fallback: use PyPDF2 when fitz is unavailable
                text_parts = []
                with open(file_path, 'rb') as f:
                    reader = PyPDF2.PdfReader(f)
                    for page_idx, page in enumerate(reader.pages):
                        page_text = page.extract_text() or ""
                        text_parts.append(f"## Page {page_idx + 1}\n\n{page_text}\n\n")
                return "".join(text_parts)
            doc = fitz.open(file_path)
            md_content = []
            
            for page_idx, page in enumerate(doc):
                page_num = page_idx + 1
                md_content.append(f"## Page {page_num}\n\n")
                
                # Extract tables
                try:
                    tables = page.find_tables()
                    if tables and tables.tables:
                        for t_idx, table in enumerate(tables.tables):
                            data = table.extract()
                            if data:
                                md_content.append(f"### Table {t_idx + 1}\n\n")
                                # Format as markdown table
                                headers = data[0]
                                headers = [str(h).strip().replace("\n", " ") if h is not None else "" for h in headers]
                                md_content.append("| " + " | ".join(headers) + " |")
                                md_content.append("| " + " | ".join(["---"] * len(headers)) + " |")
                                for row in data[1:]:
                                    row_cells = [str(c).strip().replace("\n", " ") if c is not None else "" for c in row]
                                    if len(row_cells) < len(headers):
                                        row_cells += [""] * (len(headers) - len(row_cells))
                                    elif len(row_cells) > len(headers):
                                        row_cells = row_cells[:len(headers)]
                                    md_content.append("| " + " | ".join(row_cells) + " |")
                                md_content.append("\n")
                except Exception as table_err:
                    pass  # Fallback to pure text extraction
                    
                # Extract plain text
                text = page.get_text("text") or ""
                md_content.append(text + "\n\n")
                
            return "".join(md_content)
        elif ext == '.docx':
            from docx.text.paragraph import Paragraph as DocxParagraph
            from docx.table import Table as DocxTable
            
            doc = docx.Document(file_path)
            md_content = []
            
            # Helper to convert table to markdown
            def get_docx_table_md(table: DocxTable) -> str:
                md_rows = []
                rows = table.rows
                if not rows:
                    return ""
                
                # Header row
                header_cells = rows[0].cells
                headers = [c.text.strip().replace("\n", " ") for c in header_cells]
                md_rows.append("| " + " | ".join(headers) + " |")
                md_rows.append("| " + " | ".join(["---"] * len(headers)) + " |")
                
                # Data rows
                for row in rows[1:]:
                    cells = row.cells
                    row_cells = [c.text.strip().replace("\n", " ") for c in cells]
                    if len(row_cells) < len(headers):
                        row_cells += [""] * (len(headers) - len(row_cells))
                    elif len(row_cells) > len(headers):
                        row_cells = row_cells[:len(headers)]
                    md_rows.append("| " + " | ".join(row_cells) + " |")
                    
                return "\n".join(md_rows) + "\n"

            for child in doc.element.body:
                if child.tag.endswith('p'):
                    p = DocxParagraph(child, doc)
                    text = p.text.strip()
                    if text:
                        if p.style and p.style.name and p.style.name.startswith("Heading"):
                            level = p.style.name.replace("Heading", "").strip()
                            h_level = int(level) if level.isdigit() else 2
                            md_content.append(f"\n{'#' * h_level} {text}\n")
                        else:
                            md_content.append(f"\n{text}\n")
                elif child.tag.endswith('tbl'):
                    t = DocxTable(child, doc)
                    table_md = get_docx_table_md(t)
                    if table_md:
                        md_content.append("\n" + table_md + "\n")
                        
            return "".join(md_content)
        else:
            raise ValueError(f"Unsupported file format: {ext}")

    @staticmethod
    def chunk_text(text: str, chunk_size: int = 1000, overlap: int = 100) -> list[dict]:
        """
        Splits text into chunks of maximum chunk_size words, carrying over overlap words.
        Guarantees that no single chunk exceeds Groq rate limits.
        """
        words = text.split()
        if not words:
            return []
            
        chunks = []
        i = 0
        while i < len(words):
            chunk_words = words[i : i + chunk_size]
            chunk_text = " ".join(chunk_words)
            
            # Extract page hints if present
            page_hints = re.findall(r'\[PAGE_(\d+)\]', chunk_text)
            page_hint = int(page_hints[-1]) if page_hints else 1
            
            chunks.append({
                "index": len(chunks),
                "text": chunk_text,
                "word_count": len(chunk_words),
                "page_hint": page_hint
            })
            
            i += (chunk_size - overlap)
            if i >= len(words) or chunk_size <= overlap:
                break
                
        return chunks

