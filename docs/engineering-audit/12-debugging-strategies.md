# LearnioX Systematic Root Cause Analysis & Debugging Report

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal Software Engineer (Systematic Debugging & Distributed Systems)  
**Skill Applied:** `debugging-strategies` (`.agents/skills/debugging-strategies/SKILL.md`)  
**Scope:** Independent revalidation of all prior audit findings (`01`–`11` & `production-readiness-review.md`, `implementation-roadmap.md`) against the **current** source code after `WP-01`–`WP-12`.

> [!NOTE]
> No runtime logs, stack traces, or benchmark metrics were fabricated. All line numbers and behaviors below were directly verified in current source files.

---

## 1. Executive Summary & Revalidation Status

Many P0/P1/P2 defects from earlier audits were **Resolved** during `WP-01`–`WP-12` (e.g., `SetupAgent` `TypeError`, `ws.py` `NameError`, `test_payment_integration.py` live Razorpay call, `api-gateway` header spoofing, `server-service` RBAC catalog alignment, `session.py` PgBouncer `server_settings`, `worker.py` `SIGTERM` retry loss). However, **systematic cross-service revalidation uncovered 6 Confirmed active bugs/integration breaks** and **3 issues Requiring Runtime Verification**.

| Status | Count | Summary |
| :--- | :---: | :--- |
| **Confirmed (Active in Current Code)** | 6 | Nginx/Ingress `X-Institution-ID` strip breaking AI; Waiting-room WS `ADMISSION_UPDATE` deadlock; `review_service` cache key mismatch (`search:course_list:*` vs `search:courses:*`); `admin`/`learn` silent mock fallbacks; `test_search_engine.py` unawaited `AsyncMock` warnings; unwired course checkout/coupon UI. |
| **Resolved (Verified Fixed in Code)** | 12 | Verified remediated in `WP-01`–`WP-12` (listed in Section 3 for traceability). |
| **Requiring Runtime Verification** | 3 | Live PgBouncer transaction-pooling behavior under `0004`/`0005` DDL, multi-worker live-service Redis Pub/Sub under load, and `client-service` `tsc`/`next build` (blocked locally by missing `node_modules`). |

---

## 2. Confirmed Active Issues — Systematic Root Cause Analyses

### DBG-01 — Browser AI Requests Fail Behind Nginx / Kubernetes Ingress (`400 AI_INSTITUTION_REQUIRED`)
- **Original Audit Reference:** Newly surfaced during cross-service trace (`11-e2e-testing-patterns.md`).
- **Status:** **Confirmed** | **Severity:** **P0 (Production Blocker)** | **Confidence:** High
- **Affected Services:** `nginx`, `deploy/helm/learniox`, `client-service`, `api-gateway`, `ai-service`
- **Observed vs. Expected Behavior:**
  - *Expected:* Browser AI Tutor (`ai-tutor-drawer.tsx`), Setup Agent (`setup-agent-modal.tsx`), and AI Assessment calls pass `X-Institution-ID` through Nginx/Ingress → `api-gateway` → `ai-service`, returning `200 OK` / SSE stream.
  - *Observed:* Nginx and Kubernetes Ingress strip `X-Institution-ID` from all `/api/` requests, causing `ai-service` middleware to reject every browser AI request with HTTP `400` (`AI_INSTITUTION_REQUIRED`).
- **Execution Path:** `client-service` (`src/lib/api/client.ts:39`, `ai-tutor-drawer.tsx:192`) → `nginx` (`apps/nginx/conf.d/default.conf:78`: `proxy_set_header X-Institution-ID "";`) / Helm Ingress (`deploy/helm/learniox/values.yaml:21`: `more_clear_input_headers ... "X-Institution-ID"`) → `api-gateway` → `ai-service` (`app/middleware/auth.py:108-116`).
- **Root Cause:** `X-Institution-ID` was grouped with trusted internal identity headers (`X-User-ID`, `X-User-Role`, `X-User-Email`, `X-Internal-Key`) in Nginx/Ingress sanitization rules, even though `X-Institution-ID` is a client-selected tenant selector that `ai-service` independently authorizes via `server-service` `/internal/institutions/{id}/ai-access`.
- **Contributing Factors:** Local dev on `localhost:8080` bypassing Nginx masks the defect.
- **Safe Reproduction:** Send `POST /api/v1/ai/tutor/ask` through Nginx (`localhost:80`) with valid `Authorization: Bearer ...` and `X-Institution-ID: <uuid>`; observe `400 AI_INSTITUTION_REQUIRED`.
- **Smallest Effective Fix:** Remove `X-Institution-ID` from `apps/nginx/conf.d/default.conf:78` and `deploy/helm/learniox/values.yaml:21` while continuing to strip `X-User-ID`, `X-User-Role`, `X-User-Email`, and `X-Internal-Key`.
- **Regression Test:** Gateway/Nginx integration test verifying `X-Institution-ID` reaches `ai-service` while `X-User-ID` and `X-Internal-Key` are stripped.

