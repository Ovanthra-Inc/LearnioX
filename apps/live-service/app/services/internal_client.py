"""Internal HTTP client for server-service authorization checks with short-TTL Redis caching."""

import json
import logging
from typing import Any, Dict, Optional
from uuid import UUID

import httpx
from redis.asyncio import Redis

from app.core.config import settings

logger = logging.getLogger("live-service.internal-client")

_CACHE_TTL_SECONDS = 15
_http_client: Optional[httpx.AsyncClient] = None


def get_internal_http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(5.0, connect=2.0),
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=100),
        )
    return _http_client


async def close_internal_http_client() -> None:
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
    _http_client = None


async def _get_redis() -> Optional[Redis]:
    try:
        from app.ws.connection_manager import ws_manager

        if getattr(ws_manager, "redis_pool", None) is not None:
            return Redis(connection_pool=ws_manager.redis_pool)
    except Exception:
        pass
    return None


async def _cache_get(key: str) -> Optional[Any]:
    redis = await _get_redis()
    if redis is None:
        return None
    try:
        raw = await redis.get(key)
        return json.loads(raw) if raw is not None else None
    except Exception:
        return None
    finally:
        await redis.aclose()


async def _cache_set(key: str, value: Any, ttl: int = _CACHE_TTL_SECONDS) -> None:
    redis = await _get_redis()
    if redis is None:
        return
    try:
        await redis.set(key, json.dumps(value), ex=ttl)
    except Exception:
        pass
    finally:
        await redis.aclose()


async def _internal_get(path: str, params: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    url = f"{settings.SERVER_SERVICE_URL.rstrip('/')}{path}"
    headers = {"X-Internal-Key": settings.INTERNAL_API_KEY or ""}
    client = get_internal_http_client()
    resp = await client.get(url, headers=headers, params=params)
    resp.raise_for_status()
    return resp.json()


async def is_module_enabled(institution_id: UUID, module_id: str) -> bool:
    cache_key = f"live:internal:module:{institution_id}:{module_id}"
    cached = await _cache_get(cache_key)
    if cached is not None:
        return bool(cached.get("is_enabled", True))

    payload = await _internal_get(
        f"/api/v1/internal/institutions/{institution_id}/modules/{module_id}"
    )
    data = payload.get("data") or {}
    enabled = bool(data.get("is_enabled", True))
    await _cache_set(cache_key, {"is_enabled": enabled})
    return enabled


async def is_institution_member(user_id: UUID, institution_id: UUID) -> bool:
    cache_key = f"live:internal:member:{institution_id}:{user_id}"
    cached = await _cache_get(cache_key)
    if cached is not None:
        return bool(cached.get("is_member", False))

    try:
        payload = await _internal_get(
            f"/api/v1/internal/institutions/{institution_id}/members/{user_id}"
        )
        is_member = bool((payload.get("data") or {}).get("is_member", False))
        await _cache_set(cache_key, {"is_member": is_member})
        return is_member
    except Exception as exc:
        logger.warning(f"Internal membership check failed: {exc}")
        return False


async def is_user_enrolled(user_id: UUID, course_id: UUID) -> bool:
    cache_key = f"live:internal:enrolled:{course_id}:{user_id}"
    cached = await _cache_get(cache_key)
    if cached is not None:
        return bool(cached.get("is_enrolled", False))

    try:
        payload = await _internal_get(
            f"/api/v1/internal/courses/{course_id}/enrollments/{user_id}"
        )
        is_enrolled = bool((payload.get("data") or {}).get("is_enrolled", False))
        await _cache_set(cache_key, {"is_enrolled": is_enrolled})
        return is_enrolled
    except Exception as exc:
        logger.warning(f"Internal enrollment check failed: {exc}")
        return False


async def get_community_channel_access(
    channel_id: UUID, user_id: Optional[UUID]
) -> Optional[Dict[str, Any]]:
    cache_key = f"live:internal:community:{channel_id}:{user_id or 'anon'}"
    cached = await _cache_get(cache_key)
    if cached is not None:
        return cached.get("channel")

    params = {"user_id": str(user_id)} if user_id is not None else None
    payload = await _internal_get(
        f"/api/v1/internal/community/channels/{channel_id}/access",
        params=params,
    )
    channel = payload.get("data")
    await _cache_set(cache_key, {"channel": channel})
    return channel
