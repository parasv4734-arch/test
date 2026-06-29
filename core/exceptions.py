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
