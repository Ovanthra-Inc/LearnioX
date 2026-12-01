# LearnioX Backend Python Testing Audit

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal Software Quality Engineer (Python, FastAPI, Distributed Systems)  
**Skill Applied:** `python-testing-patterns` (`.agents/skills/python-testing-patterns/SKILL.md`)  
**Scope:** Full backend discovery and empirical test/coverage audit across `server-service`, `api-gateway`, `ai-service`, `live-service`, and `task-worker`.  

> [!IMPORTANT]
> **Measurement vs. Estimation Notice:** All test counts, execution timings, and statement coverage percentages in this report were **directly measured** via `pytest --cov=app --cov-report=term -q` after verifying external dependency isolation. No coverage numbers are fabricated or extrapolated.

---

## 1. Executive Summary & Service-Wise Maturity Assessment

| Service | Stack | Test Files | Tests Passed | Runtime (with `--cov`) | Measured Stmt Coverage | Maturity Rating | Key Risk |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **`server-service`** (+ `task-worker`) | FastAPI, SQLAlchemy 2, Alembic, Redis | 22 | **124 passed** | 36.48s | **54%** (12,897 stmts, 5,878 miss) | **Developing (2.5 / 5)** | Repositories at 15–42%; `deps.py` at 25%; core services at 18–51%; no `conftest.py` |
| **`api-gateway`** | FastAPI, HTTPX, SlowAPI, PyJWT | 3 | **24 passed** | 17.23s | **78%** (502 stmts, 111 miss) | **Solid (4.0 / 5)** | `telemetry.py` at 8%; Redis rate-limiter fallback tested via mock only |
| **`ai-service`** | FastAPI, Azure OpenAI, Gemini, Whisper | 7 | **44 passed** | 11.73s | **74%** (1,824 stmts, 466 miss) | **Moderate (3.2 / 5)** | Transcription (`router.py` 29%, `service.py` 43%, `whisper.py` 42%) and Curriculum/Video Intelligence (43–55%) under-tested |
| **`live-service`** | FastAPI, WebSockets, LiveKit, Redis Pub/Sub | 2 | **25 passed** | 5.90s | **53%** (2,304 stmts, 1,091 miss) | **Developing (2.4 / 5)** | `classroom_repository.py` 20%, `classroom.py` 29%, `ws.py` 38%, `community_connection_manager.py` 17%; no `conftest.py` |
| **`marketing-service`** | Placeholder (`README.md`, `.dockerignore`) | 0 | N/A | N/A | N/A | **N/A (No Python code)** | Placeholder service only |

### Headline Findings
1. **Coverage Illusion from Models & Schemas:** In `server-service`, all 22 ORM model files (96–100%) and 21 Pydantic schema files (98–100%) register high coverage simply by being imported. Meanwhile, **actual business logic and SQL queries are heavily under-tested** (repositories average ~21%, services ~42%, `app/api/deps.py` 25%).
2. **External Isolation & Razorpay Fix Verified:** Previously, `apps/server-service/tests/test_payment_integration.py` hit live `api.razorpay.com` because `.env` configured Razorpay credentials and `payment_service.provider` was not mocked. As of **WP-04**, `payment_service.provider.create_order`, `verify_signature`, and `verify_payment` are mocked with `AsyncMock`, and all **217 Python tests** across the 4 services pass offline.
3. **Missing Shared Test Infrastructure:** Neither `server-service` nor `live-service` has a `tests/conftest.py`. Tests duplicate `AsyncMock` DB/Redis fixtures and `app.dependency_overrides` boilerplate across files.
4. **Zero Real DB / Transaction Integration Tests:** No test suite executes `server-service` or `live-service` repository SQL queries against an actual PostgreSQL (or SQLite) database session; all repository methods are bypassed with `AsyncMock`.
5. **AsyncMock Warning Hygiene:** `apps/server-service/tests/test_search_engine.py` emits 3 `RuntimeWarning: coroutine 'AsyncMockMixin._execute_mock_call' was never awaited` warnings because `search_key` is a synchronous helper mocked or interacting with an `AsyncMock`.

