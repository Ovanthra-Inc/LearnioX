import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response

from app.core import redis_client
from app.core.config import settings
from app.middleware import auth as auth_mod
from app.modules.setup_agent import orchestrator as orch_mod
from app.modules.setup_agent.schemas import AgentExecutionPlan, AgentPlanStep
from app.modules.transcription import service as tx_mod
from app.modules.transcription.schemas import TranscriptionJobStatus, TranscriptionStatusResponse


class _FakeSyncRedis:
    """In-memory synchronous Redis double supporting multi-worker state tests."""

    def __init__(self):
        self.store: dict[str, str] = {}
        self.ttls: dict[str, int] = {}

    def get(self, key: str):
        return self.store.get(key)

    def setex(self, key: str, ttl: int, value: str):
        self.store[key] = value
        self.ttls[key] = ttl
        return True

    def incr(self, key: str) -> int:
        nxt = int(self.store.get(key, 0)) + 1
        self.store[key] = str(nxt)
        return nxt

    def expire(self, key: str, ttl: int):
        self.ttls[key] = ttl
        return True

    def delete(self, *keys: str):
        for k in keys:
            self.store.pop(k, None)
            self.ttls.pop(k, None)
        return len(keys)


def test_redis_client_retries_after_cooldown_and_resets(monkeypatch):
    """Redis client recovers after cooldown instead of latching permanently to False."""
    redis_client.reset_redis_client()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "REDIS_URL", "redis://localhost:6379/0")
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)

    now = [100.0]
    monkeypatch.setattr(redis_client.time, "monotonic", lambda: now[0])

    failing_client = MagicMock()
    failing_client.ping.side_effect = ConnectionError("Redis unavailable")
    recovered_client = MagicMock()
    recovered_client.ping.return_value = True

    try:
        with patch("redis.from_url", side_effect=[failing_client, recovered_client]) as mock_from_url:
            assert redis_client.get_redis_client() is None
            assert mock_from_url.call_count == 1

            # Within 15s cooldown: should not spam reconnect attempts
            now[0] = 105.0
            assert redis_client.get_redis_client() is None
            assert mock_from_url.call_count == 1

            # Past cooldown: retries and caches recovered client
            now[0] = 100.0 + redis_client._RETRY_COOLDOWN_SECONDS + 1.0
            client = redis_client.get_redis_client()
            assert client is recovered_client
            assert mock_from_url.call_count == 2

        redis_client.reset_redis_client()
        recovered_client.close.assert_called_once()
        assert redis_client._redis_client is None
        assert redis_client._last_failure_at is None
    finally:
        redis_client.reset_redis_client()


