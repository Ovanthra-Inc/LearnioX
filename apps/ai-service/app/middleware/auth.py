import os
import time
import logging
import hmac
from typing import Dict, Tuple
from urllib.parse import quote
import httpx
from fastapi import Request
from fastapi.responses import JSONResponse
from redis.asyncio import Redis as AsyncRedis
from starlette.middleware.base import BaseHTTPMiddleware
from app.schemas.response import APIResponse

from app.core.config import settings

logger = logging.getLogger("learniox.ai-service.auth")

# Fallback in-memory sliding window rate limiter when Redis is unavailable
_user_rate_limits: Dict[str, Tuple[float, int]] = {}
_MAX_IN_MEMORY_RL_KEYS = 2048
WINDOW_SECONDS = 60.0
_AI_ACCESS_CACHE_TTL = 30
_AUTH_REDIS_RETRY_COOLDOWN = 15.0
_tenant_check_client: httpx.AsyncClient | None = None
_auth_redis_client: AsyncRedis | None = None
_auth_redis_failed_at: float | None = None

_RATE_LIMIT_LUA = """
local current = redis.call("INCR", KEYS[1])
if current == 1 or redis.call("TTL", KEYS[1]) == -1 then
    redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
return current
"""


def _get_auth_redis() -> AsyncRedis | None:
    global _auth_redis_client, _auth_redis_failed_at
    if settings.ENVIRONMENT == "test" or os.getenv("PYTEST_CURRENT_TEST"):
        return None
    if _auth_redis_client is not None:
        return _auth_redis_client
    if not settings.REDIS_URL:
        return None
    if _auth_redis_failed_at is not None and (time.monotonic() - _auth_redis_failed_at) < _AUTH_REDIS_RETRY_COOLDOWN:
        return None
    try:
        _auth_redis_client = AsyncRedis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=0.5,
            socket_timeout=0.5,
        )
    except Exception:
        _auth_redis_failed_at = time.monotonic()
        _auth_redis_client = None
    return _auth_redis_client


def _increment_memory_rate_limit(user_id: str, now: float) -> bool:
    """Bounded in-memory fallback when Redis is unavailable. Returns True if limited."""
    if len(_user_rate_limits) >= _MAX_IN_MEMORY_RL_KEYS:
        expired = [uid for uid, (start, _) in _user_rate_limits.items() if now - start > WINDOW_SECONDS]
        for uid in expired:
            _user_rate_limits.pop(uid, None)
        while len(_user_rate_limits) >= _MAX_IN_MEMORY_RL_KEYS:
            _user_rate_limits.pop(next(iter(_user_rate_limits)), None)

    window_start, count = _user_rate_limits.get(user_id, (now, 0))
    if now - window_start > WINDOW_SECONDS:
        _user_rate_limits[user_id] = (now, 1)
        return False
    if count >= settings.AI_RATE_LIMIT_PER_MINUTE:
        return True
    _user_rate_limits[user_id] = (window_start, count + 1)
    return False


def get_tenant_check_client() -> httpx.AsyncClient:
    global _tenant_check_client
    if _tenant_check_client is None or _tenant_check_client.is_closed:
        _tenant_check_client = httpx.AsyncClient(
            timeout=httpx.Timeout(5.0, connect=2.0),
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=100),
        )
    return _tenant_check_client


async def close_tenant_check_client() -> None:
    global _tenant_check_client, _auth_redis_client, _auth_redis_failed_at
    if _tenant_check_client is not None and not _tenant_check_client.is_closed:
        await _tenant_check_client.aclose()
    _tenant_check_client = None
    if _auth_redis_client is not None:
        try:
            await _auth_redis_client.aclose()
        except Exception:
            pass
    _auth_redis_client = None
    _auth_redis_failed_at = None

EXEMPT_PATHS = {
    "/health",
    "/ready",
    "/api/v1/ai/health",
    "/api/v1/ai/ready",
    "/docs",
    "/openapi.json",
    "/redoc",
    "/",
}


