import pytest
import pytest_asyncio
import uuid
from unittest.mock import AsyncMock, MagicMock
from httpx import AsyncClient, ASGITransport, Response
from app.main import app
from app.core.config import settings


@pytest.fixture
def auth_headers():
    return {
        "x-user-id": str(uuid.uuid4()),
        "x-user-email": "ai-tester@learniox.com",
        "x-internal-key": settings.INTERNAL_API_KEY or "",
        "x-institution-id": str(uuid.uuid4()),
    }


@pytest.fixture(autouse=True)
def default_mock_ai_env(monkeypatch):
    """Enforces mock AI provider by default during unit tests to prevent quota consumption and network latency."""
    from app.core.config import settings
    monkeypatch.setattr(settings, "AI_PROVIDER", "mock")
    monkeypatch.setattr(settings, "ENVIRONMENT", "test")


@pytest.fixture(autouse=True)
def mock_tenant_ai_access(monkeypatch):
    """Keep AI service tests isolated from the server-service network boundary."""
    import app.middleware.auth as auth_middleware

    client = MagicMock()
    client.is_closed = True
    client.get = AsyncMock(return_value=Response(200, json={"success": True}))
    monkeypatch.setattr(auth_middleware, "get_tenant_check_client", lambda: client)


@pytest_asyncio.fixture
async def async_client(auth_headers):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver", headers=auth_headers) as client:
        yield client

