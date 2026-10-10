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
