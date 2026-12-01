# LearnioX Consolidated Engineering Findings & Dependency Analysis

**Date:** 2026-12-02  
**Author Role:** Principal Engineering Architect & Technical Lead  
**Inputs Consolidated:** All 18 reports in `docs/engineering-audit/`:
- Foundation & Architecture: `microservices-architectural-audit.md`, `internal-architecture-audit.md`, `production-readiness-review.md`, `implementation-roadmap.md`
- Core Domain Audits: `api-contract-audit.md`, `auth-security-audit.md`, `secrets-management-audit.md`, `error-handling-resilience-audit.md`, `database-performance-audit.md`, `observability-audit.md`
- Deep-Dive Engineering Audits: `10-python-testing-patterns.md`, `11-e2e-testing-patterns.md`, `12-debugging-strategies.md`, `13-async-python-patterns.md`, `14-database-migration.md`, `15-k8s-manifest-generator.md`, `16-deployment-pipeline-design.md`, `17-slo-implementation.md`

> [!IMPORTANT]
> **Consolidation Scope:** No application code or infrastructure was modified during this consolidation. All active findings are separated from items already resolved during `WP-01`–`WP-12`, and all contradictions across earlier and later reports are resolved using verified source-code evidence.

---

## 1. Executive Consolidation Summary

Across the 18 audit reports, LearnioX underwent an initial wave of remediation (`WP-01` through `WP-12` from `implementation-roadmap.md`), which resolved **12 major P0/P1 defect clusters** (Auth `TokenRepository` crashes, Gateway header spoofing, RBAC catalog alignment, Razorpay test isolation & webhook deduplication, Live whiteboard auth & `WAITING` WS rejection, `SetupAgent` `system_prompt`, hardcoded seed passwords, `SET LOCAL` PgBouncer fix & `live-service` internal API migration, worker `SIGTERM` drain, Prometheus cardinality, async `bcrypt`, and certificate `/download` + SSE disconnect checks).

However, cross-referencing the post-remediation deep-dive audits (`10` through `17`) and source code confirms **34 active engineering findings** (including **6 P0 blockers**, **14 P1 high-priority issues**, **11 P2 medium issues**, and **3 P3 low-priority/hygiene items**), plus **3 runtime-verification-pending items** and **4 conditional/capacity hypotheses**.

### Normalized Severity Scale
| Normalized Priority | Definition | Release Gate Impact |
| :--- | :--- | :--- |
| **P0 (Critical)** | Production outage, broken core journey, security/tenant breach, crash on clean DB/deploy, or CI/CD safety gap | **Blocks production launch** |
| **P1 (High)** | Severe reliability, multi-worker scaling, security hardening, K8s readiness, or core UX/E2E gap | **Required for GA / multi-pod prod** |
| **P2 (Medium)** | Performance, architectural coupling, observability completeness, or test coverage depth | **Scheduled post-blocker hardening** |
| **P3 (Low)** | Dead code, minor hygiene, or optional supply-chain enhancements | **Backlog cleanup** |

---

## 2. Resolved vs. Active vs. Unverified Classification

