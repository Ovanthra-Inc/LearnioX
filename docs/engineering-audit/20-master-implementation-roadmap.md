# LearnioX Master Implementation Roadmap

**Date:** 2026-12-02  
**Author Role:** Principal Engineering Architect & Technical Lead  
**Work Package Range:** `WP-13` through `WP-36` (Sequenced after completed `WP-01`–`WP-12`)  
**Architecture Principle:** Incremental hardening of the existing 6-service + Nginx + PgBouncer + PostgreSQL 16 + Redis topology. **No complete rewrite and no unnecessary new services or frameworks.**

---

## 1. Execution Sequence & Dependency Overview

| Phase | Category | Work Packages | Release Gate |
| :--- | :--- | :--- | :--- |
| **Phase A** | **Critical Production Blockers (P0)** | `WP-13`, `WP-14`, `WP-15`, `WP-16`, `WP-17`, `WP-18` | **Required before any staging/prod deploy** |
| **Phase B** | **Foundational Resilience, Security & Multi-Worker State (P1)** | `WP-19`, `WP-20`, `WP-21`, `WP-22`, `WP-23`, `WP-24` | **Required before multi-replica prod** |
| **Phase C** | **Feature Completion & Frontend Hardening (P1–P2)** | `WP-25`, `WP-26`, `WP-27` | **Required for full SaaS GA** |
| **Phase D** | **Testing & E2E Quality Gates (P1–P2)** | `WP-28`, `WP-29`, `WP-30` | **Required before Phase E DB refactors** |
| **Phase E** | **Database, Async & Architectural Optimization (P2)** | `WP-31`, `WP-32`, `WP-33` | **Post-test-gate performance & hygiene** |
| **Phase F** | **CD, SLO Alerting & Supply-Chain Readiness (P1–P3)** | `WP-34`, `WP-35`, `WP-36` | **Automated CD & 24/7 SRE operations** |

---

## 2. Phase A — Critical Fixes (P0)

### `WP-13`: Preserve `X-Institution-ID` Header & Disable SSE Buffering at Edge/Ingress
- **Priority:** **P0** (Consolidates `CF-EDGE-01`, `DBG-01`, `K8S-02`)
- **Problem Statement:** All browser-initiated AI requests (AI Tutor SSE, Setup Agent, AI Assessments) fail behind Nginx and Kubernetes Ingress with HTTP `400 AI_INSTITUTION_REQUIRED`.
- **Verified Root Cause:** `apps/nginx/conf.d/default.conf:78` (`proxy_set_header X-Institution-ID "";`) and `deploy/helm/learniox/values.yaml:21` (`more_clear_input_headers ... "X-Institution-ID"`) strip the client-selected `X-Institution-ID` header before `api-gateway`, while `ai-service/app/middleware/auth.py:108-116` requires it. Ingress also lacks `proxy-buffering: "off"` for SSE.
- **Affected Services:** `nginx`, `deploy/helm/learniox`
- **Affected Files:** `apps/nginx/conf.d/default.conf:74-88`, `deploy/helm/learniox/values.yaml:14-21`, `deploy/helm/learniox/templates/ingress.yaml`
- **Relevant Installed Skills:** `k8s-manifest-generator`, `api-design-principles`
- **Proposed Solution:**
  1. Remove `proxy_set_header X-Institution-ID "";` from `apps/nginx/conf.d/default.conf:78`. Keep stripping `X-User-ID`, `X-User-Role`, `X-User-Email`, and `X-Internal-Key`.
  2. Remove `"X-Institution-ID"` from `more_clear_input_headers` in `deploy/helm/learniox/values.yaml:21`.
  3. Add `proxy_buffering off;` on `/api/v1/ai` (or Nginx SSE location) and `nginx.ingress.kubernetes.io/proxy-buffering: "off"` annotation in `values.yaml` / `ingress.yaml`.
- **Cross-Service Impact:** Unblocks `ai-service` behind `nginx` and Ingress; tenant authorization remains enforced by `ai-service` calling `server-service` `/api/v1/internal/institutions/{id}/ai-access`.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Restores documented contract; non-breaking.
- **Dependencies:** None (unblocks `WP-29` Playwright AI E2E).
- **Implementation Complexity:** Low (S).
- **Acceptance Criteria:** `POST /api/v1/ai/tutor/ask/stream` and `/api/v1/ai/setup-agent/plan` through `nginx:80` return `200` with `X-Institution-ID` intact; `X-User-ID` and `X-Internal-Key` remain stripped.
- **Test Requirements:** Unit/config lint (`nginx -t`, `helm template`), E2E Playwright test behind Nginx verifying AI Tutor SSE stream + header sanitization.
- **Verification Procedure:** Run `docker compose config -q`, `nginx -t`, `helm lint deploy/helm/learniox`, and curl `http://localhost/api/v1/ai/...` with `X-Institution-ID` + `Authorization: Bearer`.
- **Rollback Strategy:** Revert the two config lines in `default.conf` and `values.yaml`.

### `WP-14`: Replace Blocking `subprocess.run` in `ai-service` Transcription with Async Subprocess
- **Priority:** **P0** (Consolidates `CF-ASYNC-01`, `BLK-01`)
- **Problem Statement:** Video/audio transcription jobs block the entire `ai-service` asyncio event loop for up to 120 seconds, starving concurrent SSE/AI requests on the same worker.
- **Verified Root Cause:** `apps/ai-service/app/modules/transcription/audio_utils.py:112` calls synchronous `subprocess.run(cmd, ..., timeout=120)` inside `extract_audio_from_media`, invoked from `asyncio.create_task` in `router.py:57`.
- **Affected Services:** `ai-service`
- **Affected Files:** `apps/ai-service/app/modules/transcription/audio_utils.py:95-120`
- **Relevant Installed Skills:** `async-python-patterns`, `python-testing-patterns`
- **Proposed Solution:** Convert `extract_audio_from_media` to `async def` using `await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)` wrapped in `await asyncio.wait_for(proc.communicate(), timeout=120.0)`, calling `proc.kill()` + `await proc.wait()` on `asyncio.TimeoutError` (matching `server-service/app/services/storage_service.py:633`). Update callers in `transcription/service.py` to `await`.
- **Cross-Service Impact:** Prevents `ai-service` worker health/readiness stalls during transcription.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** None.
- **Implementation Complexity:** Low (S).
- **Acceptance Criteria:** Zero `subprocess.run` calls remain in `ai-service`; `ffmpeg` timeout kills child process and returns fallback path without blocking the event loop.
- **Test Requirements:** Unit test mocking `asyncio.create_subprocess_exec` verifying normal extraction, `TimeoutError` -> `proc.kill()`, and concurrent coroutine progress during extraction.
- **Verification Procedure:** Run `cd apps/ai-service && pytest -q`.
- **Rollback Strategy:** Revert `audio_utils.py` and `service.py` commit.

