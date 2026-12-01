# LearnioX — Internal Application Architecture Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only Internal Code Architecture Audit  
**Methodology:** `architecture-patterns` (`.agents/skills/architecture-patterns/SKILL.md`) — Layered/Clean Architecture, Hexagonal Ports & Adapters, SOLID, and DDD where appropriate  
**Primary Source of Truth:** Actual source code across `apps/server-service`, `apps/api-gateway`, `apps/ai-service`, `apps/live-service`, `apps/client-service`, and `apps/marketing-service`.  
**Constraint:** Preserve existing API contracts, business behavior, and database compatibility in all recommendations.

---

## 1. Service-Wise Architecture Assessment (Actual vs. Nominal Patterns)

| Service | Actual Tech Stack & Entrypoints | Nominal Structure | Actual Implemented Architecture | Assessment |
| :--- | :--- | :--- | :--- | :--- |
| **`server-service`** (`apps/server-service`) | Python 3.11, FastAPI, Gunicorn/Uvicorn (`main.py`, `app/main.py`, `app/worker.py`), SQLAlchemy 2.0 Async, Alembic (`0001`–`0003`), Redis | 5-layer (`api` -> `services` -> `repositories` -> `models` / `schemas`) | **Hybrid Transaction Script + Partial Repository**: 15 repositories exist, but 7 services have no repo, 7 repo-backed services bypass their repos with raw `select()`, and several endpoints access `service.repo.*` or `db` directly. | **Moderate-High Drift** — Cleanest in `curriculum`, `enrollment`, `user`; most entangled in `payments`, `community`, `automation`, `module_installations`. |
| **`api-gateway`** (`apps/api-gateway`) | Python 3.11, FastAPI, `httpx.AsyncClient`, SlowAPI (`app/main.py`) | Middleware + Registry + Router | **Procedural Reverse Proxy**: `proxy.py` combines circuit breaking, timeouts, HTTP client lifecycle, header sanitization, and streaming; module-level globals (`_circuit_breakers`, `client`). | **Acceptable for a BFF**, but `proxy.py` violates SRP and global singletons hurt unit testability. |
| **`ai-service`** (`apps/ai-service`) | Python 3.11, FastAPI, `google-genai`, `openai`, `ffmpeg`, Redis (`app/main.py`) | Modular Vertical Slices (`modules/*`) + `providers/*` | **Vertical Slices with Eager Singletons**: Zero FastAPI `Depends(...)`; modules eagerly instantiate providers at import time and duplicate LLM fallback logic. | **Moderate Drift** — Good vertical isolation, but weak DI, broken `SetupAgentOrchestrator` prompt signature, and dead/unwired modules. |
| **`live-service`** (`apps/live-service`) | Python 3.11, FastAPI, WebSockets, SQLAlchemy Async, Redis Pub/Sub (`app/main.py`) | Layered (`api` -> `services` -> `repositories` -> `models`) + `ws/` | **Leaky Layered + Raw SQL Endpoints**: `ws.py` executes raw SQL and `db.commit()` directly; `classroom.py` bypasses service to call `service.repo.*`; `ws/` managers duplicate Pub/Sub logic. | **High Drift** — Security/authz gaps, latent `NameError`, and pre-commit WS event publishing. |
| **`client-service`** (`apps/client-service`) | Next.js 14.2 (App Router), React 18, TypeScript, Redux Toolkit, TanStack Query v5, Axios (`src/app/layout.tsx`) | `app/` + `components/` + `hooks/` + `store/` + `lib/api/` | **Page-Coupled Hybrid**: Redux + TanStack Query + `localStorage` share overlapping state; 64 direct `apiClient`/`fetch` calls in UI files; pricing/RBAC/mock fallbacks live in JSX. | **High Drift** — UI components contain business rules, mock fallbacks, and duplicate modals. |
| **`marketing-service`** (`apps/marketing-service`) | None (`README.md` + `.dockerignore` only) | Reserved scaffold | **Empty Scaffold**. | **N/A**. |

---

## 2. Detailed Findings

### A. `server-service` (`apps/server-service/app/`)

