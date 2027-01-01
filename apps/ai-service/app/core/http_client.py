"""Shared pooled HTTP client for ai-service outbound requests."""

import asyncio
from typing import Optional
import httpx

_http_client: Optional[httpx.AsyncClient] = None
_http_client_loop: Optional[asyncio.AbstractEventLoop] = None


def get_http_client() -> httpx.AsyncClient:
    """Return the shared pooled AsyncClient for outbound ai-service HTTP requests."""
    global _http_client, _http_client_loop
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    if (
        _http_client is None
        or _http_client.is_closed
        or (_http_client_loop is not None and current_loop is not None and _http_client_loop is not current_loop)
    ):
        _http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=5.0),
            limits=httpx.Limits(
                max_keepalive_connections=50,
                max_connections=200,
                keepalive_expiry=30.0,
            ),
        )
        _http_client_loop = current_loop
    return _http_client


async def close_http_client() -> None:
    """Gracefully close the pooled HTTP client during service shutdown."""
    global _http_client, _http_client_loop
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    if _http_client is not None and not _http_client.is_closed:
        same_active_loop = (
            _http_client_loop is None
            or (_http_client_loop is current_loop and not _http_client_loop.is_closed())
        )
        if same_active_loop:
            await _http_client.aclose()
    _http_client = None
    _http_client_loop = None
