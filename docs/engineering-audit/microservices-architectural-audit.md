# LearnioX — Microservices Architectural Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only Source-Code & Runtime-Configuration Audit  
**Methodology:** `microservices-architect` (`.agents/skills/microservices-architect/SKILL.md`)  
**Primary Source of Truth:** Application source code, Dockerfiles, `docker-compose.yml`, `apps/nginx/conf.d/*`, and `deploy/helm/learniox/*`.

---

## 1. Executive Summary

LearnioX is a multi-tenant Ed-Tech microservices mesh following a Two-Tier Ingress pattern:

`Browser -> nginx (:80/:443) -> api-gateway (:8080) -> downstream services (server-service:8000, ai-service:8001, live-service:8003, client-service:3000)`

Core business logic, AI pipelines, real-time classrooms/community WebSockets, and the Next.js 14 frontend are implemented and wired. However, the audit identified several high-severity architectural and security gaps:
- **Multi-tenant authorization gaps** in `server-service` (`GET /payments/history`, `GET /payments/statistics`) and `live-service` (`POST /classrooms`, `PUT /sessions/{session_id}/whiteboard/{page_number}`).
- **Cross-service database coupling**: `live-service` executes raw `SELECT` queries against 8 `server-service`-owned PostgreSQL tables and has no Alembic migrations of its own.
- **Helm vs. Docker Compose drift**: `deploy/helm/learniox` omits PostgreSQL, Redis, and PgBouncer manifests, omits required `DATABASE_URL` and `INTERNAL_API_KEY` env vars, fails to strip `X-Internal-Key` in Ingress annotations, and routes `/uploads` to `server-service` (which `nginx` intentionally blocks with `404`).
- **Process-local in-memory state** (circuit breakers, rate limiters, Lamport clocks, reaction buffers) that breaks horizontal scaling across multiple workers/pods.
- **Permissive `/ready` endpoints** returning HTTP `200` when Redis or AI provider configuration is degraded.

---

## 2. Complete Service Inventory

| Component | Repository Path | Runtime / Stack | Port(s) | Status |
| :--- | :--- | :--- | :--- | :--- |
| **nginx** | `apps/nginx` | `nginx:1.25-alpine` reverse proxy | `80`, `443` (`default.conf` listens on `80` only) | **Active** (Compose) |
| **api-gateway** | `apps/api-gateway` | Python 3.11 / FastAPI BFF | `8080` | **Active** (Compose + Helm) |
| **server-service** | `apps/server-service` | Python 3.11 / FastAPI + Gunicorn/Uvicorn | `8000` | **Active** (Compose + Helm) |
| **task-worker** | `apps/server-service/app/worker.py` | Python async Redis `BLPOP` worker | None | **Active** (Compose + Helm) |
| **ai-service** | `apps/ai-service` | Python 3.11 / FastAPI + `ffmpeg` | `8001` | **Active** (Compose + Helm) |
| **live-service** | `apps/live-service` | Python 3.11 / FastAPI + WebSockets | `8003` | **Active** (Compose + Helm) |
| **client-service** | `apps/client-service` | Next.js `14.2.0` (`node:20-alpine` standalone) | `3000` | **Active** (Compose + Helm) |
| **marketing-service** | `apps/marketing-service` | `README.md` + `.dockerignore` only | `8002` (reserved) | **Scaffolded / Inactive** |
| **postgres** | `docker-compose.yml` | `postgres:16-alpine` | `5432` | **Active** (Compose only; missing in Helm) |
| **pgbouncer** | `docker-compose.yml` | `edoburu/pgbouncer:latest` (`transaction` mode) | `6432` | **Active** (Compose only; missing in Helm) |
| **redis** | `docker-compose.yml` | `redis:7-alpine` (`512mb`, `allkeys-lru`) | `6379` | **Active** (Compose only; missing in Helm) |
| **docker / infrastructure** | `docker/`, `infrastructure/` | Empty directories | N/A | **Empty** |

---

## 3. Service Responsibility Matrix

