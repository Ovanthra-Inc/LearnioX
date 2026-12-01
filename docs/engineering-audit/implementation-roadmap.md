# LearnioX — Consolidated Production Readiness Implementation Roadmap

**Created:** 2026-12-02  
**Source Basis:** Deduplicated and revalidated from all completed audit reports in `docs/engineering-audit/`.  
**Execution Rule:** Implement **one approved work package at a time**, running its test plan and verifying no regressions before starting the next package. Do not modify application code until a work package is explicitly approved.

---

## 1. Recommended Order of Execution

```text
Phase 1 (P0 Security & Correctness — Immediate)
  WP-01 (Auth Lifecycle & OAuth)
  WP-02 (Edge & Gateway Trust Boundary)
  WP-03 (Server-Service Multi-Tenant RBAC & IDOR)
  WP-04 (Payment, Webhook & Subscription Integrity)
  WP-05 (Live-Service AuthZ, WS Safety & Latent NameError)
  WP-06 (SetupAgent Signature Bug & Client-Service P0 Contract Fixes)

Phase 2 (P1 Infra, Pooling, Migrations, Probes & Worker)
  WP-07 (Secrets Hygiene, Helm Parity & PgBouncer/Redis Config)
  WP-08 (Alembic Schema Fixes & Live-Service Migrations)
  WP-09 (Readiness Probes, Prod Config Guards, Worker Shutdown & Subprocess Cleanup)

Phase 3 (P2 Observability, Resilience & DB Performance)
  WP-10 (Observability: Cardinality, Log Correlation & OTLP/Worker Tracing)
  WP-11 (Query Performance, Transaction Boundaries & Cache Invalidation)

Phase 4 (P3 Hygiene, Dead Code & CI/CD)
  WP-12 (WS/SSE Polish, Dead Code Pruning, Frontend Tests & GitHub Actions CI)
```

---

## 2. Work Packages

### WP-01 — Auth Lifecycle, Token Rotation & Google OAuth Hardening
- **Task ID & Priority:** `WP-01` | **P0**
- **Problem Statement:** `/auth/refresh`, `/auth/logout` (with token), `GET /auth/sessions`, and `DELETE /auth/sessions/{id}` crash with `AttributeError`; Google OAuth allows deactivated users to log in; OAuth `state` is not forwarded by the frontend; verification/reset tokens are stored in plaintext.
- **Root Cause:** `AuthService` calls `TokenRepository` method names that do not exist (`rotate_refresh_token`, `revoke_refresh_token`, `get_active_sessions_by_user_id`, `revoke_session_by_id`), and `authenticate_with_google_code` skips `user.is_active`.
- **Affected Services & Files:**
  - `apps/server-service/app/services/auth_service.py`, `app/repositories/token_repository.py`, `app/repositories/user_repository.py`, `app/api/v1/endpoints/auth.py`, `app/core/security.py`
  - `apps/client-service/src/app/auth/callback/[provider]/page.tsx`, `src/hooks/useAuth.ts`
- **Proposed Implementation:**
  1. Align `AuthService` calls with `TokenRepository` (`revoke_token`, `get_active_sessions_for_user`, `delete_session`), add atomic rotation + reuse family revocation, and align cookie `max_age` with `REFRESH_TOKEN_EXPIRE_DAYS`.
  2. Enforce `user.is_active` in `authenticate_with_google_code`.
  3. Forward `state` query param from `client-service` OAuth callback to `/auth/google/callback`.
  4. Hash `verification_token` and `reset_password_token` with `hash_token()` before DB storage/lookup.
- **Cross-Service Impact:** `server-service` <-> `client-service` (OAuth `state` param).
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Preserves `/api/v1/auth/*` request/response schemas and cookie names.
- **Acceptance Criteria:** Refresh rotates tokens and revokes family on reuse; deactivated users get `403` on Google OAuth; OAuth `state` succeeds end-to-end in production mode.
- **Test Plan:** Run `pytest tests/test_auth_lifecycle.py` + add tests for refresh rotation, reuse revocation, session CRUD, and disabled-user OAuth.
- **Rollback Strategy:** Revert `WP-01` commit; no schema changes required.
- **Dependencies & Complexity:** None | **Medium**

