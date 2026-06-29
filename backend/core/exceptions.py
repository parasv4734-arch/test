class CLMException(Exception):
    """Base exception for CLM module."""
    pass


class InvalidStateTransitionError(CLMException):
    """Raised when an invalid state machine transition is attempted."""
    pass


class ObjectNotFoundError(CLMException):
    """Raised when a requested resource is not found."""
    pass


class PermissionDeniedError(CLMException):
    """Raised when an RBAC or ownership check fails."""
    pass


# ─── CAUSE LIST TRACKING ENGINE EXCEPTIONS ───

class CourtAPIError(CLMException):
    """Raised when a court API request fails or returns a non-200 / malformed response."""
    def __init__(self, court_code: str, detail: str):
        self.court_code = court_code
        self.detail = detail
        super().__init__(f"Court API Error for court '{court_code}': {detail}")


class FinalSyncFailure(CLMException):
    """Raised when all retries for a court sync run are exhausted."""
    def __init__(self, court_code: str, attempts: int, detail: str = ""):
        self.court_code = court_code
        self.attempts = attempts
        self.detail = detail
        super().__init__(f"Final Sync Failure for court '{court_code}' after {attempts} attempts. {detail}")


class ScrapeFallbackError(CLMException):
    """Raised when web scraping fallback fails to parse or retrieve the cause list."""
    def __init__(self, court_code: str, detail: str):
        self.court_code = court_code
        self.detail = detail
        super().__init__(f"Scrape Fallback Error for court '{court_code}': {detail}")


class InvalidStateError(CLMException):
    """Raised when the engine state or payload is invalid."""
    pass