@pytest.mark.asyncio
async def test_auth_middleware_redis_lua_rate_limit(monkeypatch):
    """AIAuthRateLimitMiddleware uses atomic Redis Lua eval and falls back cleanly on Redis error."""
    auth_mod._user_rate_limits.clear()
    auth_mod._auth_redis_client = None
    auth_mod._auth_redis_failed_at = None

    mini_app = FastAPI()
    mini_app.add_middleware(auth_mod.AIAuthRateLimitMiddleware)

    @mini_app.get("/api/v1/ai/ping")
    async def ping():
        return {"ok": True}

    monkeypatch.setattr(settings, "AI_RATE_LIMIT_PER_MINUTE", 2)
    fake_redis = MagicMock()
    fake_redis.eval = AsyncMock(side_effect=[1, 2, 3, RuntimeError("redis error")])
    monkeypatch.setattr(auth_mod, "_get_auth_redis", lambda: fake_redis)

    headers = {
        "x-internal-key": settings.INTERNAL_API_KEY or "",
        "x-user-id": "user-lua-1",
        "x-institution-id": "inst-lua-1",
    }

    try:
        transport = ASGITransport(app=mini_app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            r1 = await client.get("/api/v1/ai/ping", headers=headers)
            r2 = await client.get("/api/v1/ai/ping", headers=headers)
            r3 = await client.get("/api/v1/ai/ping", headers=headers)
            assert r1.status_code == 200
            assert r2.status_code == 200
            assert r3.status_code == 429
            assert r3.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"

            assert fake_redis.eval.await_count == 3
            assert fake_redis.eval.call_args_list[0].args == (
                auth_mod._RATE_LIMIT_LUA,
                1,
                "ai:ratelimit:user-lua-1",
                int(auth_mod.WINDOW_SECONDS),
            )

            # Redis failure triggers fallback cleanly and records cooldown timestamp
            r4 = await client.get("/api/v1/ai/ping", headers=headers)
            assert r4.status_code == 200
            assert auth_mod._auth_redis_failed_at is not None
            assert auth_mod._auth_redis_client is None
    finally:
        auth_mod._user_rate_limits.clear()
        auth_mod._auth_redis_client = None
        auth_mod._auth_redis_failed_at = None


def test_memory_rate_limit_bounded_pruning():
    """In-memory rate limit fallback prunes expired keys first and stays bounded."""
    auth_mod._user_rate_limits.clear()
    try:
        # Fill to cap with expired keys
        for i in range(auth_mod._MAX_IN_MEMORY_RL_KEYS):
            auth_mod._user_rate_limits[f"expired-{i}"] = (100.0, 1)

        limited = auth_mod._increment_memory_rate_limit("fresh-user", now=200.0)
        assert limited is False
        assert len(auth_mod._user_rate_limits) == 1
        assert "fresh-user" in auth_mod._user_rate_limits

        # Fill to cap with active keys and verify bounded eviction
        auth_mod._user_rate_limits.clear()
        for i in range(auth_mod._MAX_IN_MEMORY_RL_KEYS):
            auth_mod._user_rate_limits[f"active-{i}"] = (200.0, 1)

        limited_overflow = auth_mod._increment_memory_rate_limit("overflow-user", now=205.0)
        assert limited_overflow is False
        assert len(auth_mod._user_rate_limits) == auth_mod._MAX_IN_MEMORY_RL_KEYS
        assert "overflow-user" in auth_mod._user_rate_limits
    finally:
        auth_mod._user_rate_limits.clear()


def test_transcription_job_status_redis_authoritative_and_bounded(monkeypatch, tmp_path):
    """Redis status overrides stale worker-local cache and local fallback cache stays bounded."""
    tx_mod._ACTIVE_JOBS.clear()
    fake_redis = _FakeSyncRedis()
    monkeypatch.setattr(tx_mod, "get_redis_client", lambda: fake_redis)

    svc = tx_mod.TranscriptionModuleService(provider=MagicMock())
    svc.results_dir = tmp_path / "results"
    svc.upload_dir = tmp_path / "uploads"
    svc.results_dir.mkdir()
    svc.upload_dir.mkdir()

    try:
        svc.register_job("job-shared-1")
        assert tx_mod._ACTIVE_JOBS["job-shared-1"].status == TranscriptionJobStatus.QUEUED

        # Simulate another worker completing the job and writing Redis
        fake_redis.setex(
            "transcription:job:job-shared-1",
            tx_mod._JOB_STATUS_TTL_SECONDS,
            TranscriptionStatusResponse(
                job_id="job-shared-1",
                status=TranscriptionJobStatus.COMPLETED,
                progress=100,
                stage="Completed in worker 2",
            ).model_dump_json(),
        )

        # Worker 1 reads authoritative COMPLETED state even with stale QUEUED local cache
        status = svc.get_job_status("job-shared-1")
        assert status is not None
        assert status.status == TranscriptionJobStatus.COMPLETED
        assert status.progress == 100
        assert tx_mod._ACTIVE_JOBS["job-shared-1"].progress == 100

        # Verify bounded eviction on _ACTIVE_JOBS
        tx_mod._ACTIVE_JOBS.clear()
        total = tx_mod._MAX_ACTIVE_JOBS + 5
        for i in range(total):
            svc.register_job(f"job-{i}")

        assert len(tx_mod._ACTIVE_JOBS) == tx_mod._MAX_ACTIVE_JOBS
        assert "job-0" not in tx_mod._ACTIVE_JOBS
        assert f"job-{total - 1}" in tx_mod._ACTIVE_JOBS
    finally:
        tx_mod._ACTIVE_JOBS.clear()


def test_circuit_breaker_shared_across_workers_via_redis(monkeypatch):
    """InterServiceCircuitBreaker shares tripped and cleared states across instances via Redis."""
    fake_redis = _FakeSyncRedis()
    monkeypatch.setattr(orch_mod, "get_redis_client", lambda: fake_redis)

    cb_worker_1 = orch_mod.InterServiceCircuitBreaker(failure_threshold=3, recovery_timeout=30.0)
    cb_worker_2 = orch_mod.InterServiceCircuitBreaker(failure_threshold=3, recovery_timeout=30.0)

    cb_worker_1.record_failure("server-service")
    cb_worker_1.record_failure("server-service")
    assert cb_worker_2.is_tripped("server-service") is False

    cb_worker_1.record_failure("server-service")
    assert cb_worker_2.is_tripped("server-service") is True

    cb_worker_2.record_success("server-service")
    assert cb_worker_1.is_tripped("server-service") is False
    assert "ai:cb:server-service:failures" not in fake_redis.store
    assert "ai:cb:server-service:tripped" not in fake_redis.store


@pytest.mark.asyncio
async def test_setup_agent_execute_plan_reuses_pooled_http_client(monkeypatch):
    """SetupAgentOrchestrator.execute_plan uses the shared pooled client instead of per-call clients."""
    fake_redis = _FakeSyncRedis()
    monkeypatch.setattr(orch_mod, "get_redis_client", lambda: fake_redis)

    mock_client = MagicMock()
    mock_client.post = AsyncMock(
        side_effect=[
            Response(201, json={"success": True, "data": {"id": "course-pooled-1"}}),
            Response(201, json={"success": True, "data": {"id": "live-pooled-1"}}),
        ]
    )

    orchestrator = orch_mod.SetupAgentOrchestrator()
    plan = AgentExecutionPlan(
        title="Pooled Plan",
        summary="Tests shared pooled client reuse",
        estimated_steps=2,
        steps=[
            AgentPlanStep(
                step_id="step_1",
                action="PROVISION_COURSE",
                target_service="server-service",
                title="Provision course",
                description="Create course",
                parameters={"title": "Course", "slug": "course-pooled", "price": 0, "level": "BEGINNER"},
                status="PENDING",
            ),
            AgentPlanStep(
                step_id="step_2",
                action="SCHEDULE_LIVE",
                target_service="live-service",
                title="Schedule live",
                description="Create classroom",
                parameters={"title": "Kickoff"},
                status="PENDING",
            ),
        ],
    )

    with patch("app.modules.setup_agent.orchestrator.get_http_client", return_value=mock_client) as mock_get:
        with patch.object(httpx, "AsyncClient") as mock_cls:
            result = await orchestrator.execute_plan(plan, institution_id="inst-pool-1")

    assert result.success is True
    assert result.created_entities["course_id"] == "course-pooled-1"
    assert result.created_entities["classroom_id"] == "live-pooled-1"
    assert mock_get.call_count >= 1
    assert mock_client.post.await_count == 2
    assert mock_cls.call_count == 0


@pytest.mark.asyncio
async def test_ai_http_client_recovers_across_closed_event_loops():
    """Closing or re-acquiring ai-service pooled HTTP client across closed loops never raises."""
    from app.core import http_client as hc

    await hc.close_http_client()
    stale_loop = asyncio.new_event_loop()
    stale_client = MagicMock()
    stale_client.is_closed = False
    stale_client.aclose = AsyncMock(side_effect=RuntimeError("Event loop is closed"))
    stale_loop.close()

    hc._http_client = stale_client
    hc._http_client_loop = stale_loop
    try:
        fresh_client = hc.get_http_client()
        assert fresh_client is not stale_client
        await hc.close_http_client()

        hc._http_client = stale_client
        hc._http_client_loop = stale_loop
        await hc.close_http_client()
        assert hc._http_client is None
        assert hc._http_client_loop is None
        stale_client.aclose.assert_not_awaited()
    finally:
        await hc.close_http_client()
