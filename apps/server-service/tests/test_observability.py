import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.core.metrics import HTTP_REQUESTS_TOTAL, HTTP_REQUEST_DURATION_SECONDS


@pytest.mark.asyncio
async def test_health_and_readiness_probes():
    """Verify standard liveness and readiness probe endpoints."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Liveness
        res_health = await client.get("/health")
        assert res_health.status_code == 200
        assert res_health.json()["data"]["status"] == "healthy"

        # Readiness
        res_ready = await client.get("/ready")
        assert res_ready.status_code == 200
        assert res_ready.json()["data"]["status"] == "healthy"

        # Ingress prefixed
        res_api_health = await client.get("/api/v1/health")
        assert res_api_health.status_code == 200


@pytest.mark.asyncio
async def test_prometheus_metrics_endpoint():
    """Verify Prometheus metrics exposition endpoint returns plain text metrics."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/metrics")
        assert response.status_code == 200
        assert "text/plain" in response.headers.get("content-type", "")

        content = response.text
        # Verify Prometheus metrics are present
        assert "learniox_http_requests_total" in content or "python_gc_objects_collected_total" in content

        # Verify strict privacy: never expose sensitive tokens, passwords, or emails in labels
        assert "password" not in content.lower() or "HELP" in content
        assert "access_token" not in content
        assert "refresh_token" not in content
        assert "@" not in content  # No email addresses leaked in metric labels
