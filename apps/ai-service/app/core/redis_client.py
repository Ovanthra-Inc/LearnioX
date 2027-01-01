import logging
import os
import time
from typing import Optional
from app.core.config import settings

logger = logging.getLogger("learniox.ai.redis")

_redis_client = None
_last_failure_at: Optional[float] = None
_RETRY_COOLDOWN_SECONDS = 15.0


def get_redis_client():
    global _redis_client, _last_failure_at
    if _redis_client is not None:
        return _redis_client
    if settings.ENVIRONMENT == "test" or os.getenv("PYTEST_CURRENT_TEST"):
        return None
    if not settings.REDIS_URL:
        return None
    if _last_failure_at is not None and (time.monotonic() - _last_failure_at) < _RETRY_COOLDOWN_SECONDS:
        return None
    try:
        import redis
        client = redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=1.0,
            socket_timeout=1.0,
        )
        client.ping()
        _redis_client = client
        _last_failure_at = None
        logger.info("Connected to Redis for AI service state tracking.")
        return _redis_client
    except Exception as e:
        _last_failure_at = time.monotonic()
        logger.warning(f"Redis not available for AI service: {e}. Retrying after {_RETRY_COOLDOWN_SECONDS:.0f}s.")
        return None


def reset_redis_client() -> None:
    """Close and clear the cached sync Redis client (used on shutdown and recovery)."""
    global _redis_client, _last_failure_at
    if _redis_client is not None:
        try:
            _redis_client.close()
        except Exception:
            pass
    _redis_client = None
    _last_failure_at = None