#### A.1 Duplicate / Shadowed `process_webhook` Method & Endpoint SQL Hack
- **Affected Module:** `PaymentService`, `payments` endpoint
- **Location:** `apps/server-service/app/services/payment_service.py:763-966,1086`, `apps/server-service/app/api/v1/endpoints/payments.py:80-127`
- **Current Implementation:** `PaymentService.process_webhook` is defined twice on the same class (`:763` and `:1086`), making lines `763–966` unreachable dead code overwritten at class creation time. Meanwhile, `payments.py:80-127` parses webhooks, calls `service.repo.confirm_payment()`, and executes `service.repo.db.execute(__import__("sqlalchemy", ...))` in the endpoint.
- **Architectural Problem:** Dead shadowed code + severe layer violation (raw ORM update inside HTTP controller).
- **Business & Technical Impact:** Maintenance hazard (edits to lines 763–966 have zero effect) and inconsistent webhook state transitions.
- **Recommended Improvement:** Remove the shadowed `process_webhook` definition (`:763-966`) after verifying any unique logic is preserved in `:1086`, and move `/payments/webhook` persistence into `PaymentService` / `PaymentRepository`.
- **Migration Complexity:** Medium | **Priority:** P0

#### A.2 Endpoints Bypassing Service Layer (`service.repo.*` & Direct SQL)
- **Affected Modules:** `internal.py`, `payments.py`, `purchases.py`, `enrollments.py`, `experiments.py`, `members.py`, `submissions.py`
- **Location:**
  - `apps/server-service/app/api/v1/endpoints/internal.py:7-92` (6 direct `db.scalar(select(...))` queries)
  - `apps/server-service/app/api/v1/endpoints/payments.py:141,200-211`
  - `apps/server-service/app/api/v1/endpoints/purchases.py:105-123`
  - `apps/server-service/app/api/v1/endpoints/enrollments.py:142-158`
  - `apps/server-service/app/api/v1/endpoints/experiments.py:31-45`
  - `apps/server-service/app/api/v1/endpoints/members.py:270`
  - `apps/server-service/app/api/v1/endpoints/submissions.py:64-73` (calls private `service._resolve_file_url`)
- **Current Implementation:** Endpoints reach directly into `service.repo.*` or execute SQLAlchemy queries and enforce ownership checks in the HTTP handler.
- **Architectural Problem:** Breaks encapsulation of the service layer and scatters authorization/mapping rules across HTTP controllers.
- **Business & Technical Impact:** Cannot unit-test ownership/access rules without FastAPI; `GET /payments/history` (`payments.py:141`) leaks cross-tenant data by calling `service.repo.list_all_payments` without `institution_id` scoping.
- **Recommended Improvement:** Add explicit service methods (e.g., `InternalAccessService`, `PaymentService.get_payment_for_user`, `SubmissionService.get_submission_detail`) and restrict routers to HTTP parsing and response mapping.
- **Migration Complexity:** Low–Medium | **Priority:** P0 (`payments.py`) / P2 (others)

#### A.3 Services Bypassing Repositories & Inconsistent Transaction Boundaries
- **Affected Modules:** `automation_service.py` (`:185-487`, 3 `commit()`s), `certificate_service.py` (`:28-138`), `discussion_service.py` (`:27-160`), `module_installation_service.py` (`:236-280`), `notification_service.py` (`:27-129`), `review_service.py` (`:28-149`), `community_service.py` (`:94-110`, 15 `commit()`s), `subscription_service.py` (`:175-392`, 6 `commit()`s), `analytics_repository.py` (`:78,393,431` calling `commit()` inside a repo).
- **Current Implementation:** `get_db()` (`app/database/session.py:44-53`) acts as the request-level Unit of Work (`commit` on exit / `rollback` on error), yet multiple services and `AnalyticsRepository` call `commit()` mid-request and run raw `select()` queries.
- **Architectural Problem:** Violates Unit of Work and Repository boundaries; mid-request `commit()` prevents atomic rollback when composing operations.
- **Business & Technical Impact:** Partial writes on failure; services cannot be tested with in-memory repositories.
- **Recommended Improvement:** Standardize on `flush()` inside repositories/services and let `get_db()` (or explicit `AsyncSessionLocal()` in background workers like `assessment_service.py` / `seed_service.py`) own `commit()`. Extract SQL queries from `automation_service`, `community_service`, and `subscription_service` into repositories where complexity/reuse warrants it.
- **Migration Complexity:** Medium | **Priority:** P1