---

## 2. Complete Backend Test Inventory

### 2.1 `apps/server-service/tests/` (22 files, 124 tests)
| Test File | Primary Scope | Test Type | External Mocking |
| :--- | :--- | :--- | :--- |
| `test_ai_institution_access.py` | Internal `/internal/institutions/{id}/ai-access` endpoint | Unit / API | `AsyncMock` DB |
| `test_assessment_ai_error.py` | Assessment AI upstream error propagation (502/503) | Unit / API | `AsyncMock` / `respx` |
| `test_auth_lifecycle.py` | Refresh token rotation, reuse detection, Google OAuth state, logout | Unit / Security | `AsyncMock` DB & Redis |
| `test_automations.py` | Institution automation rules and execution | Unit | `AsyncMock` |
| `test_community_lifecycle.py` | Community channels, messages, reactions, moderation | Unit | `AsyncMock` |
| `test_curriculum_multitenancy.py` | Multi-tenant isolation in curriculum modules/lessons | Unit / Security | `AsyncMock` |
| `test_email_service.py` | Email verification, password reset, SMTP dispatch fallback | Unit | `AsyncMock` / mock SMTP |
| `test_enrollment_and_progress.py` | Enrollment creation, lesson progress, completion | Unit | `AsyncMock` |
| `test_module_installation_migration.py` | `0003` module installation table migration logic | Unit / Migration | Mock Alembic |
| `test_module_installation_registry.py` | Module catalog (`rbac_catalog` / `module_installations`) | Unit | `AsyncMock` |
| `test_observability.py` | `/metrics`, structured JSON logging, health probes | Unit / API | `ASGITransport` |
| `test_payment_and_coupons.py` | Coupon validation, discounts, webhook signature checks | Unit | `AsyncMock` |
| `test_payment_hardening.py` | Distributed lock, refund idempotency, tenant-scoped history/stats, 500 webhook propagation | Unit / API | `AsyncMock` / `ASGITransport` |
| `test_payment_integration.py` | Full course purchase → verify → refund lifecycle | Integration (Mocked) | `AsyncMock` `provider` (fixed in WP-04) |
| `test_payment_provider.py` | Razorpay/Stripe/Mock provider HMAC & order abstraction | Unit | `MagicMock` / `AsyncMock` |
| `test_production_resilience.py` | Production config guards (`model_validator`), `/ready` 503 | Unit / API | `monkeypatch` |
| `test_product_analytics_and_experiments.py` | Funnel, retention, experiment bucketing | Unit | `AsyncMock` |
| `test_rbac_permissions.py` | `require_permission`, cross-tenant 403, catalog alignment | Unit / Security | `AsyncMock` |
| `test_search_engine.py` | Course search, global search, autocomplete (3 `RuntimeWarning`s) | Unit | `AsyncMock` |
| `test_security_regressions.py` | Storage auth, HLS traversal, worker `SIGTERM` drain, async `bcrypt`, cache invalidation, `TaskEnvelope` | Unit / Security | `AsyncMock` / `tmp_path` |
| `test_seed_service.py` | `is_database_empty`, `auto_seed_if_needed`, `SEED_ADMIN_PASSWORD` requirement | Unit | `AsyncMock` |
| `test_subscription_entitlements.py` | Platform plan limits and entitlement enforcement | Unit | `AsyncMock` |

### 2.2 `apps/api-gateway/tests/` (3 files, 24 tests)
| Test File | Primary Scope | Test Type | External Mocking |
| :--- | :--- | :--- | :--- |
| `conftest.py` | `sys.path` setup | Config | N/A |
| `test_gateway_routing_and_features.py` | Route resolution, `/health`, `/metrics` cardinality (`__unmatched__`, `target_service`), circuit breaker, `/ready` 503 | Unit / API | `respx.mock`, `AsyncMock` Redis |
| `test_proxy_auth.py` | JWT validation, cookie auth, header stripping (`X-User-*`, `X-Internal-Key`) | Unit / Security | `respx.mock` |
| `test_proxy_streaming.py` | SSE / chunked proxy streaming | Unit / API | `respx.mock` |