| Service | Bounded Context | Core Responsibilities | Owned Data / State | Entrypoints & Contracts |
| :--- | :--- | :--- | :--- | :--- |
| **nginx** | Edge Ingress & Security | Header sanitization (`X-User-*`, `X-Internal-Key`, `X-Institution-ID`), static/microcaching, WS upgrade | `/var/cache/nginx` (`NEXT_CACHE`) | `:80` (`/`, `/_next/static/`, `/api/`, `/api/v1/live/ws/`, `/health`) |
| **api-gateway** | Edge BFF & Traffic Control | JWT claim extraction, `X-Internal-Key` injection, Redis rate limiting, per-service circuit breaking, plugin/tool catalog | In-process `_circuit_breakers`; Redis rate-limit counters | `:8080` (`/api/v1/*`, `/api/v1/tools`, `/api/v1/plugins`, `/gateway/routes`, `/health`, `/ready`, `/metrics`) |
| **server-service** | Core Ed-Tech OS & Multi-Tenancy | Auth/OAuth, Institutions, RBAC, Module Entitlements, Courses/Curriculum, Enrollments, Assessments, Community REST, Commerce/Webhooks, Subscriptions, Automations, Analytics/Experiments, Storage | 21 SQLAlchemy model modules in PostgreSQL (`0001`–`0003` Alembic); Redis caches & locks; `uploads/` | `:8000` (43 routers under `/api/v1/*`, `/api/v1/internal/*`, `/health`, `/ready`, `/metrics`) |
| **task-worker** | Async Background Execution | Consumes Redis list `learniox:tasks:default` (`BLPOP`), sends emails, runs HLS video transcoding, retries (`2^n`s) + DLQ (`learniox:tasks:dead_letter`) | Shared PostgreSQL + `/app/uploads` + Redis queues | `python -m app.worker` (`SIGINT`/`SIGTERM` graceful shutdown) |
| **ai-service** | AI Intelligence & Orchestration | 14-type assessment generation/grading, Whisper/mock transcription, SSE AI tutor, curriculum/video summaries, Setup Agent multi-service orchestration | No SQL DB; Redis (`transcription:job:{id}`), local `storage/`, in-memory `_user_rate_limits` | `:8001` (`/api/v1/ai/{assessments,transcription,tutor,curriculum,video,setup-agent}`, `/health`, `/ready`, `/metrics`) |
| **live-service** | Real-Time Classroom & Community WS | Live classroom lifecycle, join tickets, chat, polls, Q&A, attendance, whiteboard sync, reaction batching, Community & Classroom WebSockets | 10 PostgreSQL tables (`live_classrooms`, `meeting_sessions`, etc.); Redis Pub/Sub; in-memory `active_rooms`, `session_clocks`, `reaction_buffer` | `:8003` (`/api/v1/live/*`, `/api/v1/live/ws/{session_id}`, `/api/v1/live/ws/community/{channel_id}`, `/health`, `/ready`, `/metrics`) |
| **client-service** | Web Application UI | 30 Next.js App Router pages (discovery, classroom player, community, live room, studio, admin, billing); Redux Toolkit + TanStack Query v5 + Axios refresh queue | Browser `localStorage` (`access_token`, `learniox_active_institution_id`, course drafts) | `:3000` (`/`, `/api/:path*` rewrite fallback to `api-gateway:8080`) |

---

## 4. Architecture Diagram

```mermaid
flowchart TD
    Client["Browser / Client App"] -->|"HTTP :80"| Nginx["nginx (Ingress & Header Sanitizer)"]
    Nginx -->|"GET / & /_next/static/"| NextJS["client-service (:3000 Next.js 14)"]
    Nginx -->|"WS /api/v1/live/ws/*"| Live["live-service (:8003 FastAPI + WS)"]
    Nginx -->|"HTTP /api/*"| Gateway["api-gateway (:8080 FastAPI BFF)"]

    Gateway -->|"/api/v1/* (default)"| Server["server-service (:8000 Core OS)"]
    Gateway -->|"/api/v1/ai/*"| AI["ai-service (:8001 AI Engine)"]
    Gateway -->|"/api/v1/live/*"| Live
    Gateway -.->|"/api/v1/marketing/* (TODO Phase 2)"| Marketing["marketing-service (:8002 Scaffold)"]

    Server -->|"POST /assessments/{generate,grade}"| AI
    AI -->|"GET /internal/institutions/{id}/ai-access"| Server
    AI -->|"SetupAgent: POST /courses, /community/channels"| Server
    AI -->|"SetupAgent: POST /live/classrooms"| Live

    Server -->|"RPUSH learniox:tasks:default"| Redis[("Redis 7 (:6379)")]
    Worker["task-worker (app.worker)"] -->|"BLPOP + DLQ"| Redis
    Gateway -->|"SlowAPI Rate Limit"| Redis
    Live -->|"Pub/Sub classroom & community"| Redis
    AI -->|"transcription:job & assessment:task"| Redis

    Server -->|"SQLAlchemy Async"| PgBouncer["pgbouncer (:6432)"]
    Worker -->|"SQLAlchemy Async"| PgBouncer
    Live -->|"Own tables + 8 Server tables SELECT"| PgBouncer
    PgBouncer --> PG[("PostgreSQL 16 (:5432)")]
```