### WP-02 — Edge & API Gateway Trust Boundary Hardening
- **Task ID & Priority:** `WP-02` | **P0**
- **Problem Statement:** `api-gateway` forwards `/api/v1/internal/*` to `server-service` with a stamped `X-Internal-Key`, exposing internal endpoints externally; `X-Institution-ID` is not stripped by `api-gateway` or `nginx` `/api/v1/live/ws/`.
- **Root Cause:** `/api/v1` catch-all route in `routes.py` matches `/api/v1/internal/*` and `proxy_handler` unconditionally injects `INTERNAL_API_KEY`.
- **Affected Services & Files:**
  - `apps/api-gateway/app/router/proxy.py`, `app/main.py`, `tests/test_gateway_routing_and_features.py`
  - `apps/nginx/conf.d/default.conf`
- **Proposed Implementation:**
  1. Reject any path starting with `/api/v1/internal` in `proxy_handler` with HTTP `403` (`APIResponse.fail(..., code="FORBIDDEN")`).
  2. Strip `x-institution-id` and `x-forwarded-host` in `proxy.py` (or strip `X-Institution-ID` in `nginx` `/api/v1/live/ws/` as well).
  3. Fix the failing catalog assertion in `tests/test_gateway_routing_and_features.py:134` (or align `catalog.py`).
- **Cross-Service Impact:** Blocks external access to `server-service` `/api/v1/internal/*`; `ai-service` -> `server-service` direct calls remain unaffected.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Public/authenticated `/api/v1/*` routes unchanged; `/api/v1/internal/*` is internal-only.
- **Acceptance Criteria:** External requests to `/api/v1/internal/*` through Gateway return `403`; `apps/api-gateway` `pytest -q` passes 100%.
- **Test Plan:** Add Gateway proxy regression test for `/api/v1/internal/institutions/{id}/ai-access` returning `403` and run `pytest -q` in `apps/api-gateway`.
- **Rollback Strategy:** Revert `WP-02` commit.
- **Dependencies & Complexity:** None | **Low**

### WP-03 — Server-Service Multi-Tenant RBAC, Catalog Alignment & IDOR Fixes
- **Task ID & Priority:** `WP-03` | **P0**
- **Problem Statement:** Cross-tenant privilege escalation and IDORs exist in `roles.py`, `permissions.py`, `assessment_service.py` (quizzes/questions/assignments/submissions/attempts/tasks), `members.py`, `invites.py`, `coupons.py`, `memberships.py`, `storage.py`, and `courses.py`; undefined permission codes block non-owner admins; `discovery_*` shadows `/courses/{trending,latest}` and `/institutions/{trending,popular}`.
- **Root Cause:** Service methods accept `user_id` without enforcing ownership/RBAC, `require_institution_owner()` checks ownership of *any* institution, and `PERMISSIONS_CATALOG` drifted from endpoint strings.
- **Affected Services & Files:**
  - `apps/server-service/app/core/rbac_catalog.py`, `app/api/deps.py`, `app/api/v1/router.py`, `app/api/v1/endpoints/{roles,permissions,quizzes,questions,assignments,submissions,attempts,assessment_tasks,members,invites,coupons,memberships,storage,courses,institutions,enrollments}.py`, `app/services/{role,assessment,member,course,seed}_service.py`
- **Proposed Implementation:**
  1. Enforce `require_permission` + `role.institution_id == member.institution_id` in `roles.py`/`permissions.py`.
  2. Enforce course-admin/instructor RBAC and student ownership across `AssessmentService` and `submissions.py`/`attempts.py`/`assessment_tasks.py`.
  3. Add `require_permission` to `members.py` (`invites/{id}`, `members/search`, `members/statistics`, `members/{id}`), `coupons.py` (`GET /coupons`), `memberships.py` (`GET /membership/statistics`), `storage.py` (`GET /storage/statistics`), `courses.py` (`GET /courses/{id}/statistics`), and verify `user.email == invite.email` in `member_service.py`.
  4. Align `PERMISSIONS_CATALOG` with `student.manage`, `course.analytics`, `membership.manage`, `institution.settings.view` (or update endpoint strings to match catalog).
  5. Reorder `discovery_*` routers after `courses_router`/`institutions_router` in `router.py`.
