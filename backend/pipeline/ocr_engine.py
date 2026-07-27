import os
try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None
import cv2
import numpy as np
import pdfplumber
import logging
from typing import Tuple

logger = logging.getLogger("lexdocx.pipeline.ocr_engine")

class OCREngine:
    
    def __init__(self):
        # Gracefully handle paddleocr import
        try:
            from paddleocr import PaddleOCR
            # We initialize PaddleOCR only when needed, to avoid heavy GPU/CPU loading during service startup
            self.PaddleOCRClass = PaddleOCR
        except ImportError:
            self.PaddleOCRClass = None
            logger.warning("PaddleOCR is not installed. Will fallback to Tesseract for scanned content.")

        # Gracefully handle pytesseract import
        try:
            import pytesseract
            self.pytesseract = pytesseract
        except ImportError:
            self.pytesseract = None
            logger.warning("Pytesseract is not installed. OCR fallback options will be limited.")

    async def extract_text(self, file_path: str, pdf_type: str) -> Tuple[str, float]:
        """
        Extracts text from PDF based on its classification.
        Returns a tuple of (full_text, confidence_score).
        """
        logger.info(f"Extracting text from {file_path} (Type: {pdf_type})")
        if pdf_type == "Searchable":
            return self._extract_searchable(file_path)
        elif pdf_type == "Scanned":
            return await self._extract_scanned(file_path)
        else:
            # For Mixed or Unknown/NotApplicable, process page-by-page
            return await self._extract_mixed(file_path)

    def _extract_searchable(self, file_path: str) -> Tuple[str, float]:
        full_text = ""
        try:
            with pdfplumber.open(file_path) as pdf:
                for i, page in enumerate(pdf.pages):
                    text = page.extract_text() or ""
                    full_text += f"\n\n[PAGE {i+1}]\n{text}"
            return full_text, 1.0
        except Exception as e:
            logger.error(f"pdfplumber text extraction failed for {file_path}: {e}")
            return "", 0.0

    async def _extract_scanned(self, file_path: str) -> Tuple[str, float]:
        try:
            doc = fitz.open(file_path)
        except Exception as e:
            logger.error(f"Failed to open PDF via fitz: {e}")
            return "", 0.0

        all_text = []
        confidences = []

        for page_num, page in enumerate(doc):
            try:
                # Render at 300 DPI for quality
                mat = fitz.Matrix(300/72, 300/72)
                pix = page.get_pixmap(matrix=mat, colorspace=fitz.csGRAY)
                img_array = np.frombuffer(pix.samples, dtype=np.uint8)
                img = img_array.reshape(pix.height, pix.width)

                # OpenCV Pre-processing
                # 1. Deskew
                coords = np.column_stack(np.where(img < 128))
                if len(coords) > 0:
                    rect = cv2.minAreaRect(coords)
                    angle = rect[-1]
                    if angle < -45:
                        angle = 90 + angle
                    # Only rotate if there's a significant skew
                    if abs(angle) > 0.5:
                        (h, w) = img.shape
                        center = (w // 2, h // 2)
                        M = cv2.getRotationMatrix2D(center, angle, 1.0)
                        img = cv2.warpAffine(
                            img, M, (w, h),
                            flags=cv2.INTER_CUBIC,
                            borderMode=cv2.BORDER_REPLICATE
                        )

                # 2. Denoise
                img = cv2.fastNlMeansDenoising(img, h=10)

                # 3. Threshold (binarize)
                _, img = cv2.threshold(
                    img, 0, 255, 
                    cv2.THRESH_BINARY + cv2.THRESH_OTSU
                )

                # 4. Increase contrast
                img = cv2.equalizeHist(img)

                page_text, page_conf = self._run_ocr_on_image(img)
                all_text.append(f"\n\n[PAGE {page_num+1}]\n{page_text}")
                confidences.append(page_conf)
            except Exception as e:
                logger.error(f"Error executing OCR on page {page_num+1} of {file_path}: {e}")
                all_text.append(f"\n\n[PAGE {page_num+1}]\n[OCR ERROR]")
                confidences.append(0.0)

        overall_confidence = float(np.mean(confidences)) if confidences else 0.0
        return "\n".join(all_text), overall_confidence

    async def _extract_mixed(self, file_path: str) -> Tuple[str, float]:
        try:
            doc = fitz.open(file_path)
        except Exception as e:
            logger.error(f"Failed to open PDF via fitz: {e}")
            return "", 0.0

        all_text = []
        confidences = []

        for page_num, page in enumerate(doc):
            try:
                # Check if this page is searchable
                raw_text = page.get_text("text").strip()
                word_count = len(raw_text.split())
                
                if word_count > 20:
                    # Page is searchable
                    logger.info(f"Page {page_num+1} is searchable. Extracting text directly.")
                    all_text.append(f"\n\n[PAGE {page_num+1}]\n{raw_text}")
                    confidences.append(1.0)
                else:
                    # Page is scanned, needs OCR
                    logger.info(f"Page {page_num+1} is scanned. Running OCR.")
                    mat = fitz.Matrix(300/72, 300/72)
                    pix = page.get_pixmap(matrix=mat, colorspace=fitz.csGRAY)
                    img_array = np.frombuffer(pix.samples, dtype=np.uint8)
                    img = img_array.reshape(pix.height, pix.width)

                    # OpenCV Preprocessing
                    coords = np.column_stack(np.where(img < 128))
                    if len(coords) > 0:
                        rect = cv2.minAreaRect(coords)
                        angle = rect[-1]
                        if angle < -45:
                            angle = 90 + angle
                        if abs(angle) > 0.5:
                            (h, w) = img.shape
                            center = (w // 2, h // 2)
                            M = cv2.getRotationMatrix2D(center, angle, 1.0)
                            img = cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
                    img = cv2.fastNlMeansDenoising(img, h=10)
                    _, img = cv2.threshold(img, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
                    img = cv2.equalizeHist(img)

                    page_text, page_conf = self._run_ocr_on_image(img)
                    all_text.append(f"\n\n[PAGE {page_num+1}]\n{page_text}")
                    confidences.append(page_conf)
            except Exception as e:
                logger.error(f"Error on mixed page {page_num+1}: {e}")
                all_text.append(f"\n\n[PAGE {page_num+1}]\n[ERROR]")
                confidences.append(0.0)

        overall_confidence = float(np.mean(confidences)) if confidences else 0.0
        return "\n".join(all_text), overall_confidence

    def _run_ocr_on_image(self, img: np.ndarray) -> Tuple[str, float]:
        # Try PaddleOCR first
        if self.PaddleOCRClass:
            try:
                ocr = self.PaddleOCRClass(use_angle_cls=True, lang="en", show_log=False)
                results = ocr.ocr(img, cls=True)
                page_text = ""
                page_confidence = []
                if results and results[0]:
                    for line in results[0]:
                        text, conf = line[1]
                        page_text += text + "\n"
                        page_confidence.append(conf)
                conf_score = float(np.mean(page_confidence)) if page_confidence else 0.0
                return page_text, conf_score
            except Exception as e:
                logger.warning(f"PaddleOCR invocation failed: {e}. Falling back to Tesseract.")

        # Fallback to Tesseract
        if self.pytesseract:
            try:
                page_text = self.pytesseract.image_to_string(
                    img, lang="eng",
                    config="--psm 6 --oem 3"
                )
                data = self.pytesseract.image_to_data(
                    img, output_type=self.pytesseract.Output.DICT
                )
                confs = [c for c in data['conf'] if c > 0]
                conf_score = float(np.mean(confs)) / 100.0 if confs else 0.0
                return page_text, conf_score
            except Exception as e:
                logger.error(f"Tesseract OCR failed: {e}")
                return "", 0.0

        logger.error("No OCR engines (PaddleOCR or Tesseract) are functional.")
        return "", 0.0