#### A.4 FastAPI Framework Coupling in Services & Missing Email Abstraction
- **Affected Modules:** `module_installation_service.py`, `auth_service.py`, `storage_service.py`, `email_service.py`, `payment_service.py`
- **Location:**
  - `apps/server-service/app/services/module_installation_service.py:13,232-274` (`HTTPException`)
  - `apps/server-service/app/services/auth_service.py:5,39-343` (`BackgroundTasks`, concrete `EmailService`)
  - `apps/server-service/app/services/storage_service.py:12-13,190-330` (`UploadFile`, `FileResponse`, `RedirectResponse`, `StreamingResponse`)
  - `apps/server-service/app/services/payment_service.py:661-705,1100-1135` (provider string branching)
- **Current Implementation:** Services import FastAPI HTTP primitives directly; `EmailService` has no ABC/Protocol; `PaymentService` switches on `"RAZORPAY"` / `"STRIPE"` strings despite `PaymentProvider(ABC)`.
- **Architectural Problem:** Violates DIP and Hexagonal Ports & Adapters; domain services are coupled to FastAPI HTTP transport.
- **Business & Technical Impact:** Hard to reuse services from `task-worker` or CLI; provider-specific logic leaks into `PaymentService`.
- **Recommended Improvement:** Replace `HTTPException` in `module_installation_service.py` with `AppException` subclasses; return storage stream/path DTOs from `StorageService` and construct `FileResponse`/`StreamingResponse` in `storage.py`; add a lightweight `EmailProvider` Protocol; encapsulate provider-specific payload parsing inside `PaymentProvider`.
- **Migration Complexity:** Low–Medium | **Priority:** P2

#### A.5 Duplicated `_resolve_file_url` & Dead Routes/Links
- **Location:** `_resolve_file_url` in `assessment_service.py:78`, `course_service.py:98`, `curriculum_service.py:93`, `institution_service.py:37`; missing `/download` route in `apps/server-service/app/api/v1/endpoints/certificates.py` vs `apps/server-service/app/services/certificate_service.py:72`; `501` stub at `apps/server-service/app/api/v1/endpoints/members.py:121-136`.
- **Recommended Improvement:** Centralize `resolve_file_url` in one shared utility; implement `/certificates/{certificate_number}/download` or remove the dead `pdf_url`.
- **Migration Complexity:** Low | **Priority:** P2

---

### B. `api-gateway` (`apps/api-gateway/app/`)

#### B.1 SRP Violation & Global State in `proxy.py` + Manifest Drift
- **Affected Modules:** `proxy.py`, `catalog.py`, `routes.py`
- **Location:** `apps/api-gateway/app/router/proxy.py:15-238`, `apps/api-gateway/app/plugins/catalog.py:284-339`, `apps/api-gateway/app/registry/routes.py:22-60`
- **Current Implementation:** `proxy.py` bundles `CircuitBreaker`, timeout policy, module-level `httpx.AsyncClient`, header sanitization/injection, and streaming proxy into one file. `catalog.py` hardcodes service plugin metadata that has drifted from `apps/ai-service/manifest.json` and `apps/live-service/manifest.json`.
- **Architectural Problem:** Low cohesion in `proxy.py`, import-time globals hinder test isolation, and duplicated static catalogs cause metadata drift.
- **Business & Technical Impact:** Harder to test/swap circuit-breaker storage (e.g., moving to Redis) and `/api/v1/tools` reports stale capabilities.
- **Recommended Improvement:** Split `CircuitBreaker` into `app/core/circuit_breaker.py` and manage `httpx.AsyncClient` on `app.state` in `lifespan`; load service plugin entries from `manifest.json` (or make `catalog.py` the single source of truth).
- **Migration Complexity:** Low | **Priority:** P2

---

### C. `ai-service` (`apps/ai-service/app/`)