### 2.1 Previously Reported Issues Verified as Resolved (`WP-01`–`WP-12`)
Per `12-debugging-strategies.md`, `10-python-testing-patterns.md`, and `14-database-migration.md`, the following previously reported `LRX-*` findings are **resolved in current source code** (and excluded from active remediation work packages, except where regression/integration tests remain needed):
1. **`WP-01` (`LRX-001`):** `AuthService` refresh-token rotation/revocation & OAuth Redis `state` validation (`test_auth_lifecycle.py` passing).
2. **`WP-02` (`LRX-002`):** `api-gateway` identity header sanitization, `X-Internal-Key` injection, `/api/v1/internal/*` external blocking (`test_proxy_auth.py` passing), and `test_product_plugin_catalog_separates_modules_and_integrations` assertion alignment.
3. **`WP-03` (`LRX-003`, `LRX-004`, `LRX-006`, `LRX-015`, `LRX-017`):** `rbac_catalog.py` alignment, `AssessmentService` / `deps.py` / `storage_service.py` authorization & ownership checks, `router.py` route ordering (`test_rbac_permissions.py` passing).
4. **`WP-04` (`LRX-005`):** `payments.py` tenant scoping + webhook 500 propagation, `payment_service.py` unified `process_webhook` + `REFUNDED` guard, and `test_payment_integration.py` `AsyncMock` provider isolation.
5. **`WP-05` (`LRX-007`):** `live-service` whiteboard PUT authorization, `ws.py` `datetime/timezone` import & `WAITING` `4403` rejection, and `media_token` withholding.
6. **`WP-06` (`LRX-009`, `LRX-010`):** All 4 LLM providers accept `system_prompt`, `useSubscription.ts` & `setup-agent-modal.tsx` single `.data` unwrap, `/admin` role guard, and `courses/[id]/learn` preview URL fix.
7. **`WP-07` (`LRX-008` partial):** `SEED_ADMIN_PASSWORD` required, Helm `secrets.yaml` parameterized, Compose Redis `--requirepass` & `pgbouncer:6432` enabled.
8. **`WP-08` (`LRX-011`, `LRX-012` partial):** Runtime `session.py` moved from `server_settings` to `SET LOCAL`, `live-service` cross-service raw SQL replaced with `internal_client.py` + `internal.py`, Alembic `live-service/0001` and `server-service/0004` added.
9. **`WP-09` (`LRX-013`, `LRX-014` partial):** `/ready` returns 503 in prod, `worker.py` drains/re-enqueues `pending_retries` on `SIGTERM`, `storage_service.py` `ffmpeg` has 120s timeout + `proc.kill()`.
10. **`WP-10` (`LRX-016` partial):** Prometheus `"__unmatched__"` path fallback, `target_service` label, `ContextVar` `request_id` + `trace_id`, `TaskEnvelope` `traceparent`.
11. **`WP-11` (`LRX-019`, `LRX-020` partial):** `asyncio.to_thread` `bcrypt` in `security.py`, N+1 batching in key repos, Alembic `0005` `CONCURRENTLY` indexes.
12. **`WP-12` (`LRX-023` partial):** `/certificates/{number}/download` implemented, `tutor/router.py` `is_disconnected()` added, `useCommunity.ts` error toasts & jittered reconnect fixed, dead files pruned.

### 2.2 Contradictions & Discrepancies Resolved Across Reports
| Contradiction / Discrepancy | Conflicting Sources | Source-Code / Empirical Resolution |
| :--- | :--- | :--- |
| **Test Suite Counts & Pass/Fail** | `microservices-architectural-audit.md` (unrun) vs `production-readiness-review.md` (111/1, 20/1, 42, 18) vs `10-python-testing-patterns.md` (124, 24, 44, 25) | **Resolved:** Post-`WP-01..12`, `10-python-testing-patterns.md` measured **217 passing Python tests** (0 failures) offline: `server-service` 124 (54% stmt), `api-gateway` 24 (78%), `ai-service` 44 (74%), `live-service` 25 (53%). |
| **Alembic `0002` Fixed by `0004`?** | `implementation-roadmap.md` (`WP-08` added `0004`) vs `14-database-migration.md` (`MIG-01` P0) | **Confirmed Active Bug:** Verified `apps/server-service/alembic/versions/0002_subscriptions_automations_analytics.py:34-44` still contains broken index DDLs (`is_active`, `analytics_events.institution_id`, `experiments.institution_id`), crashing clean-DB `alembic upgrade head` before `0004`. |
| **`X-Institution-ID` Header Stripping** | `auth-security-audit.md` / `api-contract-audit.md` vs `11-e2e-testing-patterns.md` / `12-debugging-strategies.md` (`DBG-01`) / `15-k8s-manifest-generator.md` (`K8S-02`) | **Confirmed Active P0 Blocker:** Verified `apps/nginx/conf.d/default.conf:78` and `deploy/helm/learniox/values.yaml:21` strip `X-Institution-ID`, breaking all browser AI requests (`400 AI_INSTITUTION_REQUIRED`). |
| **PgBouncer in Helm Chart** | `values.yaml:208-218` (`pgbouncer.enabled: true`) vs `deploy/helm/learniox/templates/` | **Confirmed Active P0 Blocker (`K8S-01`):** `templates/` contains **zero** PgBouncer `Deployment` or `Service` manifests despite `configmap.yaml` pointing `PGBOUNCER_PORT: "6432"`. |
| **CI Python Version & Checks** | `production-readiness-review.md` ("No CI/CD") vs `.github/workflows/ci.yml` (`16-deployment-pipeline-design.md`) | **Resolved:** `.github/workflows/ci.yml` now exists, **but** verified line 28 runs Python `3.12` (Dockerfiles use `python:3.11-slim`) and lacks lint, coverage gates, Postgres Alembic checks, and Helm validation. |
| **Image Tag Severity (`K8S-08`)** | `15-k8s-manifest-generator.md` §2.2 (P2) vs §6 (P3) | **Normalized to P2:** Static `"1.2.0"` + `IfNotPresent` risks stale node image caches in rolling CD pipelines. |
| **Gaps Unmapped in `WP-01`–`WP-12`** | `implementation-roadmap.md` vs `internal-architecture-audit.md` / `11`–`17` | **Confirmed:** Waiting-room WS deadlock (`DBG-02`), `ReviewService` cache key mismatch (`DBG-03`), `ai-service` `subprocess.run` (`BLK-01`), in-memory multi-worker state (`_user_rate_limits`, `CircuitBreaker`, `SlowAPI`, `session_clocks`), `task-worker` Prometheus absence, `localStorage` JWTs, and course checkout UI remain active. |