- **Cross-Service Impact:** `client-service` admin/studio callers must hold valid RBAC permissions.
- **Database Migration Requirements:** None (permission seeding is idempotent).
- **API Compatibility Requirements:** Preserves all endpoint paths and response schemas; unauthorized callers receive `403`.
- **Acceptance Criteria:** Zero cross-tenant IDORs; non-owner admins with catalog permissions succeed; `test_rbac_permissions.py` and `test_security_regressions.py` pass.
- **Test Plan:** Add cross-tenant `403` tests for roles, assessments, submissions, invites, and stats; run `pytest -q` in `apps/server-service`.
- **Rollback Strategy:** Revert `WP-03` commit.
- **Dependencies & Complexity:** None | **High**

### WP-04 — Payment, Webhook & Subscription Integrity
- **Task ID & Priority:** `WP-04` | **P0**
- **Problem Statement:** `GET /payments/{history,statistics}` leak cross-tenant payments; `POST /payments/webhook` skips HMAC in dev and swallows DB errors (`except: pass` + `200 OK`); `PaymentService.process_webhook` is defined twice (shadowing membership & `payment.failed` handling); `POST /payments/purchase` returns `200 mock_initiated` when unauth; `test_payment_integration.py` fails against live Razorpay.
- **Root Cause:** `require_institution_owner()` is not tenant-scoped; duplicate method definition in `PaymentService`; silent `try/except` in `payments.py`.
- **Affected Services & Files:**
  - `apps/server-service/app/api/v1/endpoints/payments.py`, `app/services/{payment_service,subscription_service}.py`, `app/services/payment_provider.py`, `tests/test_payment_integration.py`
- **Proposed Implementation:**
  1. Scope `GET /payments/{history,statistics}` by verified `institution_id` + `require_permission("payment.view")`; require `get_current_active_user` on `POST /payments/purchase`; bind `user_id` on `POST /payments/create` and tighten `GET /payments/{id}` check.
  2. Merge the two `PaymentService.process_webhook` definitions (`:763-966` + `:1086-1254`), add `PaymentStatus.REFUNDED` idempotency guard, and require non-empty `RAZORPAY_WEBHOOK_SECRET` before verification.
  3. Remove `except Exception: pass` in `payments.py:108-121` and return HTTP `500` on DB persistence failure; move raw ORM update out of `payments.py` into `PaymentService`.
  4. Mock external Razorpay HTTP calls in `tests/test_payment_integration.py` so the suite runs deterministically offline.
- **Cross-Service Impact:** None.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Preserves `/api/v1/payments/*`, `/api/v1/webhooks/*`, `/api/v1/purchases/*`.
- **Acceptance Criteria:** `test_payment_integration.py` passes offline; cross-tenant payment history returns `403`; webhook DB errors return `500`.
- **Test Plan:** Run `pytest tests/test_payment*.py` + full `apps/server-service` `pytest -q`.
- **Rollback Strategy:** Revert `WP-04` commit.
- **Dependencies & Complexity:** `WP-03` | **Medium**

### WP-05 — Live-Service Authorization, WebSocket Safety & Latent `NameError`
- **Task ID & Priority:** `WP-05` | **P0**
- **Problem Statement:** `PUT /sessions/{session_id}/whiteboard/{page_number}` lacks `_authorize_session`; `POST /classrooms` skips institution membership check; `ws.py:224` raises `NameError` (`datetime`/`timezone` unimported) on `WHITEBOARD_STROKE`; `WAITING` users receive `media_token` and WS access; `DEBUG=True` bypasses WS auth.
- **Root Cause:** Missing authorization guards in `classroom.py` / `ws.py` and missing import in `ws.py`.
- **Affected Services & Files:**
  - `apps/live-service/app/api/v1/endpoints/{classroom,ws}.py`, `app/services/classroom_service.py`, `tests/test_live_classroom.py`, `tests/test_ws_hub.py`
- **Proposed Implementation:**
  1. Import `datetime, timezone` in `ws.py`.
  2. Add `_authorize_session(service, session_id, user_id)` to `PUT /sessions/{session_id}/whiteboard/{page_number}`.
  3. Verify `user_id` is an active member/instructor of `data.institution_id` on `POST /classrooms`.
  4. Withhold `media_token` (or `can_subscribe=False`) when `admission_status == "WAITING"`, enforce `admission_status == "ADMITTED"` in `ws.py`, default `guest_allowed` to `False` in `create_join_ticket`, and restrict `test_ticket_`/`mock_` WS bypasses to `ENVIRONMENT == "test"`.