#### C.1 Runtime `TypeError` Bug in `SetupAgentOrchestrator` + Duplicated LLM Fallback Boilerplate
- **Affected Modules:** `setup_agent/orchestrator.py`, `providers/base.py`, `assessments/{generator,grader}.py`, `curriculum/service.py`, `tutor/service.py`, `video_intelligence/service.py`
- **Location:** `apps/ai-service/app/modules/setup_agent/orchestrator.py:65-70,90-92`, `apps/ai-service/app/providers/base.py:24-29`
- **Current Implementation:** `orchestrator.py:65-70` passes `system_prompt=...` to `ai_provider.generate_text(...)`, which no provider accepts (`BaseLLMProvider`, `AzureAIFoundryProvider`, `GeminiLLMProvider`, `MockLLMProvider`)—causing a `TypeError` silently swallowed at `:90-92`, forcing `_build_deterministic_plan()` fallback 100% of the time. Separately, every module duplicates `if provider.is_configured and provider.provider_name != "mock": ... except Exception: ...` because `MockLLMProvider` only returns a generic stub.
- **Architectural Problem:** Broken interface contract + duplicated error/fallback boilerplate across 6 modules.
- **Business & Technical Impact:** Setup Agent never actually uses the configured LLM; every new AI feature reimplements error/mock fallback logic.
- **Recommended Improvement:** Add optional `system_prompt: Optional[str] = None` to `BaseLLMProvider.generate_text` (and all provider implementations), and extract a shared helper for LLM JSON/text execution with fallback.
- **Migration Complexity:** Low | **Priority:** P0 (bug fix) / P2 (deduplication)

#### C.2 Zero `Depends(...)` DI, Import-Time Provider Binding, & SSE Framing in Service
- **Affected Modules:** `assessments/router.py`, `curriculum/service.py`, `tutor/service.py`, `video_intelligence/service.py`, `transcription/service.py`
- **Location:** `apps/ai-service/app/modules/assessments/router.py:77-88` (inline `redis.asyncio.Redis`), `curriculum/service.py:91`, `tutor/service.py:63-130`, `video_intelligence/service.py:95`, `transcription/service.py:197`
- **Current Implementation:** Zero `Depends()` usage across `ai-service`; 5 modules bind `get_llm_provider()` / `get_transcription_provider()` at import time; `tutor/service.py:63-128` formats SSE `data: ...\n\n` inside the service; `assessments/router.py:77-88` opens a fresh Redis connection per poll.
- **Architectural Problem:** Eager singleton binding prevents runtime/test substitution; transport framing leaks into service layer.
- **Business & Technical Impact:** Config overrides in tests don't affect already-imported singletons; tight coupling to SSE wire format.
- **Recommended Improvement:** Use FastAPI `Depends` or lazy provider lookup, reuse `app/core/redis_client.py` in `assessments/router.py`, and yield plain text/event dicts from `TutorService.stream_doubt` with SSE formatting in `tutor/router.py`.
- **Migration Complexity:** Low | **Priority:** P2

#### C.3 Dead / Unwired Code (`ai-service`)
- **Location:** `apps/ai-service/app/services/tavily_search.py`, `app/core/base_task.py`, `app/schemas/assessment.py`, `faster-whisper` in `requirements.txt:7`, `legacy_router.py` route mutation in `app/modules/transcription/__init__.py:16-18`.
- **Recommended Improvement:** Remove unused `base_task.py`, `schemas/assessment.py`, and `faster-whisper` (unless local STT is planned), and either wire `tavily_search.py` into `tutor`/`curriculum` or remove it.
- **Migration Complexity:** Low | **Priority:** P3

---

### D. `live-service` (`apps/live-service/app/`)

#### D.1 Raw SQL & Latent `NameError` in `ws.py` + Service Bypass in `classroom.py`
- **Affected Modules:** `ws.py`, `classroom.py`
- **Location:** `apps/live-service/app/api/v1/endpoints/ws.py:47-65,119-133,192-199,224,243-249,306-335`, `apps/live-service/app/api/v1/endpoints/classroom.py:249-584`
- **Current Implementation:** `ws.py` runs raw SQL against 8 `server-service` tables, calls `ClassroomService._ensure_classroom_modules` (private method), calls `ClassroomRepository` + `db.commit()` directly, and calls `datetime.now(timezone.utc)` at `:224` without importing `datetime` or `timezone`. `classroom.py` accesses `service.repo.*` in 11 places and omits `_authorize_session` on `PUT /sessions/{session_id}/whiteboard/{page_number}` (`:576-606`).
- **Architectural Problem:** Severe layer violation (raw SQL and manual commits in WebSocket endpoint), missing authorization check, and unimported symbol.
- **Business & Technical Impact:** Runtime `NameError` on whiteboard strokes, unauthorized whiteboard overwrites, and untestable endpoint-level SQL.
- **Recommended Improvement:** Import `datetime, timezone` in `ws.py`, add `_authorize_session` to `save_whiteboard_page`, move SQL/authorization out of `ws.py` into repository/service methods, and expose clean service methods instead of `service.repo.*`.
- **Migration Complexity:** Medium | **Priority:** P0 (`ws.py` `NameError` + whiteboard authz) / P1 (layering)

