from unittest.mock import AsyncMock
import httpx
import pytest

from app.api.deps import get_auth_service
from app.main import app


@pytest.mark.asyncio
async def test_google_callback_get_html_redirect_url_encodes_code_and_state():
    """Browser HTML redirects from /auth/google/callback must URL-encode code and state parameters."""
    app.dependency_overrides[get_auth_service] = lambda: AsyncMock()
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
            follow_redirects=False,
        ) as client:
            res = await client.get(
                "/api/v1/auth/google/callback",
                params={"code": "4/0A+foo&injected=1", "state": "st+1=2&evil=3"},
                headers={"Accept": "text/html"},
            )

        assert res.status_code == 302
        location = res.headers["location"]
        assert location == (
            "/auth/callback/google"
            "?code=4%2F0A%2Bfoo%26injected%3D1"
            "&state=st%2B1%3D2%26evil%3D3"
        )
    finally:
        app.dependency_overrides.clear()