### 2.3 `apps/ai-service/tests/` (7 files, 44 tests)
| Test File | Primary Scope | Test Type | External Mocking |
| :--- | :--- | :--- | :--- |
| `conftest.py` | `auth_headers`, `autouse` `AI_PROVIDER="mock"`, `autouse` `mock_tenant_ai_access`, `async_client` | Shared Fixtures | `AsyncMock` |
| `test_assessment_engine.py` | Assessment generation/grading across types | Unit / API | `MockLLMProvider` |
| `test_auth_middleware.py` | `X-Internal-Key`, `X-User-ID`, `X-Institution-ID`, `/ready` 503, prod 500 redaction | Unit / Security | `ASGITransport` |
| `test_gemini_provider.py` | `GeminiProvider` config and error handling | Unit | `MagicMock` |
| `test_setup_agent.py` | `SetupAgentOrchestrator` plan generation (`system_prompt`), partial failure, upstream 400/ConnectError | Unit / API | `respx.mock`, `MockLLMProvider` |
| `test_tavily_search.py` | Web search helper | Unit | Mock HTTP |
| `test_transcription_pipeline.py` | Basic transcription service test | Unit | `AsyncMock` |
| `test_tutor_streaming.py` | SSE `/tutor/ask/stream` & `/tutor/ask` | Unit / API | `MockLLMProvider` |

### 2.4 `apps/live-service/tests/` (2 files, 25 tests)
| Test File | Primary Scope | Test Type | External Mocking |
| :--- | :--- | :--- | :--- |
| `test_live_classroom.py` | Join tickets (host/student/guest), waiting room, `media_token` withholding, enrollment check, whiteboard PUT auth | Unit | `AsyncMock` DB & `internal_client` |
| `test_ws_hub.py` | `ClassroomConnectionManager`, reaction batching, Redis reconnect, shutdown, community WS auth, `WHITEBOARD_STROKE`, `internal_client` caching, `/ready` 503 | Unit / WS | `AsyncMock` WebSocket & Redis |

---

## 3. 20-Point Backend Testing Audit & Gap Matrix

### 3.1 Measured Coverage Hotspots (Low-Coverage Modules)

| Service | Module / File | Measured Coverage | Gap & Business Impact |
| :--- | :--- | :---: | :--- |
| `server-service` | `app/api/deps.py` | **25%** (229/304 miss) | Auth token parsing, DB `is_active` recheck, `require_permission`, `require_module_enabled` edge paths largely untested via HTTP. |
| `server-service` | `app/repositories/*.py` (14 of 15 repos) | **15%–42%** | Real SQLAlchemy queries (`join`, `where`, pagination, `for_update`, constraints) are unverified against any DB engine. |
| `server-service` | `app/services/institution_service.py` & `member_service.py` | **18%** | Institution CRUD, soft delete/restore, branding, invite acceptance/revocation, member suspension paths unverified. |
| `server-service` | `app/services/assessment_service.py` | **27%** | Quiz/assignment submission grading, deadline checks, attempt limits, batch AI grading largely uncovered. |
| `server-service` | `app/services/storage_service.py` & `storage_provider.py` | **25% / 32%** | Upload validation, S3/local presigned URLs, `ffmpeg` HLS timeout/cleanup fallback untested. |
| `server-service` | `app/services/course_service.py` & `access_service.py` | **28% / 34%** | Course publish/archive workflows and entitlement checks (`PURCHASED` vs `MEMBERSHIP` vs `FREE`) under-tested. |
| `server-service` | `app/services/subscription_service.py` | **41%** | Plan checkout, upgrade/downgrade, cancellation, and webhook-driven quota sync need deeper failure-path coverage. |
| `server-service` | `app/oauth/google.py` | **30%** | Google OAuth token exchange, PKCE/state mismatch, and error handling largely uncovered. |
| `server-service` | `app/worker.py` & `app/core/task_queue.py` | **67% / 81%** | DLQ routing on max retries, unknown task names, `BackgroundTasks` fallback, and Redis reconnect untested end-to-end. |
| `live-service` | `app/ws/community_connection_manager.py` | **17%** | Community WS pub/sub fanout, disconnect cleanup, and Redis failure recovery untested. |
| `live-service` | `app/repositories/classroom_repository.py` | **20%** | Participant upsert, attendance reconciliation, poll vote uniqueness, Q&A upvote SQL queries untested. |
| `live-service` | `app/api/v1/endpoints/classroom.py` & `ws.py` | **29% / 38%** | Poll/Q&A/chat REST endpoints, `end_session` attendance calculation, and community WS message loop uncovered. |
| `ai-service` | `app/modules/transcription/router.py` & `service.py` | **29% / 43%** | Audio upload validation, chunking (`audio_utils.py` 40%), and Whisper timeout/error paths (`whisper.py` 42%) uncovered. |
| `ai-service` | `app/modules/curriculum/service.py` & `video_intelligence/service.py` | **43% / 55%** | Curriculum outline generation and video chaptering/summarization error paths untested. |
| `ai-service` | `app/providers/azure_foundry.py` & `gemini.py` | **66% / 66%** | Reasoning-model fallback (`temperature` / `max_completion_tokens`), 45s timeout, and retry exhaustion untested. |