#### D.2 Pre-Commit WebSocket Event Publishing & Duplicated Connection Managers
- **Affected Modules:** `classroom_service.py`, `connection_manager.py`, `community_connection_manager.py`
- **Location:** `apps/live-service/app/services/classroom_service.py:242-592` vs `apps/live-service/app/database/session.py:41-50`; `apps/live-service/app/ws/connection_manager.py` vs `apps/live-service/app/ws/community_connection_manager.py`
- **Current Implementation:** `ClassroomService` publishes Redis/WS events before `get_db()` commits at request exit. `ClassroomConnectionManager` and `CommunityConnectionManager` duplicate Redis lifecycle, Pub/Sub backoff, and local broadcast fallback (with `CommunityConnectionManager` missing heartbeat pruning).
- **Architectural Problem:** Out-of-order side effects before DB commit; duplicated infrastructure code.
- **Business & Technical Impact:** Clients can receive WS events for transactions that roll back; bugfixes must be applied twice across WS managers.
- **Recommended Improvement:** Extract a shared `BaseRedisPubSubManager` for both WS managers (including heartbeat pruning), and flush/commit before publishing WS events.
- **Migration Complexity:** Medium | **Priority:** P2

---

### E. `client-service` (`apps/client-service/src/`)

#### E.1 Missing Superadmin Auth Guard & Inline RBAC/Pricing/Grading Fallbacks in JSX
- **Affected Modules:** `admin/page.tsx`, `youtube-studio-view.tsx`, `courses/[id]/page.tsx`, `courses/[id]/learn/page.tsx`, `subscription-billing-view.tsx`
- **Location:**
  - `apps/client-service/src/app/admin/page.tsx:144,299`
  - `apps/client-service/src/components/institution/studio/youtube-studio-view.tsx:125`
  - `apps/client-service/src/app/courses/[id]/page.tsx:335-344,461`
  - `apps/client-service/src/app/courses/[id]/learn/page.tsx:691-703`
  - `apps/client-service/src/components/institution/studio/subscription-billing-view.tsx:69,410-419`
- **Current Implementation:** `/admin` renders without checking `isAuthenticated` or `user.role`; `youtube-studio-view.tsx` defaults missing `institution.role` to `"OWNER"`; `courses/[id]/page.tsx` applies a hardcoded 20% coupon discount client-side; `courses/[id]/learn/page.tsx` auto-passes quizzes with 85% when `!activeQuiz`; `subscription-billing-view.tsx` hardcodes yearly pricing and `provider: "MOCK"`.
- **Architectural Problem:** Business, pricing, and authorization rules embedded directly in presentation components.
- **Business & Technical Impact:** Security/UX confusion, inaccurate pricing/grading shown to users, and errors masked by silent mock fallbacks.
- **Recommended Improvement:** Gate `/admin` on authenticated `SUPERADMIN`/`ADMIN` role; default missing institution role to least-privilege; validate coupons and quiz grading strictly via backend APIs; surface error states instead of mock data in production builds.
- **Migration Complexity:** Low–Medium | **Priority:** P0 (`/admin` guard, `OWNER` default) / P2 (pricing/fallbacks)

