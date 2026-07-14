import os
from datetime import datetime, timedelta
from typing import Dict, Any, Optional, Set
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from core.config import JWT_SECRET

security = HTTPBearer(auto_error=False)
ALGORITHM = "HS256"

# In-memory token blacklist for logged-out JWTs
TOKEN_BLACKLIST: Set[str] = set()


def invalidate_token(token: str) -> None:
    """Adds a JWT token to the blacklist upon logout."""
    TOKEN_BLACKLIST.add(token)


def create_jwt_token(payload: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Generates a signed JWT access token with standard iat/exp claims."""
    to_encode = payload.copy()
    now = datetime.utcnow()
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(days=1)  # 24-hour expiration for production security
        
    to_encode.update({
        "exp": expire,
        "iat": now
    })
    encoded_jwt = jwt.encode(to_encode, JWT_SECRET, algorithm=ALGORITHM)
    return encoded_jwt


def verify_jwt_token(token: str) -> Dict[str, Any]:
    """Decodes and validates a JWT token. Strict expiration enforcement."""
    if token in TOKEN_BLACKLIST:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked/logged out.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload = jwt.decode(
            token, 
            JWT_SECRET, 
            algorithms=[ALGORITHM], 
            options={"verify_aud": False, "verify_exp": True}  # Enforce EXPIRY!
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_db():
    """Database session generator dependency."""
    from models.clm import async_session
    async with async_session() as session:
        yield session


async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db)
):
    """
    Decodes JWT token, checks blacklist and expiration, and retrieves active User from DB.
    """
    token = None
    if credentials:
        token = credentials.credentials
    else:
        token = request.query_params.get("token")

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = verify_jwt_token(token)

    user_id = payload.get("userId") or payload.get("sub")
    email = payload.get("email")
    if not user_id and not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload structure",
        )

    from models.clm import User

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
        # Normalize allowed roles
        self.allowed_roles = [r.upper() for r in allowed_roles]

    def __call__(self, user=Depends(get_current_user)):
        user_role = (user.role or "").upper()
        if user_role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access forbidden: insufficient permissions",
            )
        return user


def assert_contract_access(contract, user):
    """
    Asserts ownership/access for contracts.
    Admins/Partners have full access. Associates only access their assigned contracts.
    """
    user_role = (user.role or "").upper()
    if user_role not in ("ADMIN", "PARTNER") and contract.associate_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permissions for this contract."
        )
