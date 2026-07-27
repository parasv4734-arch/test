try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None
import logging

logger = logging.getLogger("lexdocx.pipeline.pdf_detector")

class PDFTypeDetector:
    
    def detect(self, file_path: str) -> str:
        """
        Classifies a PDF file as Searchable, Scanned, or Mixed based on page word counts.
        """
        if fitz is None:
            logger.warning("PyMuPDF (fitz) not available. Returning 'Searchable' as default PDF type.")
            return "Searchable"
        try:
            doc = fitz.open(file_path)
            total_pages = len(doc)
            if total_pages == 0:
                return "NotApplicable"
            
            searchable_pages = 0
            
            for page in doc:
                text = page.get_text("text").strip()
                word_count = len(text.split())
                if word_count > 20:
                    searchable_pages += 1
            
            ratio = searchable_pages / total_pages
            logger.info(f"PDF word count ratio: {ratio:.2f} ({searchable_pages}/{total_pages} pages searchable)")
            
            if ratio > 0.9:
                return "Searchable"
            elif ratio < 0.1:
                return "Scanned"
            else:
                return "Mixed"
        except Exception as e:
            logger.error(f"Error checking PDF type for {file_path}: {e}")
            return "NotApplicable"