---

## 5. Service Dependency Graph

```mermaid
flowchart LR
    Nginx --> ClientService
    Nginx --> ApiGateway
    Nginx --> LiveService

    ApiGateway --> Redis
    ApiGateway --> ServerService
    ApiGateway --> AiService
    ApiGateway --> LiveService

    ServerService --> PgBouncer
    ServerService --> Redis
    ServerService --> AiService

    TaskWorker --> PgBouncer
    TaskWorker --> Redis

    AiService --> Redis
    AiService --> ServerService
    AiService --> LiveService

    LiveService --> PgBouncer
    LiveService --> Redis

    PgBouncer --> PostgreSQL
```

---

## 6. Cross-Service Communication Matrix

All inter-service RPC is synchronous HTTP/REST via `httpx.AsyncClient` (no gRPC). Asynchronous communication uses Redis lists (`task_queue.py`) and Redis Pub/Sub (`live-service`).

| Caller | Callee | Protocol | Endpoints / Channels | Auth | Timeout | Retry / Circuit Breaker | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `api-gateway` | `server-service` | HTTP streaming | `/api/v1/*` | `X-Internal-Key` + JWT-decoded `X-User-*` | `30s` (`300s` uploads) | In-memory `CircuitBreaker` (`threshold=5`, `30s`); no retries | `apps/api-gateway/app/router/proxy.py:21-101,137-198` |
| `api-gateway` | `ai-service` | HTTP streaming | `/api/v1/ai/*` | Same | `120s` (`300s` transcribe) | Same `CircuitBreaker`; no retries | `apps/api-gateway/app/registry/routes.py:22-28` |
| `api-gateway` | `live-service` | HTTP streaming | `/api/v1/live/*` | Same | `60s` | Same `CircuitBreaker`; no retries | `apps/api-gateway/app/registry/routes.py:36-41` |
| `server-service` | `ai-service` | HTTP (`get_http_client`) | `POST /api/v1/ai/assessments/{generate,grade}` | `X-Internal-Key` + `X-User-ID` | `45s` (`connect=10s`) | None (`/generate` falls back to template; `/grade` raises 502/503 or `FAILED`) | `apps/server-service/app/core/http_client.py:12-35`, `apps/server-service/app/services/assessment_service.py:407-445` |
| `ai-service` (`AIAuthRateLimitMiddleware`) | `server-service` | HTTP (`_tenant_check_client`) | `GET /api/v1/internal/institutions/{id}/ai-access` | `X-Internal-Key` + `X-User-ID` | `5s` (`connect=2s`) | None (fails closed `503`) | `apps/ai-service/app/middleware/auth.py:19-36,118-154` |
| `ai-service` (`SetupAgentOrchestrator`) | `server-service` | HTTP (per-call client) | `POST /api/v1/courses`, `POST /api/v1/community/channels` | Bearer + `X-User-ID` + `X-Internal-Key` | `30s` | `InterServiceCircuitBreaker(3)` + `_post_with_retry(2)` | `apps/ai-service/app/modules/setup_agent/orchestrator.py:181-324` |
| `ai-service` (`SetupAgentOrchestrator`) | `live-service` | HTTP (per-call client) | `POST /api/v1/live/classrooms` | Same | `30s` | Same | `apps/ai-service/app/modules/setup_agent/orchestrator.py:326-355` |
| `server-service` | `task-worker` | Redis List (Async) | `learniox:tasks:default` / `learniox:tasks:dead_letter` | Internal Redis | `blpop(timeout=2)` | 3 retries (`2^n`s) + DLQ; falls back to `BackgroundTasks` | `apps/server-service/app/core/task_queue.py:23-136`, `apps/server-service/app/worker.py:38-104` |
| `live-service` | `live-service` (pods) | Redis Pub/Sub (Async) | `classroom:{session_id}:events`, `community:{channel_id}:events` | Internal Redis | Exponential backoff | Local in-process broadcast fallback | `apps/live-service/app/ws/connection_manager.py:157-205`, `apps/live-service/app/ws/community_connection_manager.py:99-135` |
| `server-service` | `ai-service` (shared key) | Redis KV | `assessment:task:{task_id}` (TTL `3600s`) | Internal Redis | N/A | Written by `server-service`, polled by `ai-service` | `apps/server-service/app/services/assessment_service.py:701-724`, `apps/ai-service/app/modules/assessments/router.py:73-95` |