- **Cross-Service Impact:** `client-service` waiting room users must wait for `ADMISSION_UPDATE` before connecting media/WS.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Preserves REST and WS message schemas.
- **Acceptance Criteria:** Unauthorized whiteboard PUT returns `403`; `WAITING` user cannot connect to WS; `WHITEBOARD_STROKE` succeeds without `NameError`; `apps/live-service` `pytest -q` passes.
- **Test Plan:** Add tests in `test_live_classroom.py` and `test_ws_hub.py` and run `pytest -q` in `apps/live-service`.
- **Rollback Strategy:** Revert `WP-05` commit.
- **Dependencies & Complexity:** None | **Medium**

### WP-06 — SetupAgent `TypeError` Fix & Client-Service P0 Contract Fixes
- **Task ID & Priority:** `WP-06` | **P0**
- **Problem Statement:** `SetupAgentOrchestrator.generate_plan` passes unsupported `system_prompt=` to `generate_text()`, forcing deterministic fallback; `useSubscription.ts` and `setup-agent-modal.tsx` double-unwrap `res.data.data`; `courses/[id]/learn/page.tsx:197` calls non-existent `/api/v1/storage/preview/{id}`; `/admin` lacks role guard; `youtube-studio-view.tsx:125` defaults missing role to `"OWNER"`; `ai-tutor-drawer.tsx:183` omits `Bearer` token.
- **Root Cause:** `apiClient` response interceptor already unwraps `response.data`, mismatched URL path, and missing frontend auth guards.
- **Affected Services & Files:**
  - `apps/ai-service/app/providers/{base,azure_foundry,gemini,mock}.py`, `app/modules/setup_agent/orchestrator.py`
  - `apps/client-service/src/hooks/useSubscription.ts`, `src/components/institution/studio/{setup-agent-modal,youtube-studio-view}.tsx`, `src/app/courses/[id]/learn/page.tsx`, `src/app/admin/page.tsx`, `src/components/classroom/ai-tutor-drawer.tsx`
- **Proposed Implementation:**
  1. Add `system_prompt: Optional[str] = None` to `BaseLLMProvider.generate_text` and all provider implementations.
  2. Fix double `.data` unwrap in `useSubscription.ts` (`res.data`) and `setup-agent-modal.tsx` (`response?.data`).
  3. Fix video preview URL to `/api/v1/storage/files/${fileId}/preview`.
  4. Gate `/admin` on authenticated `is_superuser`/admin role; default missing `institution.role` in `youtube-studio-view.tsx` to least privilege.
  5. Attach `Authorization: Bearer` header in `ai-tutor-drawer.tsx` `fetch()`.
- **Cross-Service Impact:** Fixes `client-service` <-> `server-service` and `client-service` <-> `ai-service` contracts.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Aligns client with existing backend APIs; no breaking backend changes.
- **Acceptance Criteria:** `SetupAgentOrchestrator` invokes LLM without `TypeError`; `tsc --noEmit` & `npm run build` pass; `ai-service` `pytest -q` passes.
- **Test Plan:** Add `ai-service` unit test for `generate_plan` with `system_prompt`; run `tsc --noEmit` and `npm run build` in `apps/client-service`.
- **Rollback Strategy:** Revert `WP-06` commit.
- **Dependencies & Complexity:** None | **Low–Medium**

### WP-07 — Secrets Hygiene, Helm Parity, PgBouncer Routing & Redis Auth/Eviction
- **Task ID & Priority:** `WP-07` | **P1**
- **Problem Statement:** `seed_service.py` hardcodes admin password with `AUTO_SEED=True`; Helm commits plaintext `secrets.yaml` and omits Postgres/Redis/PgBouncer, `DATABASE_URL`, `INTERNAL_API_KEY`, `X-Internal-Key` strip, and `/uploads` parity; Compose shares entire `.env` with all services, runs unauthenticated Redis with `allkeys-lru` on queues, and `.env` bypasses PgBouncer (`postgres:5432`).
- **Root Cause:** Dev-centric `.env` / Compose / Helm defaults carried forward without least-privilege scoping.
- **Affected Services & Files:**
  - `apps/server-service/app/services/seed_service.py`, `app/core/config.py`, `app/main.py`
  - `deploy/helm/learniox/values.yaml`, `templates/{secrets,configmap,ingress,deployment-*}.yaml`
  - `docker-compose.yml`, `.env.example`, `apps/*/.dockerignore`
