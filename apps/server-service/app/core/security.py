import asyncio
import base64
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple
import bcrypt
import jwt
from app.core.config import settings
from app.core.exceptions import UnauthorizedException

_BCRYPT_SHA256_PREFIX = "bcrypt-sha256$"


def _prehash_password(password: str) -> bytes:
    """Digest arbitrary-length UTF-8 passwords to fixed 44-byte base64 SHA-256."""
    return base64.b64encode(hashlib.sha256(password.encode("utf-8")).digest())


def get_password_hash(password: str) -> str:
    """Hashes arbitrary-length UTF-8 password without 72-byte bcrypt truncation."""
    digest = _prehash_password(password)
    salt = bcrypt.gensalt()
    return f"{_BCRYPT_SHA256_PREFIX}{bcrypt.hashpw(digest, salt).decode('utf-8')}"


def verify_password(plain_password: str, hashed_password: Optional[str]) -> bool:
    """Verifies a plain password against bcrypt-sha256 or legacy bcrypt hashes."""
    if not hashed_password:
        return False
    try:
        if hashed_password.startswith(_BCRYPT_SHA256_PREFIX):
            raw_hash = hashed_password[len(_BCRYPT_SHA256_PREFIX):]
            return bcrypt.checkpw(_prehash_password(plain_password), raw_hash.encode("utf-8"))

        # Legacy $2a$/$2b$/$2y$ hashes generated directly with bcrypt(password[:72]).
        pwd_bytes = plain_password.encode("utf-8")[:72]
        return bcrypt.checkpw(pwd_bytes, hashed_password.encode("utf-8"))
    except Exception:
        return False


async def get_password_hash_async(password: str) -> str:
    """Offloads CPU-bound bcrypt hashing to a worker thread."""
    return await asyncio.to_thread(get_password_hash, password)


async def verify_password_async(plain_password: str, hashed_password: Optional[str]) -> bool:
    """Offloads CPU-bound bcrypt verification to a worker thread."""
    return await asyncio.to_thread(verify_password, plain_password, hashed_password)


def generate_secure_token(nbytes: int = 32) -> str:
    """Generates URL-safe cryptographically random token."""
    return secrets.token_urlsafe(nbytes)


def create_access_token(user_id: str, email: str) -> Tuple[str, int]:
    expires_delta = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    expire = datetime.now(timezone.utc) + expires_delta
    expires_in_seconds = int(expires_delta.total_seconds())

    payload = {
        "sub": str(user_id),
        "email": email,
        "type": "access",
        "exp": expire,
    }

    token = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return token, expires_in_seconds


def create_refresh_token(user_id: str) -> Tuple[str, str, datetime]:
    expires_delta = timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    expires_at = datetime.now(timezone.utc) + expires_delta
    jti = str(uuid.uuid4())

    payload = {
        "sub": str(user_id),
        "type": "refresh",
        "jti": jti,
        "exp": expires_at,
    }

    raw_token = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    token_hash = hash_token(raw_token)
    return raw_token, token_hash, expires_at


def decode_token(token: str) -> Dict[str, Any]:
    keys = [k for k in (settings.SECRET_KEY, settings.SECRET_KEY_PREVIOUS) if k]
    last_err: Optional[Exception] = None
    for key in keys:
        try:
            return jwt.decode(token, key, algorithms=[settings.ALGORITHM])
        except jwt.ExpiredSignatureError:
            raise UnauthorizedException(
                message="Token has expired", error_code="TOKEN_EXPIRED"
            )
        except jwt.InvalidTokenError as exc:
            last_err = exc
    raise UnauthorizedException(
        message="Invalid token", error_code="INVALID_TOKEN"
    ) from last_err


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _cookie_secure_flag() -> bool:
    return settings.is_production or settings.FRONTEND_URL.lower().startswith("https://")


def set_auth_cookies(
    response: Any,
    access_token: str,
    refresh_token: str,
    access_token_expires_in: int = 900,
    refresh_token_days: Optional[int] = None,
) -> None:
    """
    Sets dual HttpOnly secure SameSite cookies for access and refresh tokens.
    """
    if refresh_token_days is None:
        refresh_token_days = settings.REFRESH_TOKEN_EXPIRE_DAYS
    secure_cookie = _cookie_secure_flag()
    response.set_cookie(
        key="access_token",
        value=access_token,
        max_age=access_token_expires_in,
        expires=access_token_expires_in,
        httponly=True,
        secure=secure_cookie,
        samesite="lax",
        path="/",
    )
    refresh_max_age = refresh_token_days * 86400
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        max_age=refresh_max_age,
        expires=refresh_max_age,
        httponly=True,
        secure=secure_cookie,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key="csrf_token",
        value=secrets.token_urlsafe(32),
        max_age=refresh_max_age,
        expires=refresh_max_age,
        httponly=False,
        secure=secure_cookie,
        samesite="lax",
        path="/",
    )


def clear_auth_cookies(response: Any) -> None:
    """
    Clears access_token, refresh_token, and csrf_token cookies.
    """
    secure_cookie = _cookie_secure_flag()
    response.delete_cookie(key="access_token", path="/", httponly=True, samesite="lax", secure=secure_cookie)
    response.delete_cookie(key="refresh_token", path="/", httponly=True, samesite="lax", secure=secure_cookie)
    response.delete_cookie(key="csrf_token", path="/", httponly=False, samesite="lax", secure=secure_cookie)