---

## 7. Database Ownership Matrix

| Data Store / Schema | Owner | Direct Writers | Direct Readers (Cross-Service) | Notes / Coupling |
| :--- | :--- | :--- | :--- | :--- |
| **PostgreSQL: 21 core model modules** (`users`, `institutions`, `institution_members`, `institution_module_installations`, `courses`, `enrollments`, `community_channels`, `community_channel_members`, `payments`, etc.) | `server-service` | `server-service` (+ `task-worker`) | **`live-service` (8 tables via raw SQL `SELECT`)** | `live-service` directly queries `institution_module_installations`, `enrollments`, `community_channels`, `community_channel_members`, `institution_members`, `institutions`, `users`, and `courses`. |
| **PostgreSQL: 10 classroom tables** (`live_classrooms`, `meeting_sessions`, `classroom_participants`, `attendance_records`, `classroom_chat_messages`, `classroom_polls`, `classroom_poll_options`, `classroom_poll_responses`, `classroom_qna_questions`, `classroom_whiteboard_snapshots`) | `live-service` | `live-service` | None (`server-service` has 0 references) | Uses bare `UUID` columns (`institution_id`, `course_id`, `user_id`) with no SQL `ForeignKey` to `server-service` tables (`apps/live-service/app/models/classroom.py:86-375`). |
| **PostgreSQL Schema Init** | Both `server-service` & `live-service` | Both call `Base.metadata.create_all` in non-prod | N/A | Both run in the same DB (`pg_advisory_xact_lock` IDs `123456789` and `987654321`). Only `server-service` uses Alembic (`0001`–`0003`); `live-service` has no migrations. |
| **`ai-service` DB** | None (stateless SQL) | None | None | No SQLAlchemy/Postgres dependency; delegates tenant/entitlement checks to `server-service` via HTTP. |
| **Redis (`:6379`)** | Shared | `server-service`, `api-gateway`, `ai-service`, `live-service` | `task-worker`, `ai-service` | `server-service` writes `assessment:task:{task_id}`, while `ai-service` reads it directly (`apps/ai-service/app/modules/assessments/router.py:73-95`). |

---

## 8. Architectural Risks (Severity & File-Level Evidence)

### High Severity
1. **Cross-Tenant Payment Data Exposure (`server-service`)**
   - `GET /payments/history` and `GET /payments/statistics` use `require_institution_owner()` (which only checks that the user owns *at least one* institution) and then query `list_all_payments()` / `get_payment_statistics()` across **all tenants** without `institution_id` scoping.
   - **Evidence:** `apps/server-service/app/api/v1/endpoints/payments.py:130-156`, `apps/server-service/app/api/deps.py:493-511`.
2. **Missing Tenant Membership & Session Authorization (`live-service`)**
   - `POST /classrooms` checks `ensure_tenant_module_enabled` for `data.institution_id` but does **not** verify that `user_id` is a member/instructor of `data.institution_id` or owns `data.course_id`.
   - `PUT /sessions/{session_id}/whiteboard/{page_number}` requires `require_user_id` but omits `_authorize_session(service, session_id, user_id)`, allowing any authenticated user who knows a `session_id` to overwrite and broadcast whiteboard state.
   - `WS /ws/{session_id}` accepts unauthenticated or `test_ticket_*`/`mock_*`/`benchmark_*` connections when `settings.DEBUG` is `True`.
   - **Evidence:** `apps/live-service/app/api/v1/endpoints/classroom.py:44-61,576-606`, `apps/live-service/app/services/classroom_service.py:56-95`, `apps/live-service/app/api/v1/endpoints/ws.py:96-116`.
3. **Helm Chart Cannot Boot Services As-Is & Has Security/Routing Drift**
   - `deploy/helm/learniox/templates/` defines **no** PostgreSQL, Redis, or PgBouncer Deployment/StatefulSet/Service (even though `values.yaml:208-217` configures `pgbouncer`).
   - `configmap.yaml` and `secrets.yaml` omit `DATABASE_URL` (required with no default in `server-service` and `live-service` `config.py`) and `INTERNAL_API_KEY` (required fail-closed by `ai-service`), and `secrets.yaml:13` sets `REDIS_URL` to `redis://redis-master:6379/0`.
   - `values.yaml:20-21` omits `X-Internal-Key` from `more_clear_input_headers`, and `ingress.yaml:34-40` routes `/uploads` to `server-service:8000` (contradicting `apps/nginx/conf.d/default.conf:32-36` which returns `404`).
   - **Evidence:** `deploy/helm/learniox/values.yaml`, `deploy/helm/learniox/templates/configmap.yaml`, `deploy/helm/learniox/templates/secrets.yaml`, `deploy/helm/learniox/templates/ingress.yaml`.
