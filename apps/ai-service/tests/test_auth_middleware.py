import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.core.config import settings


@pytest.mark.asyncio
async def test_ai_middleware_exempt_health_check():
    """Verifies that exempt endpoints like /health succeed without any auth headers."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get("/health")
        assert res.status_code == 200
        assert res.json()["success"] is True


@pytest.mark.asyncio
async def test_ai_middleware_missing_internal_key_rejected():
    """Verifies that direct requests without X-Internal-Key are rejected with 401."""
    transport = ASGITransport(app=app)
    # Only providing X-User-ID but omitting X-Internal-Key
    headers = {"X-User-ID": "test-spoofed-user"}
    async with AsyncClient(transport=transport, base_url="http://testserver", headers=headers) as client:
        res = await client.post(
            "/api/v1/ai/assessments/generate",
            json={
                "assessment_type": "MULTIPLE_CHOICE",
                "topic": "Python Basics",
                "difficulty": "EASY",
                "count": 1,
            },
        )
        assert res.status_code == 401
        data = res.json()
        assert data["success"] is False
        assert data["error"]["code"] == "UNAUTHORIZED_INTERNAL_CALL"


@pytest.mark.asyncio
async def test_ai_middleware_invalid_internal_key_rejected():
    """Verifies that requests with an incorrect X-Internal-Key are rejected with 401."""
    transport = ASGITransport(app=app)
    headers = {
        "X-User-ID": "test-user-123",
        "X-Internal-Key": "completely-invalid-attacker-key",
    }
    async with AsyncClient(transport=transport, base_url="http://testserver", headers=headers) as client:
        res = await client.post(
            "/api/v1/ai/assessments/generate",
            json={
                "assessment_type": "MCQ",
                "topic": "Python Basics",
                "difficulty": "EASY",
                "count": 1,
            },
        )
        assert res.status_code == 401
        data = res.json()
        assert data["success"] is False
        assert data["error"]["code"] == "UNAUTHORIZED_INTERNAL_CALL"


@pytest.mark.asyncio
async def test_ai_middleware_missing_user_id_rejected():
    """Verifies that requests with valid X-Internal-Key but missing X-User-ID are rejected."""
    transport = ASGITransport(app=app)
    headers = {
        "X-Internal-Key": settings.INTERNAL_API_KEY,
    }
    async with AsyncClient(transport=transport, base_url="http://testserver", headers=headers) as client:
        res = await client.post(
            "/api/v1/ai/assessments/generate",
            json={
                "assessment_type": "MCQ",
                "topic": "Python Basics",
                "difficulty": "EASY",
                "count": 1,
            },
        )
        assert res.status_code == 401
        data = res.json()
        assert data["success"] is False
        assert data["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_ai_middleware_valid_internal_credentials_allowed():
    """Verifies that requests with both valid X-Internal-Key and X-User-ID are admitted."""
    transport = ASGITransport(app=app)
    headers = {
        "X-User-ID": "legitimate-student-uuid",
        "X-Internal-Key": settings.INTERNAL_API_KEY,
        "X-Institution-ID": "650df5bf-a541-40e6-91bc-a5b09a1daadc",
    }
    async with AsyncClient(transport=transport, base_url="http://testserver", headers=headers) as client:
        res = await client.post(
            "/api/v1/ai/assessments/generate",
            json={
                "assessment_type": "MCQ",
                "topic": "Python Recursion",
                "difficulty": "MEDIUM",
                "count": 1,
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["success"] is True
        assert "items" in data["data"]


@pytest.mark.asyncio
async def test_ai_middleware_requires_institution_context(async_client):
    res = await async_client.post(
        "/api/v1/ai/assessments/generate",
        headers={"X-Institution-ID": ""},
        json={"assessment_type": "MCQ", "topic": "Python Basics", "difficulty": "EASY", "count": 1},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "AI_INSTITUTION_REQUIRED"


@pytest.mark.asyncio
async def test_ai_middleware_blocks_disabled_institution(monkeypatch, async_client):
    import app.middleware.auth as auth_middleware
    from unittest.mock import AsyncMock, MagicMock
    import httpx

    client = MagicMock()
    client.is_closed = True
    client.get = AsyncMock(return_value=httpx.Response(403, json={"success": False}))
    monkeypatch.setattr(auth_middleware, "get_tenant_check_client", lambda: client)

    res = await async_client.post(
        "/api/v1/ai/assessments/generate",
        json={"assessment_type": "MCQ", "topic": "Python Basics", "difficulty": "EASY", "count": 1},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "AI_MODULE_NOT_AVAILABLE"


@pytest.mark.asyncio
async def test_ai_middleware_fails_closed_when_internal_key_is_unconfigured(monkeypatch):
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", None)
    transport = ASGITransport(app=app)
    headers = {"X-User-ID": "user-id"}
    async with AsyncClient(transport=transport, base_url="http://testserver", headers=headers) as client:
        res = await client.post(
            "/api/v1/ai/assessments/generate",
            json={"assessment_type": "MCQ", "topic": "Python", "difficulty": "EASY", "count": 1},
        )
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "UNAUTHORIZED_INTERNAL_CALL"


@pytest.mark.asyncio
async def test_ai_ready_503_and_prod_500_redaction(monkeypatch):
    from app.main import global_exception_handler

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "AI_PROVIDER", "azure")
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", None)
    monkeypatch.setattr(settings, "AZURE_AI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        ready_resp = await client.get("/ready")
    assert ready_resp.status_code == 503

    fake_req = type("Req", (), {"url": type("Url", (), {"path": "/boom"})()})()
    err_resp = await global_exception_handler(fake_req, RuntimeError("secret-db-password"))
    assert err_resp.status_code == 500
    assert b"secret-db-password" not in err_resp.body