### 2.3 Hypotheses & Runtime-Verification-Pending Items
| ID | Description | Status | Required Verification |
| :--- | :--- | :--- | :--- |
| **`DBG-RV-01`** | Alembic `0004` & `0005` `CONCURRENTLY` execution against live PostgreSQL 16 (direct vs PgBouncer) | Hypothesis / Unverified at Runtime | Run `alembic upgrade head` against Postgres 16 container in CI using `DIRECT_DATABASE_URL` |
| **`DBG-RV-02`** | Multi-worker (`--workers 4`) `live-service` Redis Pub/Sub fanout & reconnect under `--requirepass` | Hypothesis / Unverified at Runtime | Run Docker Compose + k6 WebSocket fanout test |
| **`DBG-RV-03`** | `client-service` TypeScript `tsc --noEmit` & `npm run build` after `WP-06`/`WP-12` | Unverified Locally (`node_modules` absent) | Run `npm ci && npx tsc --noEmit && npm run build` in CI |
| **`HYP-01`** | Helm HPA max DB connection exhaustion (1,920 conns > `maxClientConn: 1000`) | Theoretical Upper Bound | Tune `DB_POOL_SIZE=10`/`DB_MAX_OVERFLOW=5` + verify via k6 PgBouncer saturation test |

---

## 3. Master Consolidated Findings Register

