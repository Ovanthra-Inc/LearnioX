import pytest
import respx
from httpx import AsyncClient, ASGITransport, Response, ConnectError

from app.main import app
from app.core.config import settings
from app.router.proxy import get_breaker


@pytest.mark.asyncio
@respx.mock
async def test_proxy_routing_to_ai_service():
    """Verify that /api/v1/ai/* routes target the configured AI_SERVICE_URL."""
    upstream_route = respx.get(f"{settings.AI_SERVICE_URL}/api/v1/ai/assessments").mock(
        return_value=Response(200, json={"success": True, "assessments": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/ai/assessments")

    assert response.status_code == 200
    assert response.json()["success"] is True
    assert upstream_route.called


@pytest.mark.asyncio
@respx.mock
async def test_proxy_routing_to_live_service():
    """Verify that /api/v1/live/* routes target the configured LIVE_SERVICE_URL."""
    upstream_route = respx.get(f"{settings.LIVE_SERVICE_URL}/api/v1/live/classrooms").mock(
        return_value=Response(200, json={"success": True, "classrooms": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/live/classrooms")

    assert response.status_code == 200
    assert response.json()["success"] is True
    assert upstream_route.called


@pytest.mark.asyncio
@respx.mock
async def test_proxy_routing_to_server_service():
    """Verify that default /api/v1/* routes target the configured SERVER_SERVICE_URL."""
    upstream_route = respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(200, json={"success": True, "courses": []})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/courses")

    assert response.status_code == 200
    assert response.json()["success"] is True
    assert upstream_route.called


@pytest.mark.asyncio
async def test_proxy_unmapped_route_returns_404():
    """Verify that an unknown path returns a 404 GATEWAY_ROUTE_NOT_FOUND error envelope."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/unmapped/service/endpoint")

    assert response.status_code == 404
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "GATEWAY_ROUTE_NOT_FOUND"


@pytest.mark.asyncio
@respx.mock
async def test_upstream_error_propagation_400_and_500():
    """Verify that HTTP errors returned by downstream services are faithfully propagated."""
    # 400 Bad Request
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/auth/login").mock(
        return_value=Response(400, json={"success": False, "message": "Invalid credentials", "error": {"code": "BAD_REQUEST"}})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response_400 = await client.post("/api/v1/auth/login", json={"email": "bad@test.com"})

    assert response_400.status_code == 400
    data_400 = response_400.json()
    assert data_400["success"] is False
    assert data_400["error"]["code"] == "BAD_REQUEST"

    # 500 Internal Server Error
    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/courses/crash").mock(
        return_value=Response(500, json={"success": False, "message": "Internal DB error", "error": {"code": "INTERNAL_ERROR"}})
    )

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response_500 = await client.get("/api/v1/courses/crash")

    assert response_500.status_code == 500
    data_500 = response_500.json()
    assert data_500["success"] is False
    assert data_500["error"]["code"] == "INTERNAL_ERROR"


@pytest.mark.asyncio
async def test_tools_hub_endpoint():
    """Verify that GET /api/v1/tools returns the catalog of microservice tools."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/tools")

    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    tools = data["data"]["tools"]
    tool_ids = [t["id"] for t in tools]
    assert "learniox-ai-intelligence" in tool_ids
    assert "learniox-live-classroom" in tool_ids
    assert "learniox-core-os" in tool_ids


@pytest.mark.asyncio
async def test_product_plugin_catalog_separates_modules_and_integrations():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/plugins")

    assert response.status_code == 200
    payload = response.json()
    assert payload["success"] is True
    catalog = payload["data"]
    assert catalog["activation"]["mode"] == "institution_module_installations"
    assert "ai_learning_is_configurable" in catalog["activation"]["tenant_module_switches"]

    modules = {module["id"]: module for module in catalog["modules"]}
    assert modules["academy.foundation"]["required"] is True
    assert "learning.delivery" in modules["creator.studio"]["dependencies"]
    assert "ai.learning" in modules
    assert modules["ai.learning"]["tenant_configurable"] is True

    integrations = {integration["id"]: integration for integration in catalog["integrations"]}
    assert integrations["ai.llm.gemini"]["availability"] == "implemented"
    assert integrations["ai.llm.google_vertex_ai"]["availability"] == "planned"
    assert integrations["storage.google_cloud_storage"]["availability"] == "planned"
    assert integrations["ai.retrieval.vertex_rag"]["availability"] == "planned"
    assert all(
        not {"api_key_value", "secret_value", "credentials", "credential_value"}.intersection(item)
        for item in catalog["integrations"]
    )
    assert all("marketing" not in module["id"] for module in catalog["modules"])


@pytest.mark.asyncio
async def test_gateway_blocks_internal_routes():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/api/v1/internal/institutions/00000000-0000-0000-0000-000000000001/ai-access",
            headers={"X-Internal-Key": "spoofed-key", "X-User-ID": "spoofed-user"},
        )

    assert response.status_code == 403
    payload = response.json()
    assert payload["success"] is False
    assert payload["error"]["code"] == "FORBIDDEN"


@pytest.mark.asyncio
async def test_gateway_routes_internal_endpoint_security():
    """Verify that /gateway/routes requires a valid X-Internal-Key header."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Missing header -> 403
        unauth_resp = await client.get("/gateway/routes")
        assert unauth_resp.status_code == 403

        # 2. Invalid header -> 403
        bad_resp = await client.get("/gateway/routes", headers={"X-Internal-Key": "wrong-key"})
        assert bad_resp.status_code == 403

        # 3. Valid header -> 200
        auth_resp = await client.get("/gateway/routes", headers={"X-Internal-Key": settings.INTERNAL_API_KEY})
        assert auth_resp.status_code == 200
        assert auth_resp.json()["success"] is True
        assert len(auth_resp.json()["data"]["routes"]) > 0


@pytest.mark.asyncio
async def test_gateway_health_and_metrics():
    """Verify that /health and /metrics operational endpoints function as expected."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        health_resp = await client.get("/health")
        assert health_resp.status_code == 200
        assert health_resp.json()["data"]["status"] == "healthy"

        metrics_resp = await client.get("/metrics")
        assert metrics_resp.status_code == 200
        assert "text/plain" in metrics_resp.headers.get("content-type", "")


@pytest.mark.asyncio
@respx.mock
async def test_circuit_breaker_trip_on_repeated_failures():
    """Verify that circuit breaker trips to OPEN after failure threshold is breached."""
    assert settings.CIRCUIT_BREAKER_FAILURE_THRESHOLD == 5

    # Reset circuit breaker for server-service
    breaker = get_breaker("server-service")
    breaker.state = "CLOSED"
    breaker.failure_count = 0

    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/flaky").mock(
        side_effect=ConnectError("Connection refused")
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Trigger failures up to the threshold (default 5)
        for _ in range(settings.CIRCUIT_BREAKER_FAILURE_THRESHOLD):
            resp = await client.get("/api/v1/flaky")
            assert resp.status_code == 502

        # Subsequent call should immediately fail fast with 503 SERVICE_UNAVAILABLE (Circuit breaker OPEN)
        fast_fail_resp = await client.get("/api/v1/flaky")
        assert fast_fail_resp.status_code == 503
        assert fast_fail_resp.json()["error"]["code"] == "SERVICE_UNAVAILABLE"

    # Reset breaker back to CLOSED for remaining tests
    breaker.state = "CLOSED"
    breaker.failure_count = 0


@pytest.mark.asyncio
@respx.mock
async def test_circuit_breaker_ignores_4xx_client_errors():
    """Verify that 4xx client errors (404/401) do not wipe out consecutive 5xx failure counts."""
    breaker = get_breaker("server-service")
    breaker.state = "CLOSED"
    breaker.failure_count = 0
    original_threshold = breaker.failure_threshold
    breaker.failure_threshold = 5

    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/error500").mock(
        return_value=Response(500, json={"error": "db down"})
    )
    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/error404").mock(
        return_value=Response(404, json={"error": "not found"})
    )

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Send 3 500 errors
        for _ in range(3):
            await client.get("/api/v1/error500")
        assert breaker.failure_count == 3

        # Send a 404 client error - should NOT reset failure_count to 0
        await client.get("/api/v1/error404")
        assert breaker.failure_count == 3

        # Send 2 more 500 errors to cross threshold (5)
        for _ in range(2):
            await client.get("/api/v1/error500")

        # Breaker should now be OPEN
        assert breaker.state == "OPEN"

    # Reset
    breaker.state = "CLOSED"
    breaker.failure_count = 0
    breaker.failure_threshold = original_threshold


@pytest.mark.asyncio
@respx.mock
async def test_gateway_cookie_auth_claims_extraction():
    """Verify that access_token cookie is decoded and claims injected to downstream service."""
    import jwt
    token = jwt.encode(
        {"sub": "usr_cookie_123", "email": "cookie@learniox.com", "role": "STUDENT"},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    received_headers = {}

    def capture_request(request):
        nonlocal received_headers
        received_headers = dict(request.headers)
        return Response(200, json={"success": True})

    respx.get(f"{settings.SERVER_SERVICE_URL}/api/v1/protected").mock(side_effect=capture_request)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        client.cookies.set("access_token", token)
        response = await client.get("/api/v1/protected")

    assert response.status_code == 200
    assert received_headers.get("x-user-id") == "usr_cookie_123"
    assert received_headers.get("x-user-email") == "cookie@learniox.com"


@pytest.mark.asyncio
async def test_gateway_ready_returns_503_in_production_when_redis_down(monkeypatch):
    from unittest.mock import AsyncMock, MagicMock, patch

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    mock_redis = MagicMock()
    mock_redis.ping = AsyncMock(side_effect=ConnectionError("Redis down"))
    mock_redis.aclose = AsyncMock()

    with patch("redis.asyncio.Redis.from_url", return_value=mock_redis):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            resp = await client.get("/ready")

    assert resp.status_code == 503
    assert resp.json()["data"]["status"] == "unhealthy"
    mock_redis.aclose.assert_awaited_once()


@pytest.mark.asyncio
async def test_gateway_metrics_bounds_unmatched_paths_and_labels_target_service():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        await client.get("/api/v1/nonexistent-cardinal-probe-12345")
        metrics_resp = await client.get("/metrics")

    assert metrics_resp.status_code == 200
    body = metrics_resp.text
    assert "/api/v1/nonexistent-cardinal-probe-12345" not in body
    assert 'target_service="' in body


def test_gateway_rate_limit_default_is_bounded(monkeypatch):
    from app.core.config import GatewaySettings

    monkeypatch.delenv("GATEWAY_RATE_LIMIT_DEFAULT", raising=False)
    monkeypatch.delenv("GATEWAY_RATE_LIMIT_MAX", raising=False)
    cfg = GatewaySettings(
        _env_file=None,
        SECRET_KEY="x" * 32,
        INTERNAL_API_KEY="y" * 32,
    )
    assert cfg.GATEWAY_RATE_LIMIT_MAX == 300
    assert cfg.GATEWAY_RATE_LIMIT_DEFAULT == "300/minute"



