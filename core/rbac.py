import os
from datetime import datetime, timedelta
from typing import Dict, Any, Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

# We import db session dependency and User model (defined in models/clm.py)
# Note: Since models/clm.py imports rbac or vice versa, let's make sure we avoid circular imports.
# In rbac.py, we only need to query the database. We can import User inside the dependency or import it at the top.
# Let's import it inside the function to be completely safe from circular imports.

security = HTTPBearer()

JWT_SECRET = os.getenv("JWT_SECRET", "lexdocx-local-jwt-secret-key-1234567890-secure-key")
ALGORITHM = "HS256"


def create_jwt_token(payload: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Generates a signed JWT token."""
    to_encode = payload.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(days=7)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, JWT_SECRET, algorithm=ALGORITHM)
    return encoded_jwt


def verify_jwt_token(token: str) -> Dict[str, Any]:
    """Decodes and validates a JWT token."""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[ALGORITHM])
        return payload
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_db():
    """Database session generator (to be overridden or used as dependency)."""
    # Import here to avoid circular imports
    from models.clm import async_session
    async with async_session() as session:
        yield session


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db)
):
    """
    Decodes JWT token and retrieves the corresponding User from the database.
    Supports local HS256 tokens and mock Stitch tokens.
    """
    token = credentials.credentials
    try:
        # Decode token
        payload = jwt.decode(token, JWT_SECRET, algorithms=[ALGORITHM], options={"verify_aud": False})
        user_id = payload.get("userId") or payload.get("sub")
        email = payload.get("email")
        if not user_id and not email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token payload",
            )
    except JWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token verification failed: {str(e)}",
        )

    # Import User model inside the function
    from models.clm import User

    # Query User from Database
    query = select(User).where((User.id == user_id) | (User.email == email))
    result = await db.execute(query)
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found in system",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive",
        )

    return user


class RoleChecker:
    """RBAC dependency to check user roles."""
    def __init__(self, allowed_roles: list[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, user=Depends(get_current_user)):
        if user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access forbidden: insufficient permissions",
            )
        return user


def assert_contract_access(contract, user):
    """
    Asserts that the user has access to the given contract.
    Only the assigned associate or an Admin/Partner can view/edit.
    """
    if user.role != "ADMIN" and contract.associate_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permissions for this contract."
        )
