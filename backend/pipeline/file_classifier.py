import os
import zipfile
import logging

try:
    import magic
except ImportError:
    magic = None

logger = logging.getLogger("lexdocx.pipeline.file_classifier")

MAGIC_BYTES = {
    b"%PDF": "PDF",
    b"PK\x03\x04": "ZIP",
    b"\xd0\xcf\x11\xe0": "DOC",
    b"PK\x03\x04\x14\x00\x06\x00": "DOCX",
    b"\xff\xd8\xff": "JPEG",
    b"\x89PNG\r\n": "PNG",
    b"II*\x00": "TIFF",
    b"MM\x00*": "TIFF",
}

class FileClassifier:
    
    def classify(self, file_path: str) -> str:
        """
        Classifies the file type using magic bytes and falls back to python-magic.
        """
        if not os.path.exists(file_path):
            logger.error(f"File not found: {file_path}")
            return "Unknown"

        # Check first 16 bytes for magic bytes
        try:
            with open(file_path, "rb") as f:
                header = f.read(16)
            
            # Match prefixes
            for signature, file_type in MAGIC_BYTES.items():
                if header.startswith(signature):
                    return file_type
        except Exception as e:
            logger.warning(f"Error reading header for magic bytes: {e}")

        # Fallback to python-magic
        if magic:
            try:
                mime = magic.from_file(file_path, mime=True)
                logger.info(f"python-magic MIME detected: {mime}")
                if mime == "application/pdf":
                    return "PDF"
                elif mime == "application/zip":
                    return "ZIP"
                elif mime == "application/msword":
                    return "DOC"
                elif mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
                    return "DOCX"
                elif mime in ("image/jpeg", "image/jpg"):
                    return "JPEG"
                elif mime == "image/png":
                    return "PNG"
                elif mime in ("image/tiff", "image/x-tiff"):
                    return "TIFF"
            except Exception as e:
                logger.warning(f"python-magic classification failed: {e}")
        
        # Fallback to file extension
        ext = os.path.splitext(file_path)[1].lower().lstrip(".")
        ext_map = {
            "pdf": "PDF",
            "zip": "ZIP",
            "doc": "DOC",
            "docx": "DOCX",
            "jpeg": "JPEG",
            "jpg": "JPEG",
            "png": "PNG",
            "tiff": "TIFF",
            "tif": "TIFF"
        }
        return ext_map.get(ext, "Unknown")

    def handle_zip(self, file_path: str) -> list[str]:
        """
        Extracts ZIP files to a sibling directory and returns list of paths.
        """
        extracted_files = []
        if not zipfile.is_zipfile(file_path):
            logger.error(f"Not a valid zip file: {file_path}")
            return []

        extract_dir = file_path.replace(".zip", "_extracted") + "/"
        os.makedirs(extract_dir, exist_ok=True)

        try:
            with zipfile.ZipFile(file_path) as zf:
                zf.extractall(extract_dir)
                for name in zf.namelist():
                    full_path = os.path.join(extract_dir, name)
                    if os.path.isfile(full_path):
                        extracted_files.append(os.path.abspath(full_path))
        except Exception as e:
            logger.error(f"Failed to extract zip file {file_path}: {e}")
            
        return extracted_files