- **Proposed Implementation:**
  1. Require `SEED_ADMIN_PASSWORD` from env in `seed_service.py` and skip `AUTO_SEED` when `settings.is_production` is `True`.
  2. Parameterize Helm `secrets.yaml` (or use `ExternalSecret` template) with no hardcoded passwords, add `X-Internal-Key` to `more_clear_input_headers`, remove `/uploads` ingress route, and add missing `DATABASE_URL`/`INTERNAL_API_KEY`/`AUTO_SEED=false` + PgBouncer/Redis/Postgres chart wiring or documented external values.
  3. Route `DATABASE_URL` through `pgbouncer:6432` (update `.env.example`, Compose `depends_on: pgbouncer`), enable Redis `--requirepass`, and set `noeviction` for queue/lock Redis (or separate queue Redis).
  4. Scope per-service env vars in Compose/Helm and add `*.pem`, `*.key`, `*.cert`, `*.crt` to all `.dockerignore` files. *(Operational note: Rotate any credentials from the 24 legacy `.env` files in Git history `33777ef`.)*
- **Cross-Service Impact:** All services connecting to Postgres/PgBouncer/Redis.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Acceptance Criteria:** `helm lint` and `helm template` succeed without hardcoded secrets; `server-service` and `live-service` connect via `pgbouncer:6432` cleanly.
- **Test Plan:** Run `helm lint deploy/helm/learniox`, verify `seed_service` tests, and validate Compose config (`docker compose config`).
- **Rollback Strategy:** Revert `WP-07` commit.
- **Dependencies & Complexity:** None | **Medium–High**

### WP-08 — Alembic Schema Fixes & Live-Service Migrations
- **Task ID & Priority:** `WP-08` | **P1**
- **Problem Statement:** Alembic `0002` has 3 broken index DDLs (`is_active`, `experiments.institution_id`, `analytics_events.institution_id`); `live-service` has zero migrations and reads 8 `server-service` tables via raw SQL; `session.py` sends `statement_timeout` as a startup parameter incompatible with strict PgBouncer transaction pooling.
- **Root Cause:** `0002` was written against outdated column names, `live-service` relied on `create_all`, and `statement_timeout` was placed in `server_settings`.
- **Affected Services & Files:**
  - `apps/server-service/alembic/env.py`, `alembic/versions/0004_*.py` (new), `app/database/session.py`
  - `apps/live-service/alembic.ini`, `alembic/` (new), `app/main.py`, `app/database/session.py`, `app/services/module_access.py`, `app/api/v1/endpoints/ws.py`
- **Proposed Implementation:**
  1. Add `alembic/versions/0004_fix_indexes_and_constraints.py` in `server-service` creating the corrected indexes (`institution_automations(institution_id, is_enabled)`, `analytics_events(tenant_id, event_type, created_at)`) using `autocommit_block()` + `CONCURRENTLY`.
  2. Initialize Alembic in `live-service` with an idempotent initial migration covering its 10 tables.
  3. Move `statement_timeout` out of `connect_args["server_settings"]` (use DB role setting or `SET LOCAL`).
  4. Replace `live-service`'s 8 raw SQL cross-service queries with internal `server-service` API calls + short-TTL Redis caching.
- **Cross-Service Impact:** `live-service` <-> `server-service` internal API.
- **Database Migration Requirements:** New `0004` migration in `server-service` and initial `0001` migration in `live-service` (backward-compatible, additive).
- **API Compatibility Requirements:** None.
- **Acceptance Criteria:** Both services' `alembic upgrade head` and `downgrade` succeed cleanly; `live-service` works through PgBouncer transaction pooling.
- **Test Plan:** Run Alembic upgrade/downgrade on a clean test DB and run `server-service` + `live-service` pytest suites.
- **Rollback Strategy:** `alembic downgrade -1` and revert commit.
- **Dependencies & Complexity:** `WP-07` | **High**

