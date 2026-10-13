"""
Resilient connection-pooled HTTP client singleton for inter-service communication.
Prevents OS socket exhaustion (TIME_WAIT proliferation) and ensures connection reuse.
"""
from typing import Optional
import httpx
from app.core.config import settings

_http_client: Optional[httpx.AsyncClient] = None


def get_http_client() -> httpx.AsyncClient:
    """
    Get or initialize the shared singleton AsyncClient with connection pooling.
    Configured for high concurrency microservice mesh communication.
    """
    global _http_client
    if _http_client is None or _http_client.is_closed:
        limits = httpx.Limits(
            max_keepalive_connections=50,
            max_connections=200,
            keepalive_expiry=30.0,
        )
        timeout = httpx.Timeout(
            timeout=45.0,
            connect=10.0,
            read=45.0,
            write=30.0,
        )
        _http_client = httpx.AsyncClient(
            limits=limits,
            timeout=timeout,
            headers={"X-Internal-Key": getattr(settings, "INTERNAL_API_KEY", "")},
        )
    return _http_client


async def close_http_client() -> None:
    """
    Gracefully close the HTTP client pool during service shutdown.
    """
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
        _http_client = None