### `WP-15`: Repair Broken Alembic `0002` Index DDLs & Add `DIRECT_DATABASE_URL` Support
- **Priority:** **P0** (Consolidates `CF-DB-01`, `CF-DB-02`, `MIG-01`, `MIG-06`)
- **Problem Statement:** Running `alembic upgrade head` on a clean PostgreSQL 16 database crashes at revision `0002` with `UndefinedColumn`, and `alembic/env.py` routes DDL through PgBouncer transaction mode (`6432`) instead of direct Postgres (`5432`).
- **Verified Root Cause:** `apps/server-service/alembic/versions/0002_subscriptions_automations_analytics.py:34-44` creates indexes on non-existent columns (`institution_automations.is_active`, `analytics_events.institution_id/event_type`, `experiments.institution_id`). Both `server-service` and `live-service` `alembic/env.py` read `DATABASE_URL` (PgBouncer) instead of `DIRECT_DATABASE_URL`.
- **Affected Services:** `server-service`, `live-service`
- **Affected Files:** `apps/server-service/alembic/versions/0002_subscriptions_automations_analytics.py:34-45`, `apps/server-service/alembic/env.py`, `apps/live-service/alembic/env.py`, `.env.example`
- **Relevant Installed Skills:** `database-migration`, `sql-optimization-patterns`
- **Proposed Solution:**
  1. Fix `0002` index DDLs to `institution_automations(institution_id, is_enabled)`, `analytics_events(tenant_id, event_name, created_at)`, and remove/guard `idx_experiments_inst_status` (keep `IF NOT EXISTS`).
  2. Update `alembic/env.py` in both services to prefer `os.getenv("DIRECT_DATABASE_URL") or os.getenv("DATABASE_URL")`.
  3. Document `DIRECT_DATABASE_URL` in `.env.example`.
- **Cross-Service Impact:** Unblocks CI Postgres migration checks (`WP-17`) and Helm pre-upgrade migration `Job`s (`WP-16`).
- **Database Migration Requirements:** Repair `0002` idempotently; do not alter `0004` checksums.
- **API Compatibility Requirements:** None.
- **Dependencies:** None (unblocks `WP-16`, `WP-17`).
- **Implementation Complexity:** Low (S).
- **Acceptance Criteria:** Clean PostgreSQL 16 `alembic upgrade head` succeeds for both `server-service` and `live-service`, and `alembic check` reports zero drift.
- **Test Requirements:** CI integration job executing `alembic upgrade head` against a fresh PostgreSQL 16 container.
- **Verification Procedure:** Run `DIRECT_DATABASE_URL=postgresql+asyncpg://... alembic upgrade head && alembic check` on a fresh Postgres 16 DB.
- **Rollback Strategy:** Revert `0002` and `env.py` changes.

### `WP-16`: Add PgBouncer Helm Manifests & Align Per-Worker DB Pool Sizing
- **Priority:** **P0** (Consolidates `CF-K8S-01`, `CF-DB-03`, `K8S-01`)
- **Problem Statement:** Helm `values.yaml` enables `pgbouncer` (`PGBOUNCER_PORT: "6432"`), but `deploy/helm/learniox/templates/` has zero PgBouncer `Deployment`/`Service` templates, causing DNS failures on boot. Additionally, HPA max pods (`1,920` conns) exceed `maxClientConn: 1000`.
- **Verified Root Cause:** Missing `deployment-pgbouncer.yaml` and `Service` in `templates/`; `session.py` defaults `DB_POOL_SIZE=25, DB_MAX_OVERFLOW=15` (40 conns/worker).
- **Affected Services:** `deploy/helm/learniox`, `server-service`, `live-service`
- **Affected Files:** `deploy/helm/learniox/values.yaml:208-218`, `deploy/helm/learniox/templates/configmap.yaml`, new `deploy/helm/learniox/templates/deployment-pgbouncer.yaml`, `deploy/helm/learniox/templates/services.yaml`
- **Relevant Installed Skills:** `k8s-manifest-generator`, `database-migration`
- **Proposed Solution:**
  1. Add `deployment-pgbouncer.yaml` (conditional on `.Values.pgbouncer.enabled`, 2+ replicas, `scram-sha-256`, `pool_mode=transaction`, `ignore_startup_parameters=extra_float_digits`, PDB + resource limits) and `pgbouncer` `Service` on port `6432`.
  2. Set `DB_POOL_SIZE: "10"` and `DB_MAX_OVERFLOW: "5"` in Helm `configmap.yaml` (keeping Compose defaults or aligning them) so max HPA pods stay under `maxClientConn`.