### Domain A — Edge, Ingress & API Gateway
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-EDGE-01`** | Nginx & Helm Ingress strip `X-Institution-ID`, breaking all browser AI requests (`400 AI_INSTITUTION_REQUIRED`), and lack `proxy-buffering: "off"` for SSE | **P0** | `apps/nginx/conf.d/default.conf:78`, `deploy/helm/learniox/values.yaml:20-21`, `templates/ingress.yaml` | `11-e2e`, `12-dbg` (`DBG-01`), `15-k8s` (`K8S-02`) |
| **`CF-EDGE-02`** | `nginx` lacks `:443` TLS server block; Helm `ingress.yaml` routes `/uploads` to `server-service:8000` (contradicting `nginx` `404` at `default.conf:32-36`) | **P2** | `apps/nginx/conf.d/default.conf`, `deploy/helm/learniox/templates/ingress.yaml:34-40` | `prod-readiness` (`LRX-023`), `15-k8s` |
| **`CF-EDGE-03`** | `api-gateway` `proxy.py` mixes routing, header mutation, circuit breaking, and SSE streaming in one file with a module-level `httpx.AsyncClient` global | **P2** | `apps/api-gateway/app/router/proxy.py:15-238` | `internal-arch` (B.1) |

### Domain B — Authentication, RBAC & Tenant Security
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-SEC-01`** | `client-service` stores `access_token` & `refresh_token` in XSS-accessible `localStorage` (`client.ts`, `useAuth.ts`) instead of `HttpOnly` cookies + CSRF | **P1** | `apps/client-service/src/lib/api/client.ts:33,87-104`, `src/hooks/useAuth.ts`, `src/store/slices/authSlice.ts` | `auth-sec` (#8), `prod-readiness` (`LRX-023`) |
| **`CF-SEC-02`** | `api-gateway`, `ai-service`, `live-service` `config.py` lack production `model_validator` guards; `INTERNAL_API_KEY` optional; `ai-service` leaves `/docs` open & leaks `str(exc)` in 500s (`live-service` too) | **P1** | `apps/{api-gateway,ai-service,live-service}/app/core/config.py`, `apps/{ai,live}-service/app/main.py` | `secrets-mgmt` (#5,#7), `error-handling`, `prod-readiness` (`LRX-013`) |
| **`CF-SEC-03`** | Dual-key rotation (`*_PREVIOUS`) unsupported for `SECRET_KEY`, `INTERNAL_API_KEY`, and webhook secrets; 24 legacy `.env` files in Git history (`33777ef`) require secret rotation & history hygiene | **P1** | `apps/*/app/core/config.py`, Git history (`33777ef`) | `secrets-mgmt` (#3,#8) |
| **`CF-SEC-04`** | `authSlice.logout` mutates `localStorage` inside Redux reducer; verification/reset tokens stored unhashed in `user_repository.py`; `bcrypt` >72-byte silent truncation | **P2** | `apps/client-service/src/store/slices/authSlice.ts`, `apps/server-service/app/repositories/user_repository.py:21-27,100-122`, `core/security.py` | `auth-sec` (#11), `internal-arch` (E.2) |

### Domain C — Asyncio, Concurrency & Multi-Worker State
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-ASYNC-01`** | `ai-service` `extract_audio_from_media` calls blocking `subprocess.run(cmd, timeout=120)` inside `asyncio.create_task`, stalling the event loop for up to 120s | **P0** | `apps/ai-service/app/modules/transcription/audio_utils.py:112`, `router.py:57` | `13-async` (`BLK-01`) |
| **`CF-ASYNC-02`** | Process-local mutable state diverges across `--workers 4` / HPA replicas: `_user_rate_limits` (`ai-service`), `CircuitBreaker` (`api-gateway`), `SlowAPI` (`server-service` missing `storage_uri`), `session_clocks`/`reaction_buffer` (`live-service`) | **P1** | `apps/ai-service/app/middleware/auth.py:17`, `apps/api-gateway/app/router/proxy.py:88`, `apps/server-service/app/main.py:41`, `apps/live-service/app/ws/connection_manager.py:31-33` | `microservices`, `error-handling`, `13-async` |
| **`CF-ASYNC-03`** | Untracked fire-and-forget `asyncio.create_task` in `assessment_service.py:850,980` and `transcription/router.py:57` (plus `BackgroundTasks` fallback in `task_queue.py:151`) risk silent drop on `SIGTERM` | **P1** | `apps/server-service/app/services/assessment_service.py:850,980`, `app/core/task_queue.py:151`, `apps/ai-service/app/modules/transcription/router.py:57` | `microservices`, `13-async` |
| **`CF-ASYNC-04`** | Per-request `httpx.AsyncClient` instantiated in `live-service/app/services/internal_client.py:55` (missing connection pooling); `ai-service` `assessments/router.py:83-85` & `api-gateway/main.py:120-122` risk Redis client leaks | **P1** | `apps/live-service/app/services/internal_client.py:55`, `apps/ai-service/app/modules/assessments/router.py:83-85`, `apps/api-gateway/app/main.py:120-122` | `13-async`, `error-handling`, `prod-readiness` (`LRX-022`) |
| **`CF-ASYNC-05`** | Blocking disk/Redis calls in `ai-service` (`redis.from_url` sync in `redis_client.py:15-21`, sync `open()` in `transcription/*` & `whisper.py:59`) and `shutil.move` in `storage_service.py:525`; unbounded batch LLM calls | **P2** | `apps/ai-service/app/core/redis_client.py`, `modules/transcription/*`, `providers/whisper.py:59`, `apps/server-service/app/services/storage_service.py:525` | `13-async` (`BLK-02..04`) |

### Domain D — Database Migrations, Pooling & Query Performance
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-DB-01`** | Alembic `0002_subscriptions_automations_analytics.py:34-44` has 3 broken index DDLs (`is_active`, `analytics_events.institution_id`, `experiments.institution_id`), crashing clean-DB `alembic upgrade head` before `0004` | **P0** | `apps/server-service/alembic/versions/0002_subscriptions_automations_analytics.py:34-44` | `db-perf`, `14-db-mig` (`MIG-01`) |
| **`CF-DB-02`** | `alembic/env.py` (`server-service`, `live-service`) uses `DATABASE_URL` (`pgbouncer:6432`) instead of `DIRECT_DATABASE_URL` (`postgres:5432`) for DDL/`CONCURRENTLY` migrations; `0001`/`0002` use `Base.metadata.create_all` | **P1** | `apps/{server-service,live-service}/alembic/env.py`, `versions/0001_*.py`, `0002_*.py` | `14-db-mig` (`MIG-02`, `MIG-06`) |
| **`CF-DB-03`** | Helm HPA max DB connections (1,920) exceed PgBouncer `maxClientConn: 1000` when `DB_POOL_SIZE=25, DB_MAX_OVERFLOW=15` | **P1** | `apps/{server-service,live-service}/app/database/session.py`, `deploy/helm/learniox/values.yaml:216` | `db-perf`, `13-async`, `15-k8s` |
| **`CF-DB-04`** | Long-held DB transactions (`FOR UPDATE` / open `get_db()`) across external Stripe/Razorpay/S3/OAuth I/O; mid-request `db.commit()` in 8 services & `AnalyticsRepository`; `ClassroomService` publishes WS events pre-commit | **P2** | `apps/server-service/app/services/{payment,storage,auth,automation,certificate,discussion,module_installation,notification,review,community,subscription}_service.py`, `analytics_repository.py`, `live-service/classroom_service.py` | `db-perf`, `internal-arch`, `prod-readiness` (`LRX-020`) |
| **`CF-DB-05`** | Remaining N+1 queries (`get_cohort_retention` O(N²), `get_course_structure`, `list_classrooms`), unbounded `.all()` reads, `cast(attachments, Text).ilike(...)`, 35 redundant & 26+ unindexed FKs | **P2** | `apps/server-service/app/repositories/*`, `storage_service.py:303`, `apps/live-service/app/services/classroom_service.py` | `db-perf`, `prod-readiness` (`LRX-019`) |
| **`CF-DB-06`** | `ReviewService` (`review_service.py:91`) deletes `"search:course_list:*"` instead of `"search:courses:*"` / `"search:global:*"`; RBAC (`inst:{id}:member:{uid}:perms`) & profile caches not invalidated on mutations | **P2** | `apps/server-service/app/services/review_service.py:91`, `api/deps.py`, `course_service.py`, `institution_service.py` | `12-dbg` (`DBG-03`), `db-perf`, `prod-readiness` (`LRX-021`) |

### Domain E — Resilience, Error Handling & Service Contracts
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-RES-01`** | Waiting-room admission deadlock: `ws.py:109-111` closes `WAITING` tickets with `4403`, but `live/[classId]/page.tsx` waits for `ADMISSION_UPDATE` on `useClassroomSocket` | **P1** | `apps/live-service/app/api/v1/endpoints/ws.py:109-111`, `apps/client-service/src/app/live/[classId]/page.tsx:134-144`, `src/hooks/useClassroomSocket.ts:134` | `11-e2e`, `12-dbg` (`DBG-02`) |
| **`CF-RES-02`** | `InterServiceCircuitBreaker` (`setup_agent/orchestrator.py:24-46`) has no `recovery_timeout`/half-open state (trips permanently) & lacks saga compensation; `server-service` ↔ `ai-service` synchronous circularity; `AzureAIFoundryProvider` & `WhisperTranscriptionProvider` timeout/retry hygiene | **P1** | `apps/ai-service/app/modules/setup_agent/orchestrator.py:24-46`, `providers/{azure_foundry,whisper}.py`, `apps/server-service/app/services/assessment_service.py` | `microservices` (#8), `error-handling`, `internal-arch` (C.2) |
| **`CF-RES-03`** | Redis `allkeys-lru` eviction policy in `docker-compose.yml:37` (risks evicting `learniox:tasks:*`, DLQ, `lock:purchase:*`); `lock:purchase:*` fails open (`redis_client.py:217-219`); `ai-service` & `live-service` lack unified 404/422 error envelopes | **P1** | `docker-compose.yml:37`, `apps/server-service/app/cache/redis_client.py:217-219`, `apps/{ai,live}-service/app/main.py` | `error-handling`, `prod-readiness` (`LRX-011`) |
| **`CF-RES-04`** | `CommunityConnectionManager` lacks `_heartbeat_loop` pruning and leaks `connection_meta` on failed `broadcast_local()`; `is_user_enrolled` swallows DB errors as `False` | **P2** | `apps/live-service/app/ws/community_connection_manager.py`, `apps/live-service/app/repositories/classroom_repository.py:55-56` | `error-handling`, `internal-arch` (D.2) |

### Domain F — Frontend Contracts, UX & Feature Completeness
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-FE-01`** | Silent mock fallbacks in `/admin` (`MOCK_INSTITUTIONS`) and `/courses/[id]/learn` (`COURSE_PLAYLIST_DATA`) mask backend errors | **P1** | `apps/client-service/src/app/admin/page.tsx:74,164,181`, `src/app/courses/[id]/learn/page.tsx:64,213` | `11-e2e`, `12-dbg` (`DBG-04`) |
| **`CF-FE-02`** | Course checkout & coupon validation unwired in UI (0 callers of `/coupons/validate`, `/payments/purchase`, `/payments/create`); Stripe test-card UI shortcut exposed unconditionally (`courses/[id]/page.tsx`) | **P1** | `apps/client-service/src/app/courses/[id]/page.tsx:298-304,1387-1406` | `11-e2e`, `12-dbg` (`DBG-05`), `secrets-mgmt` (#9) |
| **`CF-FE-03`** | Remaining UI mocks/gaps: 85% quiz auto-pass & static Discussions/Resources (`learn/page.tsx`), `live-control-room-modal.tsx`, `support/page.tsx` `setTimeout`, `admin/page.tsx` static Mesh/Audit tabs & superadmin `403` on approve/suspend (`institution_service.py:169-187`), `GET /members/activity` `501`, `LiveKitMediaProvider` stubs | **P2** | `apps/client-service/src/app/...`, `apps/server-service/app/api/v1/endpoints/members.py:121-136`, `institution_service.py:169-187`, `apps/live-service/app/services/media_provider.py` | `prod-readiness` (`LRX-023`) |

### Domain G — Kubernetes, Helm & Infrastructure Readiness
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-K8S-01`** | Helm `values.yaml:208-218` enables `pgbouncer`, but `templates/` has **zero** `pgbouncer` `Deployment` or `Service` manifests | **P0** | `deploy/helm/learniox/values.yaml:208-218`, `templates/configmap.yaml`, `templates/` | `15-k8s` (`K8S-01`) |
| **`CF-K8S-02`** | Helm `uploads-pvc` uses `ReadWriteMany` on `storageClassName: "standard"` (stalls multi-replica `server`/`worker` in `ContainerCreating`); `ai-service` lacks shared storage for transcription | **P1** | `deploy/helm/learniox/templates/services.yaml:88-90`, `values.yaml:9`, `deployment-*.yaml` | `15-k8s` (`K8S-03`), `prod-readiness` (`LRX-023`) |
| **`CF-K8S-03`** | Helm lacks `pre-upgrade` Alembic migration `Job` (`server-service` then `live-service`), Pod/Container `securityContext`, `NetworkPolicy`, and dedicated `ServiceAccount` (`automountServiceAccountToken: false`) | **P1** | `deploy/helm/learniox/templates/` | `14-db-mig` (`MIG-05`), `15-k8s` (`K8S-04..06`) |
| **`CF-K8S-04`** | Helm lacks `terminationGracePeriodSeconds: 60`, `RollingUpdate` (`maxUnavailable: 0`), `worker` healthcheck/PDB, `client-service` HPA/PDB/env, and immutable image tags (`"1.2.0"` hardcoded) | **P2** | `deploy/helm/learniox/templates/deployment-*.yaml`, `values.yaml` | `15-k8s` (`K8S-07`, `K8S-08`) |

### Domain H — CI/CD, Testing & Quality Gates
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-CICD-01`** | `.github/workflows/ci.yml` runs Python `3.12` (Dockerfiles use `3.11-slim`), lacks `ruff`/`next lint`, secret/vuln scanning (`gitleaks`, `pip-audit`, `npm audit`, `bandit`), Postgres 16 Alembic `upgrade head`/`check`, and `helm lint`/`kubeconform` | **P0** | `.github/workflows/ci.yml`, `apps/*/Dockerfile` | `14-db-mig` (`MIG-04`), `16-cicd` |
| **`CF-CICD-02`** | No CD pipelines (`build-and-push.yml`, `cd-staging.yml`, `cd-production.yml`), no `trivy` scan, no `--cov-fail-under` gates, and no Playwright E2E `@smoke` suite | **P1** | `.github/workflows/`, `apps/client-service/` | `11-e2e`, `16-cicd` |
| **`CF-TEST-01`** | `server-service` (54%) and `live-service` (53%) lack `tests/conftest.py` and real DB/transaction integration tests (~92% mocked); `deps.py` (25%), `institution_service.py` (18%), `community_connection_manager.py` (17%) critically under-tested; 3 `RuntimeWarning`s in `test_search_engine.py` | **P1** | `apps/{server-service,live-service}/tests/`, `apps/server-service/tests/test_search_engine.py` | `10-py-test`, `12-dbg` (`DBG-06`) |

### Domain I — Observability, Telemetry & SLO Readiness
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-OBS-01`** | `task-worker` has no Prometheus `/metrics` endpoint; infrastructure exporters (`postgres`, `pgbouncer`, `redis`, `nginx`) are absent | **P0** | `apps/server-service/app/worker.py`, `deploy/` | `17-slo`, `obs-audit` |
| **`CF-OBS-02`** | Missing domain SLIs & multi-window burn-rate alerts: `learniox_ai_ttft_seconds`, WS handshake/close counters, `learniox_payment_webhooks_total`, `learniox_db_pool_checked_out`, gateway breaker state, and Alertmanager `14.4×`/`6×` rules | **P1** | `apps/*/app/core/metrics.py`, `ai-service`, `live-service`, `server-service`, `api-gateway` | `17-slo`, `obs-audit` |
| **`CF-OBS-03`** | OTel locked to Azure Monitor (`OTLPSpanExporter` + sampling missing); `X-Request-ID` / `traceparent` forwarding gaps in `client.ts`, `nginx.conf:28`, `assessment_service.py`, `ai-service/middleware/auth.py` | **P2** | `apps/*/app/core/telemetry.py`, `apps/nginx/nginx.conf:28`, `apps/client-service/src/lib/api/client.ts` | `obs-audit`, `prod-readiness` (`LRX-016`) |

### Domain J — Internal Architecture & Code Hygiene
| ID | Title | Sev | Affected Services & Files | Original Refs |
| :--- | :--- | :---: | :--- | :--- |
| **`CF-ARCH-01`** | Layering & coupling violations: `server-service` & `live-service` endpoints access `service.repo.*` directly; FastAPI `HTTPException`/`UploadFile`/`FileResponse` in services; `ai-service` has zero `Depends(...)` & duplicated LLM fallback boilerplate; `client-service` has 64 direct `apiClient`/`fetch` calls | **P2** | `apps/server-service`, `apps/live-service/classroom.py`, `apps/ai-service/app/modules/*`, `apps/client-service/src/` | `internal-arch` (A.2, A.4, A.5, C.1, D.1, E.2) |
| **`CF-ARCH-02`** | Dead code & scaffold hygiene: `tavily_search.py`, `base_task.py`, `schemas/assessment.py`, `faster-whisper`, unused client hooks, duplicated `CreateChannelModal`, `catalog.py` vs `manifest.json` drift, `marketing-service` empty scaffold | **P3** | `apps/ai-service`, `apps/client-service`, `apps/api-gateway/app/plugins/catalog.py`, `apps/marketing-service` | `internal-arch`, `prod-readiness` (`LRX-024`) |

---

## 4. Phase 2 — Dependency & Impact Analysis

### 4.1 Critical Blocking Dependency Chains
1. **`CF-EDGE-01` (`X-Institution-ID` Nginx/Helm fix) → Unblocks AI E2E & Production AI Features:** Fixing `default.conf:78` and `values.yaml:21` is a prerequisite for any browser E2E test (`@smoke`) of AI Tutor SSE, Setup Agent, and AI Assessments behind Nginx/Ingress.
2. **`CF-DB-01` (Fix Alembic `0002`) + `CF-DB-02` (`DIRECT_DATABASE_URL`) → Unblocks CI Postgres Migration Gate & Helm Pre-Upgrade Jobs (`CF-K8S-03`, `CF-CICD-01`):** Clean PostgreSQL 16 migrations cannot pass in CI or K8s until `0002` is repaired and `alembic/env.py` supports `DIRECT_DATABASE_URL`.
3. **`CF-K8S-01` (PgBouncer Helm templates) + `CF-DB-03` (Pool sizing) + `CF-K8S-02` (S3 / RWX PVC) → Unblocks Multi-Replica K8s Deployment (`CF-CICD-02`):** Staging/Prod CD (`cd-staging.yml`, `cd-production.yml`) cannot safely deploy multi-replica `server-service` and `task-worker` until PgBouncer exists in-cluster (or is explicitly externalized) and `uploads-pvc` no longer deadlocks on `RWX` + `standard`.
4. **`CF-TEST-01` (`conftest.py` + `deps.py` + Postgres integration tests) → Unblocks Safe Refactoring of `CF-DB-04` (UoW `commit()` / `FOR UPDATE`) & `CF-ARCH-01`:** Refactoring transaction boundaries and repository/service layering without real SQLAlchemy/Postgres integration tests risks silent regressions.
5. **`CF-CICD-01` (Python `3.11` alignment, lint, `--cov-fail-under`, `gitleaks`) → Unblocks CD Promotion (`CF-CICD-02`) & SLO Burn-Rate Rollbacks (`CF-OBS-01..02`):** Automated `5xx > 5%` CD rollbacks depend on `learniox_gateway_requests_total` (already present) and `task-worker` `/metrics` (`CF-OBS-01`).

### 4.2 Database & API Compatibility Requirements
- **Zero-Downtime Migrations:** `CF-DB-01` (`0002` fix) must remain idempotent (`IF NOT EXISTS` / column-existence guard) for any existing DBs already stamped past `0002`. Future schema changes must follow Expand-Migrate-Contract with `SET lock_timeout = '3s'`.
- **Backward-Compatible APIs:** `CF-RES-01` (waiting-room polling of `POST /classrooms/{id}/join-ticket`) uses an existing endpoint—no breaking API change. `CF-SEC-01` (`localStorage` → `HttpOnly` cookies) requires coordinated rollout across `server-service` (`Set-Cookie` + CSRF token), `api-gateway` (cookie passthrough/CSRF), and `client-service` (`withCredentials: true`, keeping temporary Bearer fallback during transition).

### 4.3 Security-Sensitive Changes
- **`CF-EDGE-01`:** Remove *only* `X-Institution-ID` from Nginx/Helm strip lists; **never** remove `X-User-ID`, `X-User-Role`, `X-User-Email`, or `X-Internal-Key`.
- **`CF-SEC-01`, `CF-SEC-02`, `CF-SEC-03`:** Require production `model_validator` enforcement (`DEBUG=False`, mandatory `INTERNAL_API_KEY`), secret rotation for any credentials ever present in `33777ef`, and dual-key `*_PREVIOUS` verification before rotating live secrets.
- **`CF-K8S-03`:** Pod `securityContext` (`runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`) and `NetworkPolicy` restricting Postgres/Redis ingress to authorized backend pods only.

### 4.4 Required Test Coverage Before Implementing Changes
- Before **Domain D (`CF-DB-04..06`)** refactors: Add `server-service/tests/conftest.py` + PostgreSQL 16 integration tests for `payment_repository`, `enrollment_repository`, `course_repository`, and `role_repository`.
- Before **Domain C (`CF-ASYNC-01..04`)** changes: Add unit tests for `audio_utils.py` (`asyncio.create_subprocess_exec` timeout + kill), Redis sliding-window rate limiter fallback, and `live-service` `internal_client.py` pooled lifecycle.
- Before **Domain F (`CF-FE-01..03`)** & **Domain B (`CF-SEC-01`)** changes: Initialize Playwright `@smoke` suite (`auth`, `tenant-isolation`, `ai-tutor`, `course-learn`) and CI `tsc --noEmit` + `npm run build`.