### 3.2 Critical Business Workflow Test Matrix

| Workflow | Positive Path | Negative / AuthZ | Edge Case | Failure / Concurrency | Overall Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Auth Lifecycle (Signup, Login, Refresh, OAuth, Reset)** | Partial (mocked) | Partial (reuse, inactive user) | Weak (Google OAuth 30%) | Missing real DB race on refresh rotation | **Partial** |
| **Multi-Tenant RBAC & Module Gating** | Covered (unit) | Covered (`403` cross-tenant) | Partial | Missing cache invalidation e2e check after role edit | **Partial** |
| **Course Purchase, Razorpay/Stripe Webhook & Refund** | Covered (mocked) | Covered (`401`/`403`/IDOR) | Covered (refund idempotency) | Covered (Redis lock collision, 500 DB propagation) | **Strong (Mocked)** |
| **Platform Subscriptions & Entitlements** | Covered (unit) | Covered (quota exceeded) | Missing plan downgrade/proration | Missing checkout failure rollback | **Partial** |
| **Course Delivery, Curriculum & Progress** | Partial | Partial (`403` unenrolled) | Missing lesson/module reorder | Missing concurrent progress upsert | **Weak** |
| **Assessments (Create, Attempt, AI Grade)** | Partial | Missing student attempt limit | Missing late submission | Covered (AI 502/503 error propagation) | **Weak** |
| **Live Classroom, Waiting Room & WebSockets** | Covered (unit) | Covered (`WAITING` 4403, whiteboard 403) | Covered (`guest_allowed=False`) | Partial (WS pub/sub reconnect; missing `end_session` attendance) | **Moderate** |
| **AI Tutor SSE & Transcription** | Covered (tutor SSE) | Covered (`401`/`403` middleware) | Missing SSE disconnect test | Missing Whisper 60s timeout & Azure 45s timeout tests | **Weak** |
| **Background Worker (`task-worker`) & HLS Transcode** | Partial | N/A | Missing unknown task → DLQ | Covered (`SIGTERM` retry drain); missing `ffmpeg` timeout test | **Partial** |
| **API Gateway Proxy, Auth Claims & Circuit Breaker** | Covered | Covered (header strip, cookie/JWT) | Covered (`__unmatched__` metrics) | Covered (circuit breaker open/4xx, `/ready` 503) | **Strong** |

---

## 4. Detailed Audit Findings Across the 20 Dimensions