4. **Cross-Service Database Coupling (`live-service` -> `server-service`)**
   - `live-service` runs raw `SELECT` SQL against 8 `server-service`-owned tables (`institution_module_installations`, `enrollments`, `community_channels`, `community_channel_members`, `institution_members`, `institutions`, `users`, `courses`) and has no Alembic migrations.
   - **Evidence:** `apps/live-service/app/services/module_access.py:20-26`, `apps/live-service/app/repositories/classroom_repository.py:50-52`, `apps/live-service/app/api/v1/endpoints/ws.py:309-335`.

### Medium Severity
5. **Broken Readiness Probes Return HTTP `200` on Dependency Failure**
   - `api-gateway` (`/ready`) and `ai-service` (`/ready`) always return HTTP `200` even when Redis is degraded or LLM keys are unconfigured. `server-service` and `live-service` return `200` when Redis is down.
   - **Evidence:** `apps/api-gateway/app/main.py:112-137`, `apps/ai-service/app/main.py:108-125`, `apps/server-service/app/main.py:200-258`, `apps/live-service/app/main.py:128-170`.
6. **In-Memory State Breaks Horizontal Scaling**
   - `api-gateway` `_circuit_breakers` (`proxy.py:88`), `ai-service` `_user_rate_limits` (`auth.py:17`), `server-service` `slowapi.Limiter` (`main.py:41`, missing `storage_uri`), and `live-service` `session_clocks` / `reaction_buffer` (`connection_manager.py:31-33`) are process-local. Multi-worker (`--workers 4`) and multi-pod deployments multiply rate limits and desynchronize circuit breakers and whiteboard Lamport clocks.
7. **`SetupAgentOrchestrator` Non-Recoverable Circuit Breaker & Missing Saga Compensation**
   - `InterServiceCircuitBreaker` (`orchestrator.py:24-46`) has no `recovery_timeout` or half-open state; once tripped, it permanently blocks calls for the orchestrator's lifetime. Multi-step provisioning has no compensating rollback on partial failure.
8. **Synchronous Cross-Service Circularity (`server-service` <-> `ai-service`)**
   - `server-service` calls `ai-service` synchronously (`45s` timeout, no circuit breaker) for assessment generation/grading, while `ai-service` middleware calls `server-service` synchronously (`5s` timeout, no cache/circuit breaker) on every `/api/v1/ai/*` request.
9. **Single Points of Failure & Storage Coupling**
   - `docker-compose.yml` runs single instances of `postgres`, `pgbouncer`, `redis`, and `nginx`.
   - `LocalStorageProvider` (`storage_provider.py:64-126`) + Helm `uploads-pvc` (`ReadWriteMany` on `storageClassName: "standard"`, `services.yaml:82-93`) will fail to schedule multi-node pods on standard block-storage classes.
10. **Incomplete / Mocked / Unwired Functionality**
    - `subscription_service.checkout_subscription` (`apps/server-service/app/services/subscription_service.py:453-495`) activates subscriptions immediately with a synthetic `checkout_url` even for non-MOCK providers; `client-service` `SubscriptionBillingView.handleUpgrade` sends `provider: "MOCK"`.
    - `GET /members/activity` (`apps/server-service/app/api/v1/endpoints/members.py:121-136`) returns HTTP `501`.
    - `certificate_service.py:72` returns `pdf_url="/api/v1/certificates/{number}/download"`, which does not exist in `certificates.py`.
    - `LiveKitMediaProvider.end_room` and `start_recording` (`apps/live-service/app/services/media_provider.py:137-143`) are stubs.
    - `apps/ai-service/app/services/tavily_search.py` is implemented and unit-tested but not imported/called by any router or module.
    - `apps/nginx/conf.d/default.conf` only listens on `:80` (no TLS block despite `:443` exposed).

### Low Severity
11. **Zero Frontend Tests & No CI/CD Workflows**
    - `apps/client-service` has 0 test files and no test runner in `package.json`; `.github/workflows/` does not exist.
    - `api-gateway` `GET /api/v1/tools` serves static dicts (`apps/api-gateway/app/plugins/catalog.py`) rather than reading service `manifest.json` files.

