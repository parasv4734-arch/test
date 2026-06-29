import bcrypt
from fastapi import APIRouter, Depends, HTTPException, status, Request
from pydantic import BaseModel, EmailStr
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from slowapi import Limiter
from slowapi.util import get_remote_address

from core.rbac import get_db, create_jwt_token, invalidate_token, get_current_user
from models.clm import User

limiter = Limiter(key_func=get_remote_address)

router = APIRouter(prefix="/auth", tags=["Authentication"])


class LoginSchema(BaseModel):
    email: EmailStr
    password: str


@router.post("/login")
@limiter.limit("5/minute")
async def login(
    request: Request,
    payload: LoginSchema,
    db: AsyncSession = Depends(get_db)
):
    """
    Authenticates a user and returns a signed JWT access token.
    Checks password hashes against the User.hashed_password column.
    Protected with rate limiting (5 attempts/min).
    """
    query = select(User).where(User.email == str(payload.email).lower())
    result = await db.execute(query)
    user = result.scalar_one_or_none()
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
        
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive"
        )
        
    if not user.hashed_password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication not configured for this user"
        )
        
    # Verify password hash
    try:
        is_valid = bcrypt.checkpw(
            payload.password.encode("utf-8"),
            user.hashed_password.encode("utf-8")
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Verification failed: {str(e)}"
        )
        
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
        
    # Create JWT
    token_payload = {
        "userId": user.id,
        "sub": user.id,
        "email": user.email,
        "role": user.role
    }
    token = create_jwt_token(token_payload)
    
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "role": user.role,
            "firstName": user.firstName,
            "lastName": user.lastName
        }
    }


@router.post("/logout", status_code=status.HTTP_200_OK)
async def logout(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """
    Invalidates the current session JWT token by adding it to the server-side blacklist.
    """
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
        invalidate_token(token)
        
    return {"message": "Successfully logged out. Session invalidated."}