1. **Unit vs. Integration Balance:** ~92% of backend tests are mocked unit tests (`AsyncMock`/`MagicMock`). True DB integration tests (SQLite/PostgreSQL transactional rollback fixtures) are absent in `server-service` and `live-service`.
2. **API Endpoint Testing:** `api-gateway` and `ai-service` test endpoints via `httpx.AsyncClient(transport=ASGITransport(app=app))`. In `server-service`, most routers under `app/api/v1/endpoints/` (35+ files) are only exercised indirectly or not at all (51–76% import-only coverage).
3. **Database Repository & Transaction Testing:** Repositories (`15%–42%` coverage) have zero real SQL execution tests. Bugs like wrong column names, missing joins, or transaction flush/commit ordering cannot be caught by mocked unit tests.
4. **Authentication, Authorization & Multi-Tenancy:** Covered well in `test_auth_lifecycle.py`, `test_rbac_permissions.py`, `test_proxy_auth.py`, and `test_auth_middleware.py`. Gap: `institutions.py` and `members.py` endpoints lack end-to-end HTTP RBAC tests against `deps.require_permission`.
5. **Async & Concurrency Testing:** `test_payment_hardening.py` tests Redis distributed lock collision (`acquire_lock` returning `LockResult(False, "")`). Missing: concurrent refresh-token rotation race and concurrent enrollment/seat-limit tests.
6. **Redis & Background Worker Testing:** `worker.py` (`SIGTERM` drain) and `TaskEnvelope` (`traceparent`/`request_id`) have unit tests, but `DurableTaskQueue.enqueue` fallback to `BackgroundTasks`, DLQ routing, and `cache_delete_pattern` scanning have no integration tests.
7. **External Provider Mocking:**
   - **Razorpay / Stripe:** Verified offline (`test_payment_integration.py` fixed in WP-04).
   - **AI Providers:** `ai-service/tests/conftest.py` enforces `AI_PROVIDER="mock"` and mocks `get_tenant_check_client()` via `autouse=True` fixtures—exemplary pattern that `server-service` and `live-service` should adopt.
   - **SMTP / S3:** `email_service.py` (79%) is mocked; `storage_provider.py` S3/local fallback and `ffmpeg` subprocess timeout (`storage_service.py`) lack dedicated tests.
8. **WebSocket & SSE Testing:** Classroom WS handshake/admission/whiteboard and gateway SSE proxy streaming are tested. Missing: `community_connection_manager.py` (17%) pub/sub tests and `tutor/router.py` `is_disconnected()` cancellation test.
9. **Test Fixtures, Isolation & Performance:**
   - `server-service` and `live-service` lack `tests/conftest.py`.
   - Total suite runtime is fast (**~39s** without coverage, **~71s** with coverage across all 4 services), with zero network flakiness observed after WP-04.
   - `test_search_engine.py` produces 3 `RuntimeWarning`s (`coroutine 'AsyncMockMixin._execute_mock_call' was never awaited`) that should be cleaned up.

---

## 5. Recommended Pytest Architecture & Fixture Strategy

Following the `python-testing-patterns` skill:

### 5.1 Directory & Marker Structure (Per Service)
```text
apps/<service>/tests/
  conftest.py               # autouse isolation guards, async_client, db_session, fake_redis
  unit/                     # fast, zero-IO unit tests (@pytest.mark.unit)
  integration/              # SQLite/Postgres transactional DB + FastAPI router tests (@pytest.mark.integration)
```

### 5.2 Standardized `conftest.py` Guardrails (`server-service` & `live-service`)
1. **Autouse Network & Provider Guard:** Mirror `ai-service/tests/conftest.py` in `server-service/tests/conftest.py` and `live-service/tests/conftest.py`:
   - Force `ENVIRONMENT="test"`, `PAYMENT_PROVIDER="MOCK"`, `STORAGE_PROVIDER="local"`.
   - Block accidental outbound HTTP/SMTP in unit tests unless explicitly mocked via `respx` or `AsyncMock`.
2. **Transactional Async DB Fixture (for Repository Integration Tests):**
   - Provide an `async_db_session` fixture backed by an in-memory SQLite (`aiosqlite`) engine (for `live-service`) or ephemeral PostgreSQL test container in CI (for `server-service`, which uses `JSONB`/`ARRAY`), wrapping each test in a transaction that rolls back on teardown.