---

### DBG-02 — Waiting-Room Students Never Receive `ADMISSION_UPDATE` After `WP-05` WS Rejection
- **Original Audit Reference:** `WP-05` Cross-Service Impact (`implementation-roadmap.md:126`).
- **Status:** **Confirmed** | **Severity:** **P1** | **Confidence:** High
- **Affected Services:** `live-service`, `client-service`
- **Observed vs. Expected Behavior:**
  - *Expected:* A student placed in `WAITING` status sees `WaitingRoomView` and automatically transitions to `'in-class'` when the instructor admits them.
  - *Observed:* `live-service` closes any WS connection with `admission_status != "ADMITTED"` using code `4403` (`apps/live-service/app/api/v1/endpoints/ws.py:109-111`), so `useClassroomSocket` (`apps/client-service/src/hooks/useClassroomSocket.ts:134`) is disconnected before it can receive `ADMISSION_UPDATE` (`live/[classId]/page.tsx:134-144`).
- **Execution Path:** `live/[classId]/page.tsx` → `POST /api/v1/live/classrooms/{id}/join-ticket` (`admission_status: "WAITING"`, `media_token: null`) → `useClassroomSocket` opens `/api/v1/live/ws/{session_id}?ticket=...` → `ws.py:109` closes with `4403` → `useClassroomSocket` retries 5 times and gives up → student remains stuck in `'waiting'`.
- **Root Cause:** Security hardening (`ws.py` rejecting `WAITING` tickets from room WS) was implemented without switching `client-service` waiting-room state detection from classroom WS events to periodic `join-ticket` polling (or a dedicated waiting-room SSE/status endpoint).
- **Safe Reproduction:** Join a classroom with `waiting_room_enabled: true` as a student, then have the instructor call `POST /sessions/{id}/admit`; observe student WS close `4403` and UI remaining on `WaitingRoomView`.
- **Smallest Effective Fix:** In `apps/client-service/src/app/live/[classId]/page.tsx`, do not connect `useClassroomSocket` while `joinState === 'waiting'`; instead poll `POST /classrooms/{id}/join-ticket` every 3–5s until `admission_status === 'ADMITTED'` (which returns the fresh `ADMITTED` ticket and `media_token`), then connect WS + LiveKit/WebRTC.
- **Regression Test:** Playwright multi-context test: Student enters `'waiting'`, Host admits, Student transitions to `'in-class'` with valid `media_token` and WS `CONNECTED`.

---

### DBG-03 — `ReviewService` Cache Invalidation Pattern Misses `SearchService` Keys
- **Original Audit Reference:** `WP-11` (`review_service.py:91`, `implementation-roadmap.md:239`).
- **Status:** **Confirmed (Partially Remediated)** | **Severity:** **P2** | **Confidence:** High
- **Affected Services:** `server-service`
- **Observed vs. Expected Behavior:**
  - *Expected:* Creating/updating a course review invalidates cached course search/listing entries so updated `avg_rating` and `review_count` appear immediately.
  - *Observed:* `review_service.py:91` calls `await cache_delete_pattern(self.redis, "search:course_list:*")`, whereas `search_service.py:39,75` generates keys via `search_key("courses", ...)` and `search_key("global", ...)` which produce `search:courses:<sha1>` and `search:global:<sha1>` (`app/cache/redis_client.py:90`).