### WP-09 — Readiness Probes, Production Config Guards, Worker Shutdown & Subprocess Cleanup
- **Task ID & Priority:** `WP-09` | **P1**
- **Problem Statement:** `/ready` returns `200` on Redis/AI failures; `api-gateway`, `ai-service`, and `live-service` lack production `model_validator`s and leak `str(exc)` in 500s; `worker.py` drops `_delayed_retry` tasks on `SIGTERM`; `ffmpeg` subprocess lacks timeout/cleanup; `assessments/router.py` & `api-gateway/main.py` leak Redis clients.
- **Root Cause:** Missing lifecycle/error-handling guards and untracked background tasks.
- **Affected Services & Files:**
  - `apps/{api-gateway,ai-service,live-service,server-service}/app/main.py`, `app/core/config.py`
  - `apps/server-service/app/worker.py`, `app/services/storage_service.py`
  - `apps/ai-service/app/modules/assessments/router.py`, `app/providers/{azure_foundry,whisper}.py`
- **Proposed Implementation:**
  1. Return `503` from `/ready` when critical dependencies fail; redact `str(exc)` in prod 500s; gate `ai-service` `/docs` on `DEBUG`; add prod `model_validator`s to all 3 services.
  2. Track `_delayed_retry` tasks in `worker.py` and drain/re-enqueue on `SIGTERM`; wrap `ffmpeg` in `asyncio.wait_for` + `proc.kill()` cleanup.
  3. Wrap ad-hoc Redis clients in `try...finally: await client.aclose()`; set explicit timeouts on `AzureAIFoundryProvider` & `WhisperTranscriptionProvider`.
- **Cross-Service Impact:** Kubernetes/Compose healthchecks will accurately unroute degraded pods.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** `/ready` returns `503` instead of `200` when unhealthy.
- **Acceptance Criteria:** `/ready` returns `503` when Redis is down; `worker.py` drains retries on `SIGTERM`.
- **Test Plan:** Unit tests for `/ready` 503, prod 500 redaction, and worker `SIGTERM` drain.
- **Rollback Strategy:** Revert `WP-09` commit.
- **Dependencies & Complexity:** None | **Medium**

### WP-10 — Observability: Cardinality, Log Correlation & OTLP/Worker Tracing
- **Task ID & Priority:** `WP-10` | **P2**
- **Problem Statement:** Prometheus falls back to raw `request.url.path` (unbounded cardinality); `api-gateway` collapses all routes to `/{path:path}`; `REDIS_URL` is logged verbatim; logs lack `ContextVar` `request_id` and `trace_id`/`span_id`; `worker.py` & `TaskEnvelope` have no OTel propagation; OTel is locked to Azure Monitor with no sampling.
- **Root Cause:** Copy-pasted `metrics.py`/`logging_config.py`/`telemetry.py` across 4 services without `ContextVar` or OTLP.
- **Affected Services & Files:**
  - `apps/{server-service,api-gateway,ai-service,live-service}/app/core/{metrics,logging_config,telemetry}.py`
  - `apps/server-service/app/{worker.py,core/task_queue.py,services/assessment_service.py}`
  - `apps/api-gateway/app/router/proxy.py`, `apps/ai-service/app/middleware/auth.py`, `apps/nginx/nginx.conf`
- **Proposed Implementation:**
  1. Replace raw `request.url.path` fallback with `"__unmatched__"`, add `target_service` label in `api-gateway`, exclude `/api/v1/*/health|ready|metrics`, and wire `learniox_ai_assessments_generated_total` & `learniox_live_active_websockets_count`.
  2. Mask `REDIS_URL` in logs; add `ContextVar` `request_id` + `trace_id`/`span_id` in `LearnioxJsonFormatter`; forward `X-Request-ID` in `assessment_service.py` and `ai-service/middleware/auth.py`.
  3. Propagate `traceparent` + `request_id` in `TaskEnvelope`, initialize `setup_telemetry("task-worker")` in `worker.py`, and add optional `OTLPSpanExporter` + sampling ratio in `telemetry.py`.
- **Cross-Service Impact:** End-to-end trace & log correlation across all services and `task-worker`.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** None.
- **Acceptance Criteria:** `/metrics` has bounded labels; JSON logs include `request_id` & `trace_id`; worker tasks link to parent trace.
- **Test Plan:** Verify `/metrics` output on 404s, log formatting tests, and `TaskEnvelope` serialization tests.
- **Rollback Strategy:** Revert `WP-10` commit.
- **Dependencies & Complexity:** None | **Medium**

