import uuid
from datetime import datetime, timezone, timedelta
import jwt
import pytest
import respx
from httpx import AsyncClient, ASGITransport, Response

from app.main import app
from app.core.config import settings


@pytest.fixture
def valid_jwt_token():
    payload = {
        "sub": "user-uuid-12345",
        "email": "student@learniox.com",
        "role": "STUDENT",
        "exp": datetime.now(timezone.utc) + timedelta(hours=1),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


@pytest.fixture
def expired_jwt_token():
    payload = {
        "sub": "user-uuid-expired",
        "email": "expired@learniox.com",
        "exp": datetime.now(timezone.utc) - timedelta(hours=1),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


@pytest.mark.asyncio
@respx.mock
async def test_anonymous_request_strips_spoofed_headers():
    """Verify that an anonymous caller cannot spoof X-User-ID, X-User-Email, X-User-Role, or X-Internal-Key."""
    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, json={"success": True, "courses": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/api/v1/courses",
            headers={
                "X-User-ID": "spoofed-admin-id",
                "X-User-Email": "attacker@evil.com",
                "X-User-Role": "ADMIN",
                "X-Internal-Key": "fake-internal-key",
            },
        )

    assert response.status_code == 200
    assert upstream_route.called

    sent_headers = upstream_route.calls.last.request.headers
    # Crucial: Untrusted identity claims must be stripped
    assert "x-user-id" not in sent_headers
    assert "x-user-email" not in sent_headers
    assert "x-user-role" not in sent_headers
    # Fake client internal key must be stripped and replaced with genuine Gateway internal key
    assert sent_headers.get("x-internal-key") == settings.INTERNAL_API_KEY


@pytest.mark.asyncio
@respx.mock
async def test_valid_jwt_authenticates_and_injects_identity(valid_jwt_token):
    """Verify that a valid Bearer JWT causes the Gateway to inject verified X-User-ID and X-User-Email."""
    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, json={"success": True, "courses": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/api/v1/courses",
            headers={"Authorization": f"Bearer {valid_jwt_token}"},
        )

    assert response.status_code == 200
    assert upstream_route.called

    sent_headers = upstream_route.calls.last.request.headers
    assert sent_headers.get("x-user-id") == "user-uuid-12345"
    assert sent_headers.get("x-user-email") == "student@learniox.com"
    assert sent_headers.get("x-internal-key") == settings.INTERNAL_API_KEY


@pytest.mark.asyncio
@respx.mock
async def test_spoofed_header_with_valid_jwt_overwrites_spoof(valid_jwt_token):
    """Verify that if a client provides both a valid JWT and a spoofed X-User-ID, the JWT claims prevail."""
    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, json={"success": True, "courses": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/api/v1/courses",
            headers={
                "Authorization": f"Bearer {valid_jwt_token}",
                "X-User-ID": "spoofed-other-user",
                "X-User-Email": "other@evil.com",
            },
        )

    assert response.status_code == 200
    assert upstream_route.called

    sent_headers = upstream_route.calls.last.request.headers
    assert sent_headers.get("x-user-id") == "user-uuid-12345"
    assert sent_headers.get("x-user-email") == "student@learniox.com"


@pytest.mark.asyncio
@respx.mock
async def test_invalid_jwt_strips_spoof_and_does_not_inject_user_id():
    """Verify that an invalid/tampered JWT does not inject claims and strips any spoofed headers."""
    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, json={"success": True, "courses": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/api/v1/courses",
            headers={
                "Authorization": "Bearer invalid.token.payload",
                "X-User-ID": "attacker-id",
            },
        )

    assert response.status_code == 200
    assert upstream_route.called

    sent_headers = upstream_route.calls.last.request.headers
    assert "x-user-id" not in sent_headers
    assert "x-user-email" not in sent_headers


@pytest.mark.asyncio
@respx.mock
async def test_proxy_preserves_multiple_set_cookie_headers():
    """Verify upstream Set-Cookie headers are forwarded individually, not comma-joined."""
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/auth/login").mock(
        return_value=Response(
            200,
            json={"success": True},
            headers=[
                ("set-cookie", "access_token=abc; Path=/; HttpOnly; SameSite=lax"),
                ("set-cookie", "refresh_token=def; Path=/; HttpOnly; SameSite=lax"),
                ("set-cookie", "csrf_token=ghi; Path=/; SameSite=lax"),
            ],
        )
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.post("/api/v1/auth/login", json={})

    assert response.status_code == 200
    set_cookies = response.headers.get_list("set-cookie")
    assert len(set_cookies) == 3
    assert any(c.startswith("access_token=abc") for c in set_cookies)
    assert any(c.startswith("refresh_token=def") for c in set_cookies)
    assert any(c.startswith("csrf_token=ghi") for c in set_cookies)


@pytest.mark.asyncio
async def test_cors_preflight_allows_csrf_header():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.options(
            "/api/v1/auth/refresh",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-CSRF-Token,Content-Type",
            },
        )

    assert response.status_code == 200
    allowed = response.headers.get("access-control-allow-headers", "").lower()
    assert "x-csrf-token" in allowed


@pytest.mark.asyncio
@respx.mock
async def test_expired_jwt_strips_spoof_and_does_not_inject_user_id(expired_jwt_token):
    """Verify that an expired JWT is not accepted by the Gateway."""
    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, json={"success": True, "courses": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/api/v1/courses",
            headers={
                "Authorization": f"Bearer {expired_jwt_token}",
                "X-User-ID": "attacker-id",
            },
        )

    assert response.status_code == 200
    assert upstream_route.called

    sent_headers = upstream_route.calls.last.request.headers
    assert "x-user-id" not in sent_headers
    assert "x-user-email" not in sent_headers


@pytest.mark.asyncio
@respx.mock
async def test_proxy_preserves_multiple_set_cookie_headers():
    """Verify upstream Set-Cookie headers are forwarded individually, not comma-joined."""
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/auth/login").mock(
        return_value=Response(
            200,
            json={"success": True},
            headers=[
                ("set-cookie", "access_token=abc; Path=/; HttpOnly; SameSite=lax"),
                ("set-cookie", "refresh_token=def; Path=/; HttpOnly; SameSite=lax"),
                ("set-cookie", "csrf_token=ghi; Path=/; SameSite=lax"),
            ],
        )
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.post("/api/v1/auth/login", json={})

    assert response.status_code == 200
    set_cookies = response.headers.get_list("set-cookie")
    assert len(set_cookies) == 3
    assert any(c.startswith("access_token=abc") for c in set_cookies)
    assert any(c.startswith("refresh_token=def") for c in set_cookies)
    assert any(c.startswith("csrf_token=ghi") for c in set_cookies)


@pytest.mark.asyncio
async def test_cors_preflight_allows_csrf_header():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.options(
            "/api/v1/auth/refresh",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-CSRF-Token,Content-Type",
            },
        )

    assert response.status_code == 200
    allowed = response.headers.get("access-control-allow-headers", "").lower()
    assert "x-csrf-token" in allowed
