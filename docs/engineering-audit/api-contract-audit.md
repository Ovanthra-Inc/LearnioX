# LearnioX — Exhaustive API Contract Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only API Contract & Consumer Audit  
**Methodology:** `api-design-principles` (`.agents/skills/api-design-principles/SKILL.md`)

---

## 1. Edge & Gateway Routing (`nginx` + `api-gateway`)

- **`nginx` (`apps/nginx/conf.d/default.conf`):**
  - `GET /health` -> static 200 JSON; `/uploads/` -> `return 404;`.
  - `WS /api/v1/live/ws/` -> `live-service:8003` (strips `X-User-*`, `X-Internal-Key`, `86400s` timeout).
  - `/api/` -> `api-gateway:8080` (strips `X-User-*`, `X-Internal-Key`, `X-Institution-ID`, `60s` timeout).
  - `/_next/static/`, `/` -> `client-service:3000`.
- **`api-gateway` (`apps/api-gateway/app/main.py`, `registry/routes.py`, `router/proxy.py`):**
  - Local: `GET /health`, `GET /ready`, `GET /metrics`, `GET /gateway/routes` (`X-Internal-Key`), `GET /api/v1/tools`, `GET /api/v1/plugins`.
  - Proxy prefixes: `/api/v1/ai` -> `ai-service:8001` (`120s`/`300s`), `/api/v1/live` -> `live-service:8003` (`60s`), `/api/v1` -> `server-service:8000` (`30s`/`300s`). `/api/v1/marketing` is commented out (`TODO(Phase 2)`).
  - **Critical Gap:** `/api/v1/internal/*` is not blocked at `api-gateway`; it matches `/api/v1` fallback and receives a gateway-injected `X-Internal-Key`.

## 2. Service Endpoints Summary

- **`server-service` (`apps/server-service/app/api/v1/router.py`):** 43 endpoint modules under `/api/v1` covering Auth (14 routes), Users (6), Institutions & Modules (30), Members/Invites/Roles/Permissions (36), Discovery & Search (15), Curriculum/Courses/Lessons/Learning/Bookmarks/Reviews/Access (75+), Assessments/Submissions/Attempts/Tasks (30+), Certificates (3), Community/Discussions (19), Commerce/Webhooks/Subscriptions/Automations/Analytics/Experiments/Storage/Notifications (60+), and Internal (`GET /api/v1/internal/institutions/{id}/ai-access`).
- **`ai-service` (`apps/ai-service/app/api/v1/router.py`):** 19 routes under `/api/v1/ai` (`assessments`, `tutor`, `curriculum`, `video`, `transcription`, `setup-agent`) + 4 legacy transcription aliases, all guarded by `AIAuthRateLimitMiddleware` (`X-Internal-Key`, `X-User-ID`, `X-Institution-ID`, `GET server-service/api/v1/internal/institutions/{id}/ai-access`).
- **`live-service` (`apps/live-service/app/api/v1/router.py`):** 22 classroom REST routes + 2 WebSockets (`WS /api/v1/live/ws/{session_id}`, `WS /api/v1/live/ws/community/{channel_id}`).

## 3. Deep-Dive Flow Traces & Contract Mismatches

| Severity | Finding | Evidence |
| :--- | :--- | :--- |
| **Critical** | **`/api/v1/internal/*` Exposed & Stamped by Gateway** | `apps/api-gateway/app/registry/routes.py:43-48`, `proxy.py:154-155`, `server-service/.../internal.py:21-94` |
| **High** | **Cross-Tenant Payment Leak & Unauthenticated Webhook Bypass** | `apps/server-service/app/api/v1/endpoints/payments.py:55-187` |
| **High** | **Missing Auth Guards:** `GET /membership/statistics` (public), `GET /assessments/tasks/{task_id}` (public), `GET /coupons` (no RBAC), `GET /storage/statistics` (no RBAC) | `memberships.py:189-198`, `assessment_tasks.py:13-36`, `coupons.py:44-57`, `storage.py:410-420` |
| **High** | **Shadowed `PaymentService.process_webhook` & Missing Refund Replay Guard** | `apps/server-service/app/services/payment_service.py:763-966,1086-1254` |
| **High** | **Double `.data` Unwrap Bug in Frontend:** `useSubscription.ts` (`res.data.data`) and `setup-agent-modal.tsx` (`response.data?.data`) | `useSubscription.ts:27,44,63,85`, `setup-agent-modal.tsx:98,115,138`, `client.ts:63` |
| **High** | **Broken Frontend Storage Preview URL:** calls `/api/v1/storage/preview/${id}` (404) instead of `/api/v1/storage/files/${id}/preview` | `apps/client-service/src/app/courses/[id]/learn/page.tsx:197`, `storage.py:203` |
| **Medium** | **Missing Certificate `/download` Route & `501` Activity Stub** | `certificate_service.py:72`, `certificates.py`, `members.py:121-136` |
| **Medium** | **AI Tutor SSE Missing `Authorization: Bearer` Header** | `apps/client-service/src/components/classroom/ai-tutor-drawer.tsx:183` |
| **Medium** | **Route Shadowing in `server-service/router.py`:** `discovery_*` shadows `/courses/{trending,latest}` and `/institutions/{trending,popular}` | `apps/server-service/app/api/v1/router.py:57-64` |
| **Medium** | **Assessment Task Polling Contract Inconsistency:** `ai-service` returns HTTP 200 `success: false` vs `server-service` HTTP 404 | `ai-service/.../assessments/router.py:92-93`, `assessment_tasks.py:28-32` |
| **Low** | **Missing `response_model` (`webhooks.py`, `internal.py`, `module_installations.py`), `useClassroomSocket.ts:63` hardcoded `:80`, missing `Idempotency-Key` on `/purchase` & `/subscribe`** | `webhooks.py`, `internal.py`, `useClassroomSocket.ts:63`, `purchases.py:63-79`, `memberships.py:143-159` |