- **Cross-Service Impact:** Enables `server-service`, `task-worker`, and `live-service` to connect to PostgreSQL in Kubernetes.
- **Database Migration Requirements:** None (Alembic jobs use `DIRECT_DATABASE_URL` per `WP-15`).
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-15`.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** `helm template` renders `pgbouncer` Deployment & Service cleanly; `helm lint` and `kubeconform` pass with 0 errors.
- **Test Requirements:** `helm lint`, `helm template | kubeconform -strict`.
- **Verification Procedure:** Render Helm chart with `pgbouncer.enabled=true` and inspect generated `Deployment`, `Service`, and `ConfigMap`.
- **Rollback Strategy:** Revert Helm chart changes.

### `WP-17`: Harden `.github/workflows/ci.yml` (Python 3.11, Lint, Security Scan, Postgres Alembic, Helm Lint)
- **Priority:** **P0** (Consolidates `CF-CICD-01`)
- **Problem Statement:** Current CI runs Python `3.12` (Dockerfiles use `3.11-slim`), skips linting, has no secret/vulnerability scanning, never tests Alembic against PostgreSQL 16, and never validates Helm/Compose configs.
- **Verified Root Cause:** `.github/workflows/ci.yml:28` specifies `"3.12"` and only runs `pytest -q` (SQLite) + `client-service` install.
- **Affected Services:** All services, CI/CD
- **Affected Files:** `.github/workflows/ci.yml`, new `.github/workflows/security.yml`
- **Relevant Installed Skills:** `deployment-pipeline-design`, `secrets-management`
- **Proposed Solution:**
  1. Align `python-version` to `"3.11"` (matching `apps/*/Dockerfile`).
  2. Add `dorny/paths-filter` monorepo change detection (with `server-service` triggering downstream `live-service` & `ai-service` tests).
  3. Add `ruff check` + `npm run lint` (`next lint`) + `npx tsc --noEmit` + `npm run build`.
  4. Add PostgreSQL 16 service container job running `alembic upgrade head && alembic check` for `server-service` and `alembic upgrade head && alembic downgrade base && alembic upgrade head` for `live-service`.
  5. Add `helm lint deploy/helm/learniox`, `kubeconform`, and `docker compose config -q`.
  6. Add `security.yml` with `gitleaks`, `pip-audit`, `npm audit --audit-level=high`, and `bandit`.
- **Cross-Service Impact:** Prevents broken migrations, Python version drift, TypeScript build breaks, and secret leaks from merging.
- **Database Migration Requirements:** Validates `WP-15`.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-15` (so Postgres Alembic job passes), `WP-16` (so Helm lint passes).
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** All CI jobs pass on `main` PRs; `DBG-RV-01` and `DBG-RV-03` are verified green in CI.
- **Test Requirements:** Workflow syntax validation (`actionlint` / GitHub Actions run).
- **Verification Procedure:** Open PR / run `act` or GitHub Actions and verify all 6 checks pass.
- **Rollback Strategy:** Revert `.github/workflows/` changes.

### `WP-18`: Add `task-worker` Prometheus `/metrics` Endpoint & Infra Exporter Configs
- **Priority:** **P0** (Consolidates `CF-OBS-01`)
- **Problem Statement:** `task-worker` exposes no Prometheus `/metrics` endpoint, leaving queue depth, task failure rate, and DLQ growth invisible; DB/Redis/Nginx exporters are also absent.
- **Verified Root Cause:** `apps/server-service/app/worker.py` initializes structured JSON logging and OTel spans (`WP-10`) but never starts a `prometheus_client` HTTP server or records worker counters/histograms.
- **Affected Services:** `task-worker` (`server-service`), `docker-compose.yml` / `deploy/helm/learniox`
- **Affected Files:** `apps/server-service/app/worker.py`, `apps/server-service/app/core/metrics.py`, `deploy/helm/learniox/templates/`
- **Relevant Installed Skills:** `slo-implementation`, `distributed-tracing`
- **Proposed Solution:**
  1. Add `learniox_worker_tasks_total{task_name,status}`, `learniox_worker_task_duration_seconds{task_name}`, `learniox_worker_dlq_total{task_name}`, and `learniox_worker_queue_depth{queue}` to `metrics.py` and expose via `prometheus_client.start_http_server(port=9091)` inside `worker.py` startup.
  2. Add Helm `ServiceMonitor` / sidecar or documented exporter values for `postgres_exporter`, `pgbouncer_exporter`, `redis_exporter`, and `nginx-prometheus-exporter`.
- **Cross-Service Impact:** Enables `WP-35` SLO burn-rate & DLQ alerting without changing worker queue semantics.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None (metrics port `9091` internal only).
- **Dependencies:** None.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** `GET http://task-worker:9091/metrics` returns Prometheus exposition format with task counts, durations, queue depth, and DLQ counters.
- **Test Requirements:** Unit test in `server-service` verifying worker task execution increments `learniox_worker_tasks_total` and DLQ routing increments `learniox_worker_dlq_total`.
- **Verification Procedure:** Run `pytest` for worker metrics and scrape `:9091/metrics` in Docker Compose.
- **Rollback Strategy:** Disable `start_http_server` call in `worker.py`.

---

## 3. Phase B — Foundational Improvements, Security & Multi-Worker State (P1)

### `WP-19`: Production Config Guards (`model_validator`), Secret Rotation (`*_PREVIOUS`) & 500 Sanitization
- **Priority:** **P1** (Consolidates `CF-SEC-02`, `CF-SEC-03`)
- **Problem Statement:** `api-gateway`, `ai-service`, and `live-service` `config.py` lack production `model_validator`s (`DEBUG=True` and optional `INTERNAL_API_KEY` allowed in prod), `ai-service` leaves `/docs` open and leaks `str(exc)` in 500s (`live-service` too), and no dual-key rotation is supported.
- **Verified Root Cause:** Missing Pydantic `model_validator(mode="after")` in `api-gateway`, `ai-service`, `live-service`; `app/main.py` unhandled exception handlers return `str(exc)`; single-key config for `SECRET_KEY`, `INTERNAL_API_KEY`, and webhook secrets.
- **Affected Services:** `api-gateway`, `ai-service`, `live-service`, `server-service`
- **Affected Files:** `apps/{api-gateway,ai-service,live-service,server-service}/app/core/config.py`, `apps/{ai-service,live-service}/app/main.py`
- **Relevant Installed Skills:** `secrets-management`, `error-handling-patterns`, `fastapi-patterns`
- **Proposed Solution:**
  1. Add production `model_validator` to `api-gateway`, `ai-service`, and `live-service` enforcing `DEBUG=False`, non-empty `INTERNAL_API_KEY` (≥32 chars), and non-default secrets when `ENVIRONMENT=production`.
  2. Disable `/docs` and `/redoc` in `ai-service` when `ENVIRONMENT == "production"`, and sanitize 500 responses in `ai-service` & `live-service` (plus unified 404/422 error envelope matching `server-service`).
  3. Add optional `*_PREVIOUS` settings (`SECRET_KEY_PREVIOUS`, `INTERNAL_API_KEY_PREVIOUS`, `WEBHOOK_SECRET_PREVIOUS`) checked as fallback during verification.
- **Cross-Service Impact:** Enables zero-downtime key rotation across all 4 Python services; requires rotating any legacy credentials from Git commit `33777ef`.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** 404/422 error envelope alignment across `ai-service` and `live-service` (`{"error": {"code", "message", "request_id"}}`).
- **Dependencies:** None.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Booting any service with `ENVIRONMENT=production` and `DEBUG=True` or missing `INTERNAL_API_KEY` fails fast; 500s never contain `str(exc)` in prod; dual-key verification accepts both current and `_PREVIOUS` keys.
- **Test Requirements:** Unit tests for prod `model_validator` rejection, sanitized 500 responses, and dual-key JWT/internal-key rotation.
- **Verification Procedure:** Run `pytest` across all 4 services.
- **Rollback Strategy:** Revert config/main changes.

### `WP-20`: Migrate `client-service` Auth Tokens from `localStorage` to `HttpOnly` Cookies + CSRF
- **Priority:** **P1** (Consolidates `CF-SEC-01`)
- **Problem Statement:** `client-service` stores `access_token` and `refresh_token` in `localStorage`, exposing user/admin sessions to XSS exfiltration.
- **Verified Root Cause:** `apps/client-service/src/lib/api/client.ts:33,87-104`, `src/hooks/useAuth.ts`, and `src/store/slices/authSlice.ts` read/write tokens in `localStorage`.
- **Affected Services:** `server-service`, `api-gateway`, `client-service`
- **Affected Files:** `apps/server-service/app/api/v1/endpoints/auth.py`, `apps/api-gateway/app/core/auth_claims.py`, `apps/client-service/src/lib/api/client.ts`, `src/hooks/useAuth.ts`, `src/store/slices/authSlice.ts`
- **Relevant Installed Skills:** `auth-implementation-patterns`, `vercel-react-best-practices`
- **Proposed Solution:**
  1. Ensure `server-service` sets `HttpOnly; Secure; SameSite=Lax` cookies for `access_token` and `refresh_token` (plus double-submit `csrf_token` cookie on state-changing requests) and clears them on `/auth/logout`.
  2. Switch `apiClient` (`client.ts`) to `withCredentials: true` and send `X-CSRF-Token` header; remove `localStorage` token persistence from `useAuth.ts` and `authSlice.ts` (keep Bearer header support on backend for API/mobile/E2E clients).
- **Cross-Service Impact:** Coordinated update across `server-service`, `api-gateway`, and `client-service`; AI Tutor SSE (`ai-tutor-drawer.tsx`) uses `credentials: "include"`.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Maintain Bearer token support alongside cookies for backward compatibility.
- **Dependencies:** `WP-19`.
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** Browser login/refresh/logout works with zero `access_token`/`refresh_token` keys in `localStorage`; cross-site POST without CSRF fails with `403`.
- **Test Requirements:** Backend cookie/CSRF unit tests + Playwright `@smoke` auth/refresh/logout test.
- **Verification Procedure:** Inspect browser `Application -> Cookies` & `LocalStorage` during Playwright auth suite.
- **Rollback Strategy:** Re-enable Bearer header fallback in `client.ts` while keeping backend cookie support.

### `WP-21`: Externalize Multi-Worker In-Memory State to Redis (`ai-service`, `api-gateway`, `server-service`, `live-service`)
- **Priority:** **P1** (Consolidates `CF-ASYNC-02`)
- **Problem Statement:** Process-local state (`_user_rate_limits`, `CircuitBreaker`, `SlowAPI`, `session_clocks`/`reaction_buffer`) diverges across `--workers 4` and Kubernetes HPA pods.
- **Verified Root Cause:** `ai-service/app/middleware/auth.py:17`, `api-gateway/app/router/proxy.py:88`, `server-service/app/main.py:41` (`Limiter` without `storage_uri`), and `live-service/app/ws/connection_manager.py:31-33` store mutable state in Python dicts.
- **Affected Services:** `ai-service`, `api-gateway`, `server-service`, `live-service`
- **Affected Files:** `apps/ai-service/app/middleware/auth.py`, `apps/ai-service/app/core/redis_client.py`, `apps/api-gateway/app/router/proxy.py`, `apps/server-service/app/main.py`, `apps/live-service/app/ws/connection_manager.py`
- **Relevant Installed Skills:** `async-python-patterns`, `architecture-patterns`
- **Proposed Solution:**
  1. Pass `storage_uri=settings.REDIS_URL` to `SlowAPI` `Limiter` in `server-service/app/main.py`.
  2. Replace `_user_rate_limits` in `ai-service/middleware/auth.py` with async Redis `INCR` + `EXPIRE` sliding window (with in-memory fallback if Redis is unreachable).
  3. Share `CircuitBreaker` state in `api-gateway` via Redis key (with fast local TTL cache) and store `live-service` `session_clocks` in Redis hashes.
- **Cross-Service Impact:** Ensures consistent rate-limiting and circuit-breaker behavior across all Uvicorn workers and K8s replicas.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-22` (async Redis client in `ai-service`).
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Rate limits and circuit breaker states are shared across 2+ worker processes.
- **Test Requirements:** Unit tests with mocked Redis + multi-worker integration test.
- **Verification Procedure:** Run `--workers 2` and verify rate-limit/breaker state synchronization.
- **Rollback Strategy:** Revert to process-local dicts via feature flag / commit revert.

### `WP-22`: Fix Connection Leaks, Pooled `httpx.AsyncClient` (`live-service`), Untracked Tasks & Redis `noeviction`
- **Priority:** **P1** (Consolidates `CF-ASYNC-03`, `CF-ASYNC-04`, `CF-RES-03`)
- **Problem Statement:** `live-service/internal_client.py:55` creates a new `httpx.AsyncClient` per request; `ai-service/assessments/router.py` and `api-gateway/main.py` leak ad-hoc Redis clients on exception; `assessment_service.py` uses fire-and-forget `asyncio.create_task`; Compose Redis uses `allkeys-lru`, risking eviction of `learniox:tasks:*` and `lock:purchase:*` (which also fails open).
- **Verified Root Cause:** Missing module-level pooled `httpx.AsyncClient` in `live-service`, missing `try...finally` on ad-hoc `Redis.from_url`, `create_task` instead of `DurableTaskQueue.enqueue`, and `allkeys-lru` in `docker-compose.yml:37`.
- **Affected Services:** `live-service`, `ai-service`, `api-gateway`, `server-service`, `docker-compose.yml`
- **Affected Files:** `apps/live-service/app/services/internal_client.py:55`, `apps/live-service/app/main.py`, `apps/ai-service/app/modules/assessments/router.py:77-88`, `apps/api-gateway/app/main.py:120-122`, `apps/server-service/app/services/assessment_service.py:850,980`, `apps/server-service/app/cache/redis_client.py:217-219`, `docker-compose.yml:37`
- **Relevant Installed Skills:** `async-python-patterns`, `error-handling-patterns`
- **Proposed Solution:**
  1. Reuse a module-level `httpx.AsyncClient` in `live-service/internal_client.py`, closed on lifespan shutdown.
  2. Reuse app-lifespan async Redis clients in `ai-service` and `api-gateway` (or wrap in `try...finally: await r.aclose()`).
  3. Route `assessment_service.py:850,980` background grading to `DurableTaskQueue.enqueue(...)` and track `transcription/router.py:57` tasks in a strong-reference `set` drained on shutdown.
  4. Set Redis `--maxmemory-policy noeviction` for queues/locks in `docker-compose.yml:37` and fail closed (`503`) on `lock:purchase:*` when Redis is down.
- **Cross-Service Impact:** Eliminates FD/socket exhaustion and silent task/lock loss.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** None.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Zero per-request `httpx.AsyncClient` instantiations; zero leaked Redis connections; `assessment_service` enqueues durable tasks; Redis `noeviction` active.
- **Test Requirements:** Unit tests for `internal_client` reuse, `lock:purchase:*` fail-closed `503`, and `DurableTaskQueue` task dispatch.
- **Verification Procedure:** Run `pytest` across all 4 services + `docker compose config -q`.
- **Rollback Strategy:** Revert individual service commits.

### `WP-23`: Fix `InterServiceCircuitBreaker` Recovery, Saga Compensation & LLM Provider Timeouts
- **Priority:** **P1** (Consolidates `CF-RES-02`)
- **Problem Statement:** `InterServiceCircuitBreaker` (`setup_agent/orchestrator.py:24-46`) never recovers once tripped (no `recovery_timeout`/half-open state), multi-step provisioning lacks saga compensation, and `AzureAIFoundryProvider` / `WhisperTranscriptionProvider` lack explicit client timeouts/retries.
- **Verified Root Cause:** Custom breaker class omits `last_failure_time` / half-open probe; `orchestrator.py` has no rollback on partial failure; `azure_foundry.py:46-59` and `whisper.py:29` omit explicit timeout/close lifecycle.
- **Affected Services:** `ai-service`, `server-service`
- **Affected Files:** `apps/ai-service/app/modules/setup_agent/orchestrator.py:24-46`, `apps/ai-service/app/providers/{azure_foundry,whisper}.py`, `apps/ai-service/app/middleware/auth.py` (cache `/ai-access` briefly in Redis)
- **Relevant Installed Skills:** `error-handling-patterns`, `microservices-architect`
- **Proposed Solution:**
  1. Add `recovery_timeout=30.0` + `HALF_OPEN` state to `InterServiceCircuitBreaker` and compensating cleanup on partial setup-agent failures.
  2. Configure explicit `timeout=45.0` (Azure/Gemini) and `timeout=60.0` (Whisper) + `close()` on lifespan shutdown.
  3. Cache `server-service` `/internal/institutions/{id}/ai-access` in Redis for `30s` inside `ai-service/middleware/auth.py` to break per-request synchronous circularity.
- **Cross-Service Impact:** Prevents permanent `ai-service` lockout after transient `server-service` blips and reduces internal `/ai-access` traffic.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-22`.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Breaker transitions `OPEN -> HALF_OPEN -> CLOSED` after `recovery_timeout`; provider timeouts trigger clean fallback/error.
- **Test Requirements:** Unit tests for breaker state transitions, saga compensation, and mocked 45s/60s provider timeouts.
- **Verification Procedure:** Run `cd apps/ai-service && pytest -q`.
- **Rollback Strategy:** Revert `orchestrator.py`, `providers/`, and `middleware/auth.py`.

### `WP-24`: Harden Kubernetes SecurityContext, NetworkPolicy, Pre-Upgrade Alembic Jobs & S3 Uploads
- **Priority:** **P1** (Consolidates `CF-K8S-02`, `CF-K8S-03`)
- **Problem Statement:** Helm `uploads-pvc` uses `ReadWriteMany` on `storageClassName: "standard"` (stalling multi-replica `server-service`/`task-worker` in `ContainerCreating`), pods lack `securityContext` & `NetworkPolicy`, and Alembic migrations are not automated on upgrade.
- **Verified Root Cause:** `deploy/helm/learniox/templates/services.yaml:88-90` sets `RWX` + `standard`; `deployment-*.yaml` omit `securityContext` and dedicated `ServiceAccount`; no `pre-upgrade` migration `Job` exists.
- **Affected Services:** `deploy/helm/learniox`, `ai-service` (transcription storage)
- **Affected Files:** `deploy/helm/learniox/values.yaml`, `deploy/helm/learniox/templates/{deployment-*,services,configmap}.yaml`, new `templates/{job-migrate.yaml,networkpolicy.yaml,serviceaccount.yaml}`
- **Relevant Installed Skills:** `k8s-manifest-generator`, `database-migration`
- **Proposed Solution:**
  1. Default production Helm config to `STORAGE_PROVIDER=s3` (removing `RWX` `standard` PVC deadlock, or make `uploads-pvc` `storageClassName` configurable for true `RWX` EFS/AzureFiles).
  2. Add Pod/Container `securityContext` (`runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, `seccompProfile: RuntimeDefault`) to all Deployments.
  3. Add dedicated `ServiceAccount` (`automountServiceAccountToken: false`) and `NetworkPolicy` isolating Postgres/Redis/PgBouncer ingress.
  4. Add `helm.sh/hook: pre-upgrade,pre-install` `Job` running `server-service` then `live-service` `alembic upgrade head` using `DIRECT_DATABASE_URL`.
- **Cross-Service Impact:** Unblocks safe multi-replica Kubernetes deployments.
- **Database Migration Requirements:** Automates `WP-15` in Helm.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-15`, `WP-16`.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** `helm lint` and `kubeconform` pass; zero pods mount default SA token or run privileged; migration `Job` executes before rollout.
- **Test Requirements:** `helm lint`, `helm template | kubeconform -strict`.
- **Verification Procedure:** Validate rendered manifests with `helm template` and `kubeconform`.
- **Rollback Strategy:** Revert Helm chart commit.

---

## 4. Phase C — Feature Completion & Frontend Hardening (P1–P2)

### `WP-25`: Fix Live Waiting-Room Admission Polling (`DBG-02`)
- **Priority:** **P1** (Consolidates `CF-RES-01`, `DBG-02`)
- **Problem Statement:** Students placed in the live classroom waiting room never receive `ADMISSION_UPDATE` after `WP-05` rejected `WAITING` WebSocket connections with `4403`.
- **Verified Root Cause:** `apps/live-service/app/api/v1/endpoints/ws.py:109-111` closes `WAITING` tickets with `4403`, while `apps/client-service/src/app/live/[classId]/page.tsx:134-144` still relies on `useClassroomSocket.ts:134` to receive `ADMISSION_UPDATE`.
- **Affected Services:** `client-service`, `live-service`
- **Affected Files:** `apps/client-service/src/app/live/[classId]/page.tsx:134-144`, `apps/client-service/src/hooks/useClassroomSocket.ts`
- **Relevant Installed Skills:** `vercel-react-best-practices`, `e2e-testing-patterns`
- **Proposed Solution:** In `live/[classId]/page.tsx`, do not open `useClassroomSocket` while `joinState === 'waiting'`. Instead, poll `POST /api/v1/live/classrooms/{id}/join-ticket` every 4 seconds (with `useEffect` cleanup) until `admission_status === 'ADMITTED'` (then connect WS + LiveKit/WebRTC) or `'DENIED'`.
- **Cross-Service Impact:** Restores end-to-end waiting room -> admission -> live classroom flow without weakening `WP-05` WS security.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Uses existing `POST /classrooms/{id}/join-ticket` endpoint.
- **Dependencies:** None.
- **Implementation Complexity:** Low (S).
- **Acceptance Criteria:** Student in waiting room automatically enters classroom within 4s of instructor approval without WS `4403` retry loops.
- **Test Requirements:** Playwright multi-context E2E test (`instructor` + `student` contexts) verifying wait -> admit -> WS connected.
- **Verification Procedure:** Run Playwright live-classroom spec.
- **Rollback Strategy:** Revert `live/[classId]/page.tsx`.

### `WP-26`: Remove Frontend Mock Fallbacks & Wire Course Checkout + Coupon Validation
- **Priority:** **P1** (Consolidates `CF-FE-01`, `CF-FE-02`, `DBG-04`, `DBG-05`)
- **Problem Statement:** `/admin` and `/courses/[id]/learn` silently fall back to `MOCK_INSTITUTIONS` and `COURSE_PLAYLIST_DATA` on API errors; course checkout & coupon validation (`/coupons/validate`, `/payments/purchase`, `/payments/create`) have zero UI callers; Stripe test-card UI shortcut is exposed unconditionally.
- **Verified Root Cause:** Prototype constants left in `admin/page.tsx:74,164,181` and `learn/page.tsx:64,213`; checkout modal on `courses/[id]/page.tsx` not wired to payment endpoints; test-card UI not gated by `NEXT_PUBLIC_PAYMENT_PROVIDER === "MOCK"`.
- **Affected Services:** `client-service`
- **Affected Files:** `apps/client-service/src/app/admin/page.tsx`, `apps/client-service/src/app/courses/[id]/learn/page.tsx`, `apps/client-service/src/app/courses/[id]/page.tsx`
- **Relevant Installed Skills:** `vercel-react-best-practices`, `api-design-principles`
- **Proposed Solution:**
  1. Remove `MOCK_INSTITUTIONS` and `COURSE_PLAYLIST_DATA`; render explicit error + retry UI states.
  2. Wire course enrollment modal (`courses/[id]/page.tsx`) to `POST /api/v1/coupons/validate`, `POST /api/v1/payments/purchase`, and `POST /api/v1/payments/create` (disabling submit during `isPending` and passing `Idempotency-Key`).
  3. Gate Stripe test-card UI behind `process.env.NEXT_PUBLIC_ENABLE_TEST_CARDS === "true"`.
- **Cross-Service Impact:** Completes paid course enrollment journey against `server-service`.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Uses existing `server-service` coupon/payment endpoints.
- **Dependencies:** `WP-17` (for `tsc --noEmit` & `next build` verification).
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Backend 500s surface retry UI instead of fake data; coupon validation & course purchase succeed end-to-end; test-card UI hidden in prod builds.
- **Test Requirements:** Playwright `@smoke` test for course checkout + coupon validation and error-state rendering.
- **Verification Procedure:** `npm run build` + Playwright billing spec.
- **Rollback Strategy:** Revert `client-service` page edits.

### `WP-27`: Complete Remaining Stubs & Admin Superadmin Fixes (`CF-FE-03`, `CF-ARCH-02`)
- **Priority:** **P2** (Consolidates `CF-FE-03`, `CF-EDGE-02`, `CF-ARCH-02`)
- **Problem Statement:** `GET /members/activity` returns `501`, `LiveKitMediaProvider.end_room`/`start_recording` are stubs, `courses/[id]/learn` has 85% auto-pass quiz & static tabs, `admin` approve/suspend returns `403` for non-owner superadmins (`institution_service.py:169-187`), `nginx` lacks `:443` TLS block, and dead files/catalog drift remain.
- **Verified Root Cause:** Incomplete Phase 1 stubs and dead scaffolding across `server-service`, `live-service`, `client-service`, `ai-service`, and `api-gateway`.
- **Affected Services:** `server-service`, `live-service`, `client-service`, `ai-service`, `api-gateway`, `nginx`
- **Affected Files:** `apps/server-service/app/api/v1/endpoints/members.py:121-136`, `app/services/institution_service.py:169-187`, `apps/live-service/app/services/media_provider.py:137-143`, `apps/client-service/src/app/{courses/[id]/learn,admin,dashboard/support}/page.tsx`, `apps/nginx/conf.d/default.conf`, `apps/api-gateway/app/plugins/catalog.py`
- **Relevant Installed Skills:** `fastapi-patterns`, `vercel-react-best-practices`
- **Proposed Solution:** Implement `GET /members/activity` (or remove dead UI call), allow platform superadmin in `institution_service.py` approve/suspend, replace static UI tabs/auto-pass with real API calls or feature flags, implement `LiveKitMediaProvider.end_room`, add TLS `:443` server block template to `nginx`, and prune dead files (`tavily_search.py`, `base_task.py`, `schemas/assessment.py`, `useAnalytics.ts`, `useExperiments.ts`) + sync `catalog.py` with `manifest.json`.
- **Cross-Service Impact:** Eliminates `501`s, `403`s for superadmins, and dead code.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Non-breaking.
- **Dependencies:** `WP-26`.
- **Implementation Complexity:** Medium-High (L).
- **Acceptance Criteria:** Zero `501` endpoints in active UI flows; superadmin institution approve/suspend passes; dead files removed.
- **Test Requirements:** Unit tests for `institution_service` superadmin + `members/activity`; `pytest` + `npm run build`.
- **Verification Procedure:** Run full `pytest` + `npm run build`.
- **Rollback Strategy:** Revert per-feature commits.

---

## 5. Phase D — Testing & Quality Gates (P1–P2)

### `WP-28`: Shared Python `conftest.py`, Critical Unit Coverage (`deps.py`, `live-service`, `ai-service`) & Warning Cleanup
- **Priority:** **P1** (Consolidates `CF-TEST-01`, `DBG-06`)
- **Problem Statement:** `server-service` (54%) and `live-service` (53%) lack `tests/conftest.py`; critical auth/tenant files (`deps.py` 25%, `institution_service.py` 18%, `community_connection_manager.py` 17%) are severely under-tested; `test_search_engine.py` emits 3 `RuntimeWarning`s.
- **Verified Root Cause:** Duplicated `AsyncMock` setup across test files and missing unit tests for RBAC/tenant/WS/transcription paths.
- **Affected Services:** `server-service`, `live-service`, `ai-service`
- **Affected Files:** New `apps/server-service/tests/conftest.py`, new `apps/live-service/tests/conftest.py`, `apps/server-service/tests/test_search_engine.py`, new unit tests for `deps.py`, `institution_service.py`, `assessment_service.py`, `community_connection_manager.py`, `transcription/*`
- **Relevant Installed Skills:** `python-testing-patterns`
- **Proposed Solution:**
  1. Create `conftest.py` in `server-service` and `live-service` with `autouse` `ENVIRONMENT="test"`, `PAYMENT_PROVIDER="MOCK"`, `STORAGE_PROVIDER="local"`, outbound HTTP/SMTP guards, and `override_deps` cleanup fixture.
  2. Fix the 3 `AsyncMock` `RuntimeWarning`s in `test_search_engine.py`.
  3. Add unit tests for `deps.py` (`get_current_user`, `require_permission`, `require_module_enabled`), `institution_service.py`, `assessment_service.py`, `community_connection_manager.py`, `classroom_service.py` (`end_session`), and `ai-service/transcription/*`.
- **Cross-Service Impact:** Provides safe regression net before `WP-31`–`WP-33`.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** None.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Zero `RuntimeWarning`s in `pytest`; `server-service` ≥ 65%, `live-service` ≥ 65%, `ai-service` ≥ 80% statement coverage.
- **Test Requirements:** `pytest --cov=app --cov-fail-under=...` in all services.
- **Verification Procedure:** Run `pytest --cov=app -W error::RuntimeWarning` in each service.
- **Rollback Strategy:** Test-only changes; revert test files if needed.

### `WP-29`: Establish Playwright E2E Suite (`@smoke` & `@nightly`) in `client-service`
- **Priority:** **P1** (Consolidates `CF-CICD-02` E2E)
- **Problem Statement:** `client-service` has 0 automated tests (no Playwright, Vitest, or Jest), leaving all 30 Next.js routes and cross-service flows unverified.
- **Verified Root Cause:** No test runner configured in `apps/client-service/package.json`.
- **Affected Services:** `client-service` (+ full stack in Compose test profile)
- **Affected Files:** `apps/client-service/package.json`, new `apps/client-service/playwright.config.ts`, new `apps/client-service/e2e/{fixtures,pages,specs}/*.ts`
- **Relevant Installed Skills:** `e2e-testing-patterns`
- **Proposed Solution:** Install `@playwright/test` and implement Page Object Models + `@smoke` specs covering: (1) Login/401 refresh/logout, (2) Institution switching & cross-tenant isolation, (3) `/admin` role guard, (4) AI Tutor SSE & Setup Agent behind Nginx (`WP-13`), (5) Live classroom waiting room (`WP-25`), and (6) Course checkout (`WP-26`) & certificate download.
- **Cross-Service Impact:** Validates full-stack integration across `nginx` -> `api-gateway` -> `server-service`/`ai-service`/`live-service`.
- **Database Migration Requirements:** Uses `ENVIRONMENT=test`, `AUTO_SEED=False`, ephemeral test DB.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-13`, `WP-25`, `WP-26`.
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** `npx playwright test --grep @smoke` passes deterministically in Docker Compose test profile.
- **Test Requirements:** `@smoke` suite integrated into CI.
- **Verification Procedure:** Run `docker compose -f docker-compose.yml up -d` (test env) + `npx playwright test --grep @smoke`.
- **Rollback Strategy:** Revert `e2e/` and `playwright.config.ts`.

### `WP-30`: PostgreSQL Repository Integration Tests & Coverage Gate Ratchet
- **Priority:** **P2** (Consolidates `CF-TEST-01` Postgres integration)
- **Problem Statement:** ~92% of backend tests mock repositories with `AsyncMock`; zero real SQL execution tests exist for `server-service` (`JSONB`/`ARRAY` models).
- **Verified Root Cause:** Lack of ephemeral PostgreSQL 16 fixture in `server-service/tests/conftest.py`.
- **Affected Services:** `server-service`, `live-service`, `.github/workflows/ci.yml`
- **Affected Files:** `apps/server-service/tests/integration/`, `apps/live-service/tests/integration/`, `.github/workflows/ci.yml`
- **Relevant Installed Skills:** `python-testing-patterns`, `database-migration`
- **Proposed Solution:** Add `@pytest.mark.integration` tests using transactional rollback against the CI PostgreSQL 16 container for top 6 `server-service` repos (`course`, `enrollment`, `payment`, `community`, `role`, `analytics`) and `live-service` `classroom_repository`. Ratchet CI `--cov-fail-under` to Phase 2 targets (`api-gateway` 85%, `ai-service` 82%, `server-service` 75%, `live-service` 75%).
- **Cross-Service Impact:** Guarantees SQL/ORM/migration parity before `WP-31` DB refactors.
- **Database Migration Requirements:** Runs against migrated Postgres 16 test DB.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-15`, `WP-17`, `WP-28`.
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** Integration tests pass against real PostgreSQL 16; Phase 2 coverage floors enforced in CI.
- **Test Requirements:** `pytest -m integration` in CI.
- **Verification Procedure:** Run `pytest -m "unit or integration" --cov=app` in CI.
- **Rollback Strategy:** Adjust coverage floor or mark flaky integration test while fixing.

---

## 6. Phase E — Database, Async & Architectural Optimization (P2)

### `WP-31`: Fix Transaction Boundaries (`FOR UPDATE`, UoW `commit()`) & Pre-Commit WS Events
- **Priority:** **P2** (Consolidates `CF-DB-04`)
- **Problem Statement:** `payment_service.py` holds `FOR UPDATE` locks across external Stripe/Razorpay calls; 8+ services and `AnalyticsRepository` call `db.commit()` mid-request; `ClassroomService` publishes WS/Redis events before `get_db()` commits.
- **Verified Root Cause:** Non-UoW `commit()` calls inside service/repository methods and external HTTP calls inside DB transaction scopes.
- **Affected Services:** `server-service`, `live-service`
- **Affected Files:** `apps/server-service/app/services/{payment,storage,auth,automation,certificate,discussion,module_installation,notification,review,community,subscription}_service.py`, `analytics_repository.py`, `apps/live-service/app/services/classroom_service.py`
- **Relevant Installed Skills:** `sql-optimization-patterns`, `architecture-patterns`
- **Proposed Solution:** Move external payment/S3/OAuth I/O outside `FOR UPDATE` transactions (use `PENDING` state + idempotent reconciliation); replace mid-request `db.commit()` with `db.flush()` so `get_db()` owns transaction commit/rollback; publish `live-service` WS/Redis events only after commit.
- **Cross-Service Impact:** Prevents DB connection-pool starvation and phantom WS events on rolled-back transactions.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-30` (Postgres integration tests in place).
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** Zero `db.commit()` inside repositories; zero external HTTP calls inside `FOR UPDATE` blocks.
- **Test Requirements:** Postgres transaction rollback integration tests + `live-service` post-commit event tests.
- **Verification Procedure:** Run `pytest -m "unit or integration"` + k6 PgBouncer load test.
- **Rollback Strategy:** Revert service transaction refactors per module.

### `WP-32`: Eliminate Remaining N+1 Queries, Unbounded `.all()`, Redundant Indexes & Cache Key Mismatches
- **Priority:** **P2** (Consolidates `CF-DB-05`, `CF-DB-06`, `DBG-03`)
- **Problem Statement:** `ReviewService` (`review_service.py:91`) deletes `"search:course_list:*"` instead of `"search:courses:*"`/`"search:global:*"`; RBAC/profile caches are stale on mutations; 20+ N+1 queries, `cast(attachments, Text).ilike(...)`, 35 redundant indexes, and 26+ unindexed FKs remain.
- **Verified Root Cause:** Cache key prefix mismatch in `review_service.py:91`, missing invalidation hooks, unbatched repo loops, and missing GIN/FK indexes.
- **Affected Services:** `server-service`, `live-service`
- **Affected Files:** `apps/server-service/app/services/review_service.py:91`, `api/deps.py`, `storage_service.py:303`, `analytics_repository.py`, `enrollment_repository.py`, `community_repository.py`, `apps/live-service/app/services/classroom_service.py`, new Alembic `0006` (`CONCURRENTLY`)
- **Relevant Installed Skills:** `sql-optimization-patterns`, `database-migration`
- **Proposed Solution:** Fix `review_service.py:91` to invalidate `"search:courses:*"` and `"search:global:*"`; invalidate `inst:{id}:member:{uid}:perms` and `inst:{id}:profile` on role/member/institution mutations; convert `get_cohort_retention` and remaining N+1s to SQL aggregations/`selectinload`; replace `cast(Text).ilike` with JSONB `@>` + GIN index; add `0006` (`CONCURRENTLY`, `autocommit_block()`) for unindexed FKs and drop redundant duplicate indexes.
- **Cross-Service Impact:** Improves read latency and eliminates stale RBAC/review caches.
- **Database Migration Requirements:** New `server-service` Alembic `0006` using `postgresql_concurrently=True` (`autocommit_block()`).
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-15`, `WP-30`.
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** `ReviewService` invalidates real search keys; `0006` applies cleanly via `DIRECT_DATABASE_URL`; `EXPLAIN ANALYZE` shows index usage on search/retention queries.
- **Test Requirements:** Cache invalidation unit tests + Postgres `alembic upgrade head` CI check.
- **Verification Procedure:** Run `pytest` + `EXPLAIN ANALYZE` on staging DB.
- **Rollback Strategy:** Revert code + run `alembic downgrade -1` for `0006` indexes.

### `WP-33`: Async Hygiene (`ai-service` Redis/Disk, `shutil.move`), `CommunityConnectionManager` Heartbeat & Internal Layering Cleanup
- **Priority:** **P2** (Consolidates `CF-ASYNC-05`, `CF-RES-04`, `CF-EDGE-03`, `CF-ARCH-01`, `CF-SEC-04`)
- **Problem Statement:** `ai-service` uses synchronous `redis.from_url` and `open()`, `CommunityConnectionManager` leaks `connection_meta`, `is_user_enrolled` swallows DB errors, and layering/framework coupling (`service.repo.*` in endpoints, FastAPI `HTTPException` in services, duplicated `_resolve_file_url`, 64 direct `apiClient` calls in UI) increases maintenance risk.
- **Verified Root Cause:** Organic vertical-slice growth without shared async Redis/HTTP/LLM helpers or repository boundaries.
- **Affected Services:** `ai-service`, `live-service`, `server-service`, `api-gateway`, `client-service`
- **Affected Files:** `apps/ai-service/app/core/redis_client.py`, `providers/whisper.py`, `modules/transcription/service.py`, `apps/live-service/app/ws/community_connection_manager.py`, `repositories/classroom_repository.py:55-56`, `apps/server-service/app/services/storage_service.py:525`, `apps/api-gateway/app/router/proxy.py`, `apps/client-service/src/`
- **Relevant Installed Skills:** `async-python-patterns`, `architecture-patterns`, `fastapi-patterns`
- **Proposed Solution:** Migrate `ai-service/core/redis_client.py` to `redis.asyncio.Redis`; wrap sync disk I/O and `shutil.move` in `asyncio.to_thread`; add bounded `asyncio.Semaphore` for batch LLM calls; add `_heartbeat_loop` + `connection_meta` cleanup to `CommunityConnectionManager`; re-raise DB errors in `is_user_enrolled`; extract shared `_resolve_file_url` & LLM fallback helper; incrementally move endpoint `service.repo.*` calls into service methods and direct `apiClient` calls into `src/hooks/*`.
- **Cross-Service Impact:** Improves stability under load and reduces coupling.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-21`, `WP-28`.
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** Zero sync `redis` calls in `ai-service`; `CommunityConnectionManager` cleans stale sockets; `pytest` and `npm run build` green.
- **Test Requirements:** Unit tests for `CommunityConnectionManager` pruning, `is_user_enrolled` error propagation, and async Redis client.
- **Verification Procedure:** Run `pytest` across all 4 services + `npm run build`.
- **Rollback Strategy:** Revert modular refactoring PRs independently.

---

## 7. Phase F — CD, SLO Alerting & Supply-Chain Readiness (P1–P3)

### `WP-34`: Build-and-Push GHCR Workflow, Immutable `sha-*` Tags & Staging/Prod CD Pipelines
- **Priority:** **P1** (Consolidates `CF-CICD-02`, `CF-K8S-04`)
- **Problem Statement:** No CD workflows exist to build/scan Docker images, push immutable tags, run pre-upgrade migrations, or deploy/rollback Helm releases automatically.
- **Verified Root Cause:** Only `.github/workflows/ci.yml` exists; `values.yaml` hardcodes tag `"1.2.0"` with `IfNotPresent`; `deployment-*.yaml` omit `terminationGracePeriodSeconds: 60`, `RollingUpdate` (`maxUnavailable: 0`), `worker` liveness/PDB, and `client-service` HPA/PDB.
- **Affected Services:** All services, `.github/workflows/`, `deploy/helm/learniox/`
- **Affected Files:** New `.github/workflows/{build-and-push,cd-staging,cd-production}.yml`, `deploy/helm/learniox/values.yaml`, `deploy/helm/learniox/templates/deployment-*.yaml`
- **Relevant Installed Skills:** `deployment-pipeline-design`, `k8s-manifest-generator`
- **Proposed Solution:**
  1. Add `build-and-push.yml`: buildx GHA cache, `trivy` CVE scan (fail on unfixed Critical/High), push `sha-<7-char>` & `vX.Y.Z` to `ghcr.io`.
  2. Update Helm Deployments: `terminationGracePeriodSeconds: 60`, `RollingUpdate` (`maxUnavailable: 0`), `worker` liveness probe + PDB, `client-service` HPA/PDB + `NEXT_PUBLIC_LIVE_WS_URL`.
  3. Add `cd-staging.yml` (auto on `main`) and `cd-production.yml` (`v*.*.*` + GitHub Environment manual approval, concurrency lock, `helm upgrade --atomic --timeout 5m`, `/health` + `/ready` smoke tests, and automated rollback if `learniox_gateway_requests_total` `5xx > 5%`).
- **Cross-Service Impact:** Automates safe, repeatable deployments across all 6 services.
- **Database Migration Requirements:** Triggers `WP-24` Helm `pre-upgrade` Alembic `Job`.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-16`, `WP-17`, `WP-24`.
- **Implementation Complexity:** High (L).
- **Acceptance Criteria:** Staging deploys automatically on `main`; production requires manual approval and rolls back atomically on probe/5xx failure.
- **Test Requirements:** Staging dry-run deploy + `/health`/`/ready` smoke test + Playwright `@smoke`.
- **Verification Procedure:** Execute `cd-staging.yml` on `main` and verify Helm release history.
- **Rollback Strategy:** `helm rollback <release> <prev-rev>` (automated via `--atomic`).

### `WP-35`: Instrument Domain SLIs, OTel `OTLPSpanExporter`, Correlation Headers & Burn-Rate Alerts
- **Priority:** **P1–P2** (Consolidates `CF-OBS-02`, `CF-OBS-03`)
- **Problem Statement:** Missing `learniox_ai_ttft_seconds`, WS handshake/close counters, `learniox_payment_webhooks_total`, `learniox_db_pool_checked_out`, gateway breaker gauge, multi-window burn-rate alerts, OTLP sampling, and `X-Request-ID`/`traceparent` forwarding in `client.ts`/`nginx.conf:28`/`assessment_service.py`/`ai-service`.
- **Verified Root Cause:** Metrics & telemetry modules (`WP-10`) covered core HTTP routes and `TaskEnvelope`, leaving domain SLIs, OTLP vendor-neutral export, and Alertmanager rules unimplemented.
- **Affected Services:** `api-gateway`, `server-service`, `ai-service`, `live-service`, `client-service`, `nginx`, monitoring config
- **Affected Files:** `apps/*/app/core/{metrics,telemetry}.py`, `apps/ai-service/app/modules/tutor/router.py`, `apps/live-service/app/api/v1/endpoints/ws.py`, `apps/server-service/app/services/{payment_service,assessment_service}.py`, `apps/nginx/nginx.conf:28`, `apps/client-service/src/lib/api/client.ts`
- **Relevant Installed Skills:** `slo-implementation`, `distributed-tracing`
- **Proposed Solution:**
  1. Instrument `learniox_ai_ttft_seconds`, `learniox_ai_provider_requests_total`, `learniox_live_ws_handshakes_total{code}`, `learniox_live_ws_disconnects_total{code}`, `learniox_payment_webhooks_total`, `learniox_db_pool_checked_out`, and `learniox_gateway_breaker_state`.
  2. Add `OTLPSpanExporter` + `ParentBased(TraceIdRatioBased(0.05))` + `excluded_urls="/health,/ready,/metrics"`; fix `nginx.conf:28` (`$request_id`) and `X-Request-ID`/`traceparent` forwarding.
  3. Add Prometheus recording rules and Google SRE multi-window burn-rate alerts (`5m/1h` `14.4×`, `30m/6h` `6×`, `2h/24h` `3×`, `6h/72h` `1×`) + saturation alerts (PgBouncer `>80%`, Redis `>80%`, DLQ `>0`, `/ready` `503`).
- **Cross-Service Impact:** Provides end-to-end distributed tracing and SLO error-budget enforcement.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-18`.
- **Implementation Complexity:** Medium-High (L).
- **Acceptance Criteria:** All SLOs in `17-slo-implementation.md` have live PromQL signals; Alertmanager rules pass `promtool check rules`.
- **Test Requirements:** Unit tests for new counters/histograms + `promtool check rules`.
- **Verification Procedure:** Scrape `/metrics` on all 5 Python processes and validate `promtool` + OTLP collector spans.
- **Rollback Strategy:** Revert alert rules / metric instrumentation commits.

