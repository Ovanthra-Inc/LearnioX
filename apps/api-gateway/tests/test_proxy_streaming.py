import logging
import pytest
import respx
from httpx import AsyncClient, ASGITransport, Response, TimeoutException, ConnectError

from app.main import app
from app.core.config import settings
from app.router import proxy as proxy_module


@pytest.mark.asyncio
@respx.mock
async def test_post_request_stream_forwarding():
    """Verify that POST payloads stream through the gateway to upstream without buffering error."""
    payload = b"test-stream-chunk-data" * 500  # ~11.5 KB payload

    upstream_route = respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/storage/upload").mock(
        return_value=Response(200, json={"success": True, "file_id": "uploaded-file-123"})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.post(
            "/api/v1/storage/upload",
            content=payload,
            headers={"Content-Type": "application/octet-stream"},
        )

    assert response.status_code == 200
    assert response.json()["file_id"] == "uploaded-file-123"
    assert upstream_route.called
    assert upstream_route.calls.last.request.content == payload


@pytest.mark.asyncio
@respx.mock
async def test_upstream_response_stream_cleanup():
    """Verify that upstream response is streamed and cleanly closed via background task."""
    large_response_content = b"streaming-video-bytes-chunk" * 200

    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, content=large_response_content, headers={"Content-Type": "application/octet-stream"})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/courses")
        body = await response.aread()

    assert response.status_code == 200
    assert body == large_response_content
    assert upstream_route.called


@pytest.mark.asyncio
@respx.mock
async def test_upstream_timeout_returns_504():
    """Verify that upstream timeouts return a 504 Gateway Timeout error envelope."""
    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        side_effect=TimeoutException("Upstream timed out")
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/courses")

    assert response.status_code == 504
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "GATEWAY_TIMEOUT"


@pytest.mark.asyncio
@respx.mock
async def test_upstream_unreachable_returns_502():
    """Verify that unreachable upstream service returns a 502 Bad Gateway error envelope."""
    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        side_effect=ConnectError("Connection refused")
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/courses")

    assert response.status_code == 502
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "BAD_GATEWAY"


@pytest.mark.asyncio
@respx.mock
async def test_unexpected_proxy_exception_is_sanitized(caplog):
    """Generic gateway 500 errors must log details server-side without leaking exception text to clients."""
    secret_detail = "secret-internal-host:5432 password=leaky"
    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        side_effect=RuntimeError(secret_detail)
    )

    proxy_module._circuit_breakers.clear()
    try:
        transport = ASGITransport(app=app)
        with caplog.at_level(logging.ERROR, logger="gateway.proxy"):
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                response = await client.get("/api/v1/courses")
    finally:
        proxy_module._circuit_breakers.clear()

    assert response.status_code == 500
    data = response.json()
    assert data["success"] is False
    assert data["error"] == {"code": "GATEWAY_ERROR", "details": []}
    assert secret_detail not in response.text
    assert any(
        "Unhandled gateway proxy exception" in record.message
        and record.exc_info is not None
        and secret_detail in str(record.exc_info[1])
        for record in caplog.records
    )