#### E.2 Fragmented State (`Redux` vs `TanStack Query` vs `localStorage`) & 64 Direct `apiClient` Calls
- **Affected Modules:** `authSlice.ts`, `institutionSlice.ts`, `lib/api/client.ts`, `lib/api/endpoints.ts`, `src/hooks/*`, `src/app/*`, `src/components/*`
- **Location:** `apps/client-service/src/store/slices/authSlice.ts:28-37`, `apps/client-service/src/store/slices/institutionSlice.ts`, `apps/client-service/src/lib/api/client.ts`, `apps/client-service/src/lib/api/endpoints.ts`, plus unused hooks (`src/hooks/queries/useAuthQueries.ts`, `src/hooks/useAnalytics.ts`, `src/hooks/useExperiments.ts`).
- **Current Implementation:** `authSlice.logout` mutates `localStorage` inside a reducer; `institutionSlice` does not sync with `learniox_active_institution_id` in `localStorage`; 64 `apiClient`/`fetch` calls live directly in `src/app/` and `src/components/`, bypassing `src/hooks/*` and `API_ENDPOINTS`.
- **Architectural Problem:** No single source of truth for client auth/institution state; API integration scattered across UI components.
- **Recommended Improvement:** Centralize token & active-institution storage in one `authStorage` helper; complete `API_ENDPOINTS`; route UI data fetching through TanStack Query hooks (and remove unused `useAuthQueries.ts` or wire `institution-analytics-view.tsx` to `useAnalytics`/`useExperiments`).
- **Migration Complexity:** Medium | **Priority:** P2

#### E.3 Duplicated `CreateChannelModal` & Split Auth Routes
- **Location:** `apps/client-service/src/components/community/create-channel-modal.tsx` vs `apps/client-service/src/components/institution/create-channel-modal.tsx`; `/login` vs `/auth/login`.
- **Recommended Improvement:** Unify `CreateChannelModal` into one shared Shadcn component accepting `courses` and `onCreate`; standardize links on `/auth/login` or `/login` (keeping the other as a redirect).
- **Migration Complexity:** Low | **Priority:** P3

---

## 3. Phased Refactoring Roadmap (Preserving API Contracts & DB Compatibility)

| Phase | Focus | Concrete Actions |
| :--- | :--- | :--- |
| **Phase 1: Correctness & Security (P0)** | Fix runtime bugs & authz/tenant leaks without changing API contracts | 1. Fix `live-service` `ws.py:224` missing `datetime, timezone` import and add `_authorize_session` to `PUT /sessions/{session_id}/whiteboard/{page_number}`.<br>2. Fix `ai-service` `SetupAgentOrchestrator.generate_plan()` `system_prompt` signature mismatch with `BaseLLMProvider.generate_text`.<br>3. Scope `server-service` `GET /payments/history` and `GET /payments/statistics` by verified `institution_id`, and remove shadowed `PaymentService.process_webhook` (`:763-966`).<br>4. Add role guard to `client-service` `/admin` and remove `"OWNER"` fallback in `youtube-studio-view.tsx`. |
| **Phase 2: Transaction & Layer Integrity (P1)** | Clean up UoW boundaries and service/repo separation | 1. Remove mid-request `db.commit()` from `AnalyticsRepository`, `subscription_service`, `community_service`, `automation_service`, and `payment_service.process_webhook` so `get_db()` owns commit/rollback.<br>2. Move raw SQL out of `live-service/ws.py` and `server-service/internal.py` into repositories/services; replace `service.repo.*` calls in `classroom.py` and `server-service` endpoints with service methods.<br>3. Flush/commit before publishing WS events in `live-service`. |
| **Phase 3: Decoupling & Deduplication (P2)** | Remove framework coupling, unify providers & frontend hooks | 1. Replace `HTTPException` in `module_installation_service.py` with `AppException`; move FastAPI response construction out of `StorageService` into `storage.py`; add `EmailProvider` Protocol.<br>2. Split `api-gateway/proxy.py` (`circuit_breaker.py` + `app.state` HTTP client) and unify `live-service` WS managers via `BaseRedisPubSubManager`.<br>3. Centralize `_resolve_file_url` in `server-service` and LLM fallback helper in `ai-service` (with lazy/`Depends` provider lookup).<br>4. Wire `client-service` `institution-analytics-view.tsx` to `useAnalytics`/`useExperiments`, centralize `localStorage` token/institution helpers, and remove client-side coupon/quiz mock fallbacks. |
| **Phase 4: Hygiene & Dead Code Removal (P3)** | Prune unused modules & align manifests | 1. Remove unused `ai-service` files (`base_task.py`, `schemas/assessment.py`, `faster-whisper`) and wire or remove `tavily_search.py`.<br>2. Remove unused `client-service` `useAuthQueries.ts` and unify `CreateChannelModal`.<br>3. Align `api-gateway/app/plugins/catalog.py` with service `manifest.json` files and implement `/certificates/{number}/download` or remove the dead `pdf_url`. |