### `WP-36`: DR Restore Drills, Runbooks, k6 Capacity Baseline & SBOM/Provenance Attestation
- **Priority:** **P2–P3** (Consolidates `13-async` k6, `14-db-mig` DR, `16-cicd` SBOM, `17-slo` RPO/RTO)
- **Problem Statement:** RPO/RTO targets (`≤ 5m` / `≤ 30m` Postgres), PgBouncer HPA sizing, multi-worker WS fanout (`DBG-RV-02`), and supply-chain SBOM/provenance remain unverified at runtime.
- **Verified Root Cause:** Operational drills, k6 load profiles, and SBOM/attestation steps have not yet been executed or codified.
- **Affected Services:** All services, `tests/stress-test/k6-load-test.js`, `.github/workflows/`, `docs/runbooks/`
- **Relevant Installed Skills:** `slo-implementation`, `deployment-pipeline-design`, `async-python-patterns`
- **Proposed Solution:**
  1. Write SEV-1/SEV-2 runbooks (`helm rollback` + Alembic forward-fix, PgBouncer saturation, Redis `noeviction`/DLQ replay, AI provider failover) and run quarterly `pg_restore` drill.
  2. Extend `tests/stress-test/k6-load-test.js` to benchmark multi-worker AI burst, PgBouncer saturation, and `live-service` WS Redis Pub/Sub fanout (`DBG-RV-02`), recording empirical p50/p95/p99 and HPA sizing.
  3. Add `syft` SBOM generation and `actions/attest-build-provenance` to `build-and-push.yml`.
- **Cross-Service Impact:** Establishes empirical capacity baselines and verified disaster recovery.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Dependencies:** `WP-21`, `WP-24`, `WP-34`, `WP-35`.
- **Implementation Complexity:** Medium (M).
- **Acceptance Criteria:** Recorded k6 baseline report, passing `pg_restore` drill within `≤ 30m` RTO, and signed SBOM artifacts in GHCR.
- **Test Requirements:** k6 synthetic load test + `pg_restore` drill verification.
- **Verification Procedure:** Execute k6 against staging environment and archive results + runbook drill log.
- **Rollback Strategy:** N/A (operational verification & attestation).