3. **Clean `app.dependency_overrides` Fixture:**
   - Yield a helper fixture `override_deps` that automatically executes `app.dependency_overrides.clear()` in `finally` so no test can leak overrides into subsequent tests.

---

## 6. Proposed Coverage Thresholds

Do not enforce arbitrary 90%+ targets immediately on services with 53–54% baseline; ratchet thresholds progressively in `pyproject.toml` / CI:

| Service | Current Measured | Phase 1 Gate (Immediate CI) | Phase 2 Target (Post-Backlog) | Critical Module Floor |
| :--- | :---: | :---: | :---: | :--- |
| **`api-gateway`** | 78% | **75%** | **85%** | `auth_claims.py`, `proxy.py` ≥ 90% |
| **`ai-service`** | 74% | **70%** | **82%** | `middleware/auth.py`, `setup_agent` ≥ 85% |
| **`server-service`** | 54% | **52%** | **75%** | `auth_service.py`, `payment_service.py`, `deps.py` ≥ 80% |
| **`live-service`** | 53% | **50%** | **75%** | `ws.py`, `classroom_service.py` ≥ 80% |

---

## 7. Prioritized Test Implementation Backlog

| Priority | Service | Target Module(s) | Recommended Test Type | Missing Scenarios to Add |
| :---: | :--- | :--- | :--- | :--- |
| **P0** | `server-service` | `tests/conftest.py`, `app/api/deps.py` | Fixture + Integration | Add `conftest.py` autouse isolation guards; test `get_current_user` (expired/revoked/inactive), `require_permission`, `require_module_enabled`. |
| **P0** | `server-service` | `app/services/assessment_service.py`, `app/api/v1/endpoints/attempts.py` | Unit + API | Attempt creation, max-attempt enforcement, deadline rejection, AI grading + fallback, score persistence. |
| **P0** | `server-service` | `app/services/institution_service.py`, `member_service.py`, `role_service.py` | Unit + Integration | Owner vs member RBAC, member suspension/removal + immediate Redis perm cache invalidation check. |
| **P1** | `live-service` | `app/ws/community_connection_manager.py`, `app/api/v1/endpoints/ws.py` | Unit (WS) | Community WS connect/disconnect, private channel 4401/4403, Redis pub/sub fanout, `LIVE_ACTIVE_WEBSOCKETS` gauge assertion. |
| **P1** | `live-service` | `app/repositories/classroom_repository.py`, `classroom_service.py` | Integration (SQLite) | `end_session` attendance reconciliation (`PRESENT` vs `LATE` vs `ABSENT`), poll voting uniqueness, Q&A upvotes. |
| **P1** | `server-service` | `app/services/storage_service.py`, `app/worker.py` | Unit | `ffmpeg` 120s `TimeoutError` + `proc.kill()` cleanup; `worker.py` unknown task → DLQ & `max_retries` exhaustion → DLQ. |
| **P1** | `ai-service` | `app/modules/transcription/*`, `providers/{azure_foundry,whisper}.py` | Unit + API | Whisper 60s timeout, Azure 45s timeout & reasoning-model parameter fallback, `tutor/router.py` `is_disconnected()` abort. |
| **P2** | `server-service` | `app/repositories/*` (top 6 repos) | Integration (Postgres CI) | Real SQL query execution for `course_repository`, `enrollment_repository`, `payment_repository`, `community_repository`, `role_repository`. |
| **P2** | `server-service` | `tests/test_search_engine.py` | Cleanup | Fix the 3 `RuntimeWarning: coroutine 'AsyncMockMixin._execute_mock_call' was never awaited` warnings. |
| **P3** | `api-gateway` & All | `app/core/telemetry.py` | Unit | Smoke test `setup_telemetry` with `OTEL_EXPORTER_OTLP_ENDPOINT` mocked to cover the OTLP initialization branch. |