- **Root Cause:** Key prefix mismatch (`course_list` vs `courses` / `global`).
- **Smallest Effective Fix:** Change `apps/server-service/app/services/review_service.py:91` to invalidate `"search:courses:*"` and `"search:global:*"` (or `"search:*"`).
- **Regression Test:** Assert `ReviewService.create_or_update_review` deletes keys matching `search_key("courses", ...)` in Redis.

---

### DBG-04 — Silent Mock Fallbacks in `/admin` and `/courses/[id]/learn` Mask Backend Errors
- **Original Audit Reference:** `production-readiness-review.md` / `11-e2e-testing-patterns.md`.
- **Status:** **Confirmed** | **Severity:** **P1** | **Confidence:** High
- **Affected Services:** `client-service`
- **File Paths & Lines:**
  - `apps/client-service/src/app/admin/page.tsx:74,164,181` (`MOCK_INSTITUTIONS` returned on API error)
  - `apps/client-service/src/app/courses/[id]/learn/page.tsx:64,213` (`COURSE_PLAYLIST_DATA` returned when `structureData` is empty/failed)
- **Root Cause:** Prototype fallback constants were left in `catch` / empty-state branches instead of surfacing error banners/empty states.
- **Smallest Effective Fix:** Remove `MOCK_INSTITUTIONS` and `COURSE_PLAYLIST_DATA` fallbacks and render explicit empty/retry UI states.
- **Regression Test:** Playwright test intercepting `/institutions` with `500` and asserting error state renders without `"Ovanthra Institute of Technology"` mock data.

---

### DBG-05 — Course Checkout & Coupon Validation Unwired in Frontend UI
- **Original Audit Reference:** `implementation-roadmap.md:262` (`WP-12`).
- **Status:** **Confirmed** | **Severity:** **P1** | **Confidence:** High
- **Affected Services:** `client-service`, `server-service`
- **Root Cause:** `apps/client-service/src/` has zero callers of `/api/v1/coupons/validate`, `/api/v1/payments/purchase`, or `/api/v1/payments/create` (only `subscription-billing-view.tsx` calls `useCheckoutSubscription`).
- **Smallest Effective Fix:** Wire course enrollment/checkout modal on `/courses/[id]` to `/coupons/validate` and `/payments/purchase` / Razorpay/Stripe checkout.

---

### DBG-06 — Unawaited `AsyncMock` `RuntimeWarning`s in `test_search_engine.py`
- **Original Audit Reference:** Observed during `pytest` run (`task-1259`).
- **Status:** **Confirmed** | **Severity:** **P3** | **Confidence:** High
- **Affected Services:** `server-service` (tests)
- **File Paths & Lines:** `apps/server-service/app/services/search_service.py:39,75,151` when called by `tests/test_search_engine.py`.
- **Root Cause:** `self.db` is an `AsyncMock` in `test_search_engine.py`, and `_learning_module_cache_revision()` awaits `self.db.scalar(...)`; unconfigured child `AsyncMock` attributes in `test_search_engine.py` emit `RuntimeWarning: coroutine 'AsyncMockMixin._execute_mock_call' was never awaited`.
- **Smallest Effective Fix:** Configure `mock_db.scalar = AsyncMock(return_value=None)` (or patch `_learning_module_cache_revision`) in `test_search_engine.py`.

---

## 3. Previously Reported Issues Verified as Resolved (`WP-01`–`WP-12`)