---

## 9. Prioritized Improvement Roadmap

| Priority | Action | Target Files |
| :--- | :--- | :--- |
| **P0** | Scope `GET /payments/history` and `GET /payments/statistics` by verified `institution_id` + RBAC permission instead of `require_institution_owner()`. | `apps/server-service/app/api/v1/endpoints/payments.py` |
| **P0** | Enforce institution membership/instructor check in `live-service` `POST /classrooms`, add `_authorize_session` to `PUT /sessions/{session_id}/whiteboard/{page_number}`, and ensure `DEBUG` ticket bypasses cannot run outside local dev. | `apps/live-service/app/api/v1/endpoints/classroom.py`, `ws.py` |
| **P0** | Fix Helm chart parity: add `X-Internal-Key` to `more_clear_input_headers`, remove `/uploads` ingress route, supply `DATABASE_URL` / `INTERNAL_API_KEY` / `AUTO_SEED=false` / `REDIS_URL`, and wire external or chart-managed Postgres, Redis, and PgBouncer. | `deploy/helm/learniox/values.yaml`, `deploy/helm/learniox/templates/*.yaml` |
| **P1** | Return HTTP `503` from `/ready` when critical dependencies fail (Redis for `api-gateway` & `live-service`; LLM config for `ai-service` in production). | `apps/api-gateway/app/main.py`, `apps/ai-service/app/main.py`, `apps/live-service/app/main.py` |
| **P1** | Move `ai-service` rate limiting, `server-service` `slowapi.Limiter`, and `live-service` `session_clocks` (`INCR`) to Redis; add `recovery_timeout` + half-open state to `InterServiceCircuitBreaker`. | `apps/ai-service/app/middleware/auth.py`, `apps/server-service/app/main.py`, `apps/live-service/app/ws/connection_manager.py`, `apps/ai-service/app/modules/setup_agent/orchestrator.py` |
| **P1** | Add Alembic migrations to `live-service` and replace its 8 raw SQL `SELECT` queries on `server-service` tables with internal API calls + short-TTL Redis caching or JWT claims. | `apps/live-service/`, `apps/server-service/app/api/v1/endpoints/internal.py` |
| **P2** | Complete real Stripe/Razorpay checkout session flow in `subscription_service.checkout_subscription`, implement `/certificates/{number}/download` (or remove dead `pdf_url`), configure Nginx TLS on `:443` when certs are mounted, and use R2/S3 in multi-replica deployments. | `apps/server-service/app/services/subscription_service.py`, `certificates.py`, `apps/nginx/conf.d/default.conf` |
| **P2** | Add circuit breaker + short-TTL Redis caching on `ai-service` -> `server-service` `ai-access` checks and `server-service` -> `ai-service` calls; move `assessment_service.py` `asyncio.create_task` jobs onto `DurableTaskQueue`. | `apps/ai-service/app/middleware/auth.py`, `apps/server-service/app/services/assessment_service.py` |
| **P3** | Add GitHub Actions CI (pytest across all 4 Python services + Next.js typecheck/build/tests), remove or implement `marketing-service` & `tavily_search.py`, and remove static `MOCK_*` fallbacks from production UI routes. | `.github/workflows/`, `apps/client-service/` |

---

## 10. Confirmed Findings vs. Assumptions & Unverified Runtime Behavior

- **Confirmed from Source Code & Config (Verified):**
  - All service inventories, ports, 43 `server-service` routers, 10 `live-service` tables, 8 cross-service SQL `SELECT` queries, Redis keys/PubSub channels, `httpx` timeouts/circuit breakers, `SetupAgentOrchestrator` non-recoverable CB and missing rollback, multi-tenant authz gaps (`payments.py`, `live-service`), Helm vs. Compose mismatches, and `server-service` `pytest -q` (**111 passed, 1 failed** on live Razorpay SSL call via local proxy).
- **Assumptions & Unverified Runtime Behavior:**
  - `api-gateway` (21 tests), `ai-service` (26+ tests), and `live-service` (18 tests) test suites were **not executed** during this audit.
  - Live `docker compose up` runtime behavior, PgBouncer transaction-pooling behavior under concurrent `pg_advisory_xact_lock`, and `client-service` `next build` were not executed.
  - External provider integrations (Azure AI Foundry, Gemini, OpenAI Whisper, LiveKit, R2/S3, Stripe/Razorpay live webhooks) were verified at the code-integration level only, not against live external endpoints.