### WP-11 — Query Performance, Transaction Boundaries & Cache Invalidation
- **Task ID & Priority:** `WP-11` | **P2**
- **Problem Statement:** 20+ N+1 queries, 20+ unbounded `.all()` queries, `cast(attachments, Text).ilike(...)`, 35 redundant indexes, 26+ unindexed FKs, external HTTP/S3 calls inside open DB transactions, sync `bcrypt` blocking the event loop, mid-request `commit()`s, and stale Redis RBAC/course/institution caches.
- **Root Cause:** Repository bypasses, missing batching/limits, and `review_service.py:91` deleting a non-existent key.
- **Affected Services & Files:**
  - `apps/server-service/app/repositories/*`, `app/services/{payment,storage,auth,review,course,institution,member,role,curriculum,analytics,automation,subscription,community}_service.py`, `app/core/security.py`, `alembic/versions/0005_*.py` (new)
  - `apps/live-service/app/{services/classroom_service.py,repositories/classroom_repository.py}`
- **Proposed Implementation:**
  1. Fix `review_service.py:91` cache key (`search:course_list:*`) and invalidate `inst:{id}:member:{uid}:perms` + `inst:{id}:profile` on mutations.
  2. Move external Stripe/Razorpay/OAuth/S3 calls outside DB transactions; offload `bcrypt` to `asyncio.to_thread`; standardize on `flush()` + `get_db()` commit.
  3. Batch N+1s (`get_cohort_retention`, `get_course_structure`, `get_continue_learning`, `list_channels`, `list_classrooms`) and add `.limit()` to unbounded `.all()` queries.
  4. Add Alembic migration (`0005`) to drop redundant indexes, add missing FK/composite indexes (`CONCURRENTLY`), and add GIN index on `community_messages.attachments`.
- **Cross-Service Impact:** Lower DB CPU/lock contention across `server-service` and `live-service`.
- **Database Migration Requirements:** Additive/concurrent index migration `0005` in `server-service`.
- **API Compatibility Requirements:** None.
- **Acceptance Criteria:** Permission revocation takes effect immediately; zero blocking `bcrypt` on event loop; migration `0005` succeeds cleanly.
- **Test Plan:** Run `server-service` & `live-service` `pytest -q`, cache invalidation tests, and query-count assertions.
- **Rollback Strategy:** Revert code commit and `alembic downgrade -1`.
- **Dependencies & Complexity:** `WP-08` | **High**

### WP-12 — WS/SSE Polish, Frontend Reliability, Dead Code Pruning & CI/CD
- **Task ID & Priority:** `WP-12` | **P3**
- **Problem Statement:** `client-service` has 0 tests, 0 `error.tsx` boundaries, misleading `toast.success` in `catch` blocks, client-side coupon/quiz/control-room mocks, and no WS reconnect in `useCommunity.ts`; `ai-service` SSE lacks disconnect/abort; `certificate_service.py` emits dead `/download` URL; `live-service` WS managers duplicate code; no GitHub Actions CI exists.
- **Root Cause:** Rapid feature prototyping without CI gates or frontend test harness.
- **Affected Services & Files:** `apps/client-service/src/*`, `apps/ai-service/app/modules/tutor/*`, `apps/live-service/app/ws/*`, `apps/server-service/app/api/v1/endpoints/certificates.py`, `.github/workflows/`
- **Proposed Implementation:**
  1. Fix misleading `toast.success` in `catch` blocks, add `error.tsx` boundaries, add jittered WS reconnect in `useCommunity.ts`, add `AbortController` + `is_disconnected()` for SSE, and wire `/coupons/validate` on course checkout.
  2. Implement `GET /api/v1/certificates/{number}/download` (or remove dead `pdf_url`), unify `CreateChannelModal` and `BaseRedisPubSubManager`, and prune unused dead files (`useAuthQueries.ts`, `base_task.py`, `schemas/assessment.py`, `faster-whisper`).
  3. Add GitHub Actions CI (running `pytest` across all 4 Python services + `client-service` `tsc --noEmit` & `npm run build` + Vitest/Playwright smoke tests).
- **Cross-Service Impact:** Improves end-to-end UX resilience and automated regression detection.
- **Database Migration Requirements:** None.
- **API Compatibility Requirements:** Backward-compatible.
- **Acceptance Criteria:** CI workflow passes on all 4 Python services + `client-service`; error boundaries and real error toasts verified.
- **Test Plan:** Run full CI pipeline locally (`pytest -q` per service + `next build` + frontend tests).
- **Rollback Strategy:** Revert `WP-12` commit.
- **Dependencies & Complexity:** `WP-06`, `WP-09` | **Medium**