| Issue | Prior Symptom / Defect | Verification in Current Code |
| :--- | :--- | :--- |
| **Auth Refresh & OAuth State (`WP-01`)** | Unrotated refresh tokens, missing OAuth state validation | **Resolved:** `auth_service.py` rotates tokens with reuse revocation; `oauth/manager.py` validates Redis state nonce (`test_auth_lifecycle.py` passes). |
| **Gateway Header Spoofing (`WP-02`)** | Client-supplied `X-User-ID` / `X-Internal-Key` trusted | **Resolved:** `auth_claims.py` and `proxy.py` strip/overwrite identity headers and inject `X-Internal-Key` (`test_proxy_auth.py` passes). |
| **RBAC Catalog & IDOR (`WP-03`)** | Role catalog drift, unowned assessment/file access | **Resolved:** `rbac_catalog.py` aligned; `deps.py` & `storage_service.py` enforce ownership/permissions (`test_rbac_permissions.py` passes). |
| **Payment History, Webhook & Razorpay Test (`WP-04`)** | Global payment history, swallowed webhook errors, live `api.razorpay.com` test call | **Resolved:** `payments.py` scopes by `institution_id` + `payment.view`, propagates webhook 500s; `payment_service.py` deduplicates `process_webhook` + checks `REFUNDED`; `test_payment_integration.py` mocks `provider`. |
| **Live Whiteboard Auth, `WAITING` WS & `NameError` (`WP-05`)** | Missing `_authorize_session`, `datetime` `NameError` in `ws.py`, `WAITING` media token | **Resolved:** `classroom.py` authorizes whiteboard PUT; `ws.py` imports `datetime, timezone` and rejects `WAITING` with `4403`; `classroom_service.py` withholds `media_token`. |
| **`SetupAgent` `TypeError` & Double `.data` (`WP-06`)** | `generate_text(system_prompt=...)` `TypeError`, `res.data.data` | **Resolved:** All 4 LLM providers accept `system_prompt`; `useSubscription.ts` & `setup-agent-modal.tsx` unwrap once; `/admin` gated. |
| **Hardcoded Seed Password & Helm Secrets (`WP-07`)** | `"LearnioX@2026"` in `seed_service.py`, plaintext `secrets.yaml`, unauth Redis | **Resolved:** `SEED_ADMIN_PASSWORD` required; `secrets.yaml` parameterized; Compose uses `--requirepass` and `pgbouncer:6432`. |
| **PgBouncer `server_settings` & Cross-Service SQL (`WP-08`)** | `statement_timeout` startup param, `live-service` raw SQL on 8 tables | **Resolved:** Moved to `SET LOCAL` in `get_db()`; replaced raw SQL with `internal_client.py` + `internal.py`; added `live-service` Alembic `0001` & `server-service` `0004`. |
| **Readiness 503 & Worker `SIGTERM` Drain (`WP-09`)** | `/ready` returning 200 on Redis failure, dropped `_delayed_retry` tasks | **Resolved:** `/ready` returns 503 in prod; `worker.py` cancels/re-enqueues `pending_retries` on shutdown; `ffmpeg` has 120s timeout + `kill()`. |
| **Prometheus Cardinality & `TaskEnvelope` Trace (`WP-10`)** | Unbounded `request.url.path` labels, missing `request_id`/`traceparent` | **Resolved:** `"__unmatched__"` fallback, `target_service` label, `ContextVar` `request_id` + `trace_id`, `TaskEnvelope` `traceparent`. |
| **Sync `bcrypt` & N+1 Loops (`WP-11`)** | Blocking `bcrypt` on event loop, N+1s in retention/continue-learning/channels | **Resolved:** `asyncio.to_thread` wrappers in `security.py`; batched queries; Alembic `0005` `CONCURRENTLY` indexes. |
| **Certificate `/download`, SSE Disconnect & Dead Files (`WP-12`)** | Dead `pdf_url`, missing `is_disconnected()`, misleading `toast.success` | **Resolved:** `/certificates/{number}/download` implemented, `is_disconnected()` added, `useCommunity.ts` error toasts & jittered reconnect fixed, dead files pruned. |

---

## 4. Issues Requiring Runtime Verification

1. **`DBG-RV-01` — PostgreSQL `0004` & `0005` `CONCURRENTLY` Execution Under PgBouncer:** Offline `--sql` generation succeeded, but `alembic upgrade head` against a live PostgreSQL 16 instance (verifying direct Postgres connection vs PgBouncer transaction mode) has not been executed in this environment.
2. **`DBG-RV-02` — Multi-Worker `live-service` Redis Pub/Sub Scaling:** `connection_manager.py` and `community_connection_manager.py` were verified via mocked unit tests; multi-worker Uvicorn (`--workers 4`) fanout and reconnect under real Redis `--requirepass` requires Docker Compose runtime verification.
3. **`DBG-RV-03` — `client-service` TypeScript & Next.js Production Build:** `apps/client-service/node_modules` is not installed locally, so `tsc --noEmit` and `npm run build` after `WP-06` and `WP-12` edits must be verified in GitHub Actions CI ([ci.yml](file:///c:/Users/ashut/Devlopments/Ovanthra/LearnioX/.github/workflows/ci.yml)).
