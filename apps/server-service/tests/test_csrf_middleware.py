import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_csrf_enforced_for_cookie_mutations_even_with_internal_key():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Missing X-CSRF-Token with session cookie and X-Internal-Key must return 403
        res = await client.post(
            "/api/v1/auth/logout",
            cookies={"access_token": "dummy-jwt", "csrf_token": "expected-csrf"},
            headers={"X-Internal-Key": "gateway-internal-key"},
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "CSRF_INVALID"

        # Missing csrf_token cookie when session cookie is present must also return 403
        res_missing_cookie = await client.post(
            "/api/v1/auth/logout",
            cookies={"access_token": "dummy-jwt"},
            headers={"X-Internal-Key": "gateway-internal-key", "X-CSRF-Token": "expected-csrf"},
        )
        assert res_missing_cookie.status_code == 403
        assert res_missing_cookie.json()["error"]["code"] == "CSRF_INVALID"
