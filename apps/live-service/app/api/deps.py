from typing import Optional
from uuid import UUID
import hmac
from fastapi import Depends, Header, HTTPException, status
import jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.database.session import get_db
from app.services.classroom_service import ClassroomService


def _is_valid_internal_key(incoming: Optional[str]) -> bool:
    if not incoming:
        return False
    valid_keys = [k for k in (settings.INTERNAL_API_KEY, settings.INTERNAL_API_KEY_PREVIOUS) if k]
    return any(hmac.compare_digest(incoming, k) for k in valid_keys)


def _decode_jwt_with_rotation(token: str) -> Optional[dict]:
    for key in (settings.SECRET_KEY, settings.SECRET_KEY_PREVIOUS):
        if not key:
            continue
        try:
            return jwt.decode(token, key, algorithms=[settings.ALGORITHM])
        except jwt.ExpiredSignatureError:
            return None
        except Exception:
            continue
    return None


async def get_current_user_id(
    x_user_id: Optional[str] = Header(None, alias="X-User-ID"),
    x_internal_key: Optional[str] = Header(None, alias="X-Internal-Key"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
) -> Optional[UUID]:
    """Extracts verified user ID from gateway header or direct JWT Bearer token."""
    # 1. If trusted internal key from Gateway is present, accept X-User-ID
    if x_user_id:
        if _is_valid_internal_key(x_internal_key):
            try:
                return UUID(x_user_id)
            except ValueError:
                pass

        # 2. If Bearer token is provided along with X-User-ID, verify token matches
        if authorization and authorization.startswith("Bearer "):
            token = authorization.split(" ", 1)[1]
            payload = _decode_jwt_with_rotation(token)
            sub = payload.get("sub") if payload else None
            if sub and sub == x_user_id:
                try:
                    return UUID(sub)
                except ValueError:
                    pass

        return None

    # 3. Direct client access with Bearer token
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1]
        payload = _decode_jwt_with_rotation(token)
        sub = payload.get("sub") if payload else None
        if sub:
            try:
                return UUID(sub)
            except ValueError:
                pass

    return None


async def require_user_id(
    user_id: Optional[UUID] = Depends(get_current_user_id),
) -> UUID:
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "success": False,
                "message": "Authentication required",
                "data": None,
                "error": {"code": "UNAUTHORIZED", "details": ["Missing authentication identity"]},
            },
        )
    return user_id


async def get_classroom_service(
    db: AsyncSession = Depends(get_db),
) -> ClassroomService:
    return ClassroomService(db)
