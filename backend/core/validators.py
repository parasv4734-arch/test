import os
import re
from fastapi import HTTPException, status

MAGIC_BYTES = {
    "pdf": b"%PDF",
    "docx": b"PK\x03\x04",
    "txt": None  # Text files don't have standard binary magic header
}

PROMPT_INJECTION_PATTERNS = [
    r"ignore\s+previous\s+instructions",
    r"ignore\s+above\s+instructions",
    r"system\s*:",
    r"you\s+are\s+now",
    r"jailbreak",
    r"\bdan\b",
    r"override\s+system\s+prompt"
]


def validate_file_type(file_bytes: bytes, allowed_types: list[str]) -> bool:
    """
    Validates file type using magic bytes header inspection rather than relying solely on file extension.
    allowed_types can contain extensions like ['.pdf', '.docx', '.txt'] or ['pdf', 'docx', 'txt'].
    """
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty."
        )

    normalized_types = [t.lstrip(".").lower() for t in allowed_types]

    matched = False
    for t in normalized_types:
        magic = MAGIC_BYTES.get(t)
        if magic is not None:
            if file_bytes.startswith(magic):
                matched = True
                break
        elif t == "txt":
            # For TXT files, verify it doesn't contain null bytes (binary disguised as text)
            if b"\x00" not in file_bytes[:1024]:
                matched = True
                break

    if not matched:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file content signature. File header does not match allowed types: {', '.join(allowed_types)}"
        )

    return True


def sanitize_filename(filename: str) -> str:
    """
    Strips path traversal sequences (../, ..\\, absolute path components) and returns a clean, safe filename.
    """
    if not filename:
        return "unnamed_file"

    # Strip directory paths
    clean = os.path.basename(filename)
    # Remove null bytes and path traversal artifacts
    clean = clean.replace("\x00", "").replace("..", "")
    # Keep alphanumeric, dots, dashes, underscores
    clean = re.sub(r"[^a-zA-Z0-9_\.\-]", "_", clean)
    
    if not clean or clean.startswith("."):
        clean = f"safe_{clean.lstrip('.')}"
        
    return clean


def sanitize_ai_input(text: str) -> str:
    """
    Sanitizes user-supplied text passed to AI/LLM endpoints to prevent prompt injection attacks.
    """
    if not text:
        return ""

    sanitized = text
    for pattern in PROMPT_INJECTION_PATTERNS:
        sanitized = re.sub(pattern, "[FILTERED_PROMPT_INJECTION]", sanitized, flags=re.IGNORECASE)

    return sanitized


def validate_path_safety(base_dir: str, user_path: str) -> str:
    """
    Ensures that user_path resolves strictly within base_dir to prevent path traversal vulnerabilities.
    """
    abs_base = os.path.realpath(base_dir)
    abs_target = os.path.realpath(os.path.join(abs_base, user_path.lstrip("/\\")))

    if not abs_target.startswith(abs_base):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Security error: Invalid file path traversal detected."
        )

    return abs_target