class AIAuthRateLimitMiddleware(BaseHTTPMiddleware):
    """
    Validates X-User-ID header injected by API Gateway.
    Prevents unauthorized quota burn and limits AI generation requests per user.
    """

    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        # Exempt health and docs endpoints
        if path in EXEMPT_PATHS or not path.startswith("/api/"):
            return await call_next(request)

        # Verify trusted internal key or gateway provenance (supports dual-key rotation)
        incoming_key = request.headers.get("x-internal-key", "")
        valid_keys = [k for k in (settings.INTERNAL_API_KEY, settings.INTERNAL_API_KEY_PREVIOUS) if k]
        if not valid_keys or not any(hmac.compare_digest(incoming_key, k) for k in valid_keys):
            logger.warning(f"Unauthorized AI request blocked on {path} — invalid or missing X-Internal-Key")
            return JSONResponse(
                status_code=401,
                content=APIResponse.fail(
                    message="Unauthorized internal request. Valid X-Internal-Key header required.",
                    code="UNAUTHORIZED_INTERNAL_CALL",
                ).model_dump(),
            )

        user_id = request.headers.get("x-user-id")
        if not user_id:
            logger.warning(f"Unauthenticated AI request blocked on {path} — missing X-User-ID")
            return JSONResponse(
                status_code=401,
                content=APIResponse.fail(
                    message="Missing authentication identity. X-User-ID header required from API Gateway or internal service.",
                    code="UNAUTHORIZED",
                ).model_dump(),
            )

        # Apply distributed Redis rate limit (with bounded in-memory fallback when Redis is unavailable)
        global _auth_redis_client, _auth_redis_failed_at
        redis_client = _get_auth_redis()
        rate_limited = False
        now = time.time()
        if redis_client is not None:
            try:
                rl_key = f"ai:ratelimit:{user_id}"
                current = int(await redis_client.eval(_RATE_LIMIT_LUA, 1, rl_key, int(WINDOW_SECONDS)))
                if current > settings.AI_RATE_LIMIT_PER_MINUTE:
                    rate_limited = True
            except Exception:
                _auth_redis_failed_at = time.monotonic()
                _auth_redis_client = None
                redis_client = None

        if redis_client is None:
            rate_limited = _increment_memory_rate_limit(user_id, now)

        if rate_limited:
            logger.warning(f"Rate limit exceeded for user {user_id} on {path}")
            return JSONResponse(
                status_code=429,
                content=APIResponse.fail(
                    message="AI generation rate limit exceeded. Please wait a minute before submitting further requests.",
                    code="RATE_LIMIT_EXCEEDED",
                ).model_dump(),
            )

        # Every AI request names a tenant so activation and membership checks
        # cannot be bypassed by omitting institution context.
        institution_id = request.headers.get("x-institution-id")
        if not institution_id:
            return JSONResponse(
                status_code=400,
                content=APIResponse.fail(
                    message="X-Institution-ID is required for AI requests.",
                    code="AI_INSTITUTION_REQUIRED",
                ).model_dump(),
            )

        access_cache_key = f"ai:access:{institution_id}:{user_id}"
        cached_allowed = None
        if redis_client is not None:
            try:
                cached_allowed = await redis_client.get(access_cache_key)
            except Exception:
                cached_allowed = None

        if cached_allowed == "1":
            return await call_next(request)
        if cached_allowed == "0":
            return JSONResponse(
                status_code=403,
                content=APIResponse.fail(
                    message="AI is disabled or unavailable for this institution.",
                    code="AI_MODULE_NOT_AVAILABLE",
                ).model_dump(),
            )

        try:
            access_response = await get_tenant_check_client().get(
                f"{settings.SERVER_SERVICE_URL.rstrip('/')}/api/v1/internal/institutions/"
                f"{quote(institution_id, safe='')}/ai-access",
                params={"user_id": user_id},
                headers={
                    "X-Internal-Key": settings.INTERNAL_API_KEY,
                    "X-User-ID": user_id,
                    **(
                        {"X-Request-ID": request.headers["x-request-id"]}
                        if "x-request-id" in request.headers
                        else {}
                    ),
                },
            )
        except httpx.HTTPError:
            logger.exception("Institution AI entitlement check could not reach server-service")
            return JSONResponse(
                status_code=503,
                content=APIResponse.fail(
                    message="Institution AI access could not be verified. Please retry shortly.",
                    code="AI_ACCESS_CHECK_UNAVAILABLE",
                ).model_dump(),
            )

        if access_response.status_code == 401:
            logger.error("AI entitlement check rejected the configured internal service key")
            return JSONResponse(
                status_code=503,
                content=APIResponse.fail(
                    message="Institution AI access could not be verified. Please retry shortly.",
                    code="AI_ACCESS_CHECK_UNAVAILABLE",
                ).model_dump(),
            )
        if access_response.status_code != 200:
            if redis_client is not None:
                try:
                    await redis_client.set(access_cache_key, "0", ex=_AI_ACCESS_CACHE_TTL)
                except Exception:
                    pass
            return JSONResponse(
                status_code=403,
                content=APIResponse.fail(
                    message="AI is disabled or unavailable for this institution.",
                    code="AI_MODULE_NOT_AVAILABLE",
                ).model_dump(),
            )

        if redis_client is not None:
            try:
                await redis_client.set(access_cache_key, "1", ex=_AI_ACCESS_CACHE_TTL)
            except Exception:
                pass

        # Clean up stale rate limit entries periodically
        if len(_user_rate_limits) > 5000:
            stale_keys = [k for k, (t, _) in _user_rate_limits.items() if now - t > WINDOW_SECONDS * 2]
            for k in stale_keys:
                _user_rate_limits.pop(k, None)

        return await call_next(request)
