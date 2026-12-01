# LearnioX End-to-End (E2E) Testing Audit

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal End-to-End Testing Architect (SaaS, Next.js, Microservices)  
**Skill Applied:** `e2e-testing-patterns` (`.agents/skills/e2e-testing-patterns/SKILL.md`)  
**Scope:** Full-stack user journey trace across `client-service` (Next.js 14 App Router), `nginx`, `api-gateway`, `server-service`, `ai-service`, `live-service`, PostgreSQL, and Redis.

> [!WARNING]
> **Critical Cross-Service Finding Discovered During Trace:** `apps/nginx/conf.d/default.conf:78` (`proxy_set_header X-Institution-ID "";`) and `deploy/helm/learniox/values.yaml:21` (`more_clear_input_headers ... "X-Institution-ID"`) strip the `X-Institution-ID` header before requests reach `api-gateway` → `ai-service`. Because `apps/ai-service/app/middleware/auth.py:108-116` strictly requires `X-Institution-ID` (`400 AI_INSTITUTION_REQUIRED`), **every browser-initiated AI request behind Nginx or Kubernetes Ingress will fail with HTTP 400** until `X-Institution-ID` is removed from the ingress strip list (unlike `X-User-ID`, `X-User-Role`, `X-User-Email`, and `X-Internal-Key`, `X-Institution-ID` is a client-selected tenant context verified against DB membership downstream).

---

## 1. Current Frontend & E2E Testing State

- **Installed Test Frameworks (`apps/client-service/package.json`):** **None.** `package.json` only has `"dev"`, `"build"`, `"start"`, and `"lint"` scripts; there is no Playwright, Cypress, Vitest, Jest, or Testing Library dependency.
- **Load Testing Only:** The root `tests/stress-test/` directory contains `k6-load-test.js` (`run-stress-test.ps1` / `.sh`), which is load/stress tooling rather than functional E2E verification.
- **Next.js App Router Surface Discovered:** **30 `page.tsx` routes** under `apps/client-service/src/app/`, backed by 14 custom hooks (`src/hooks/use*.ts`) and a centralized Axios client (`src/lib/api/client.ts`).
- **Edge & Error Boundaries:** `src/app/error.tsx` and `src/app/global-error.tsx` were added in WP-12; route-level `loading.tsx` skeletons and Playwright/browser regression tests do not yet exist.

---

## 2. Complete User Journey Inventory & Service Dependency Matrix

| # | User Journey | Frontend Entry Route(s) | Edge / Proxy Path | Downstream Services & Stores | Current Implementation Status |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | **Email Registration & Login** | `/login`, `/register`, `/auth/login`, `/auth/register`, `/verify-email` | Nginx → `api-gateway` → `server-service` | Postgres (`users`, `refresh_tokens`), Redis, SMTP | **Implemented** (`useAuth.ts`, HttpOnly cookies + `localStorage` fallback) |
| 2 | **Google OAuth Authentication** | `/login` → `/auth/callback/[provider]` | Nginx → `api-gateway` → `server-service` | Google OAuth2, Postgres, Redis (state nonce) | **Implemented** (verified state/PKCE in WP-01) |
| 3 | **Logout & 401 Token Refresh** | Any authenticated route (`api/client.ts`) | Nginx → `api-gateway` → `server-service` | Postgres (`refresh_tokens`), Redis (`revoked` JTI) | **Implemented** (Axios mutex queue in `client.ts:48-120`) |
| 4 | **Password Recovery** | `/forgot-password`, `/reset-password` | Nginx → `api-gateway` → `server-service` | Postgres, SMTP / `task-worker` | **Implemented** (`forgot-password-form.tsx`, `reset-password-form.tsx`) |
| 5 | **Institution Creation & Management** | `/institution`, `/institution/[id]` | Nginx → `api-gateway` → `server-service` | Postgres (`institutions`, `roles`, `members`), Redis | **Implemented** |
| 6 | **Institution Switching & Tenant Isolation** | `institution-switcher.tsx`, `/institution/[id]` | `localStorage('learniox_active_institution_id')` → `X-Institution-ID` | `server-service`, `ai-service`, `live-service` | **Partially Broken Behind Nginx** (`X-Institution-ID` stripped at `default.conf:78`) |
| 7 | **Role-Based User Permissions (RBAC)** | `/institution/[id]` (Members/Roles tabs), `youtube-studio-view.tsx` | Nginx → `api-gateway` → `server-service` | Postgres (`roles`, `role_permissions`), Redis (`inst:*:perms`) | **Implemented** (`youtube-studio-view.tsx` fixed to default `"VIEWER"` in WP-06) |
| 8 | **Course Creation & Publication** | `/institution/[id]/courses/create` | Nginx → `api-gateway` → `server-service` | Postgres (`courses`, `modules`, `lessons`), Redis | **Implemented** |
| 9 | **Course Enrollment & Learning Player** | `/courses`, `/courses/[id]`, `/courses/[id]/learn` | Nginx → `api-gateway` → `server-service` | Postgres (`enrollments`, `course_progress`, `lesson_progress`) | **Implemented with Fallback** (`learn/page.tsx:213` falls back to `COURSE_PLAYLIST_DATA`) |
| 10 | **Video Upload & HLS Playback** | `/institution/[id]` (Studio), `/courses/[id]/learn` | Nginx → `api-gateway` → `server-service` + `task-worker` | Local/S3 storage, `ffmpeg`, `/api/v1/storage/files/{id}/preview` | **Implemented** (preview URL fixed in WP-06) |
| 11 | **Assessments & AI Evaluation** | `/courses/[id]/learn` (quiz/assignment), Studio | Nginx → `api-gateway` → `server-service` → `ai-service` | Postgres, Redis, Azure/Gemini/Mock LLM | **Implemented** |
| 12 | **AI Tutor SSE Streaming** | `ai-tutor-drawer.tsx` inside `/courses/[id]/learn` | Nginx → `api-gateway` → `ai-service` | `ai-service` SSE, `server-service` `/internal/ai-access` | **Broken Behind Nginx** (`X-Institution-ID` stripped at `default.conf:78`) |
| 13 | **AI-Powered Institution Setup** | `setup-agent-modal.tsx` (`/institution/[id]`) | Nginx → `api-gateway` → `ai-service` → `server-service` | `ai-service`, `server-service` | **Broken Behind Nginx** (`X-Institution-ID` stripped at `default.conf:78`; double `.data` unwrap fixed in WP-06) |
| 14 | **Live Classroom & Waiting Room** | `/live/[classId]` | Nginx (`/api/v1/live/ws/` + `/api/`) → `live-service` | `live-service`, `server-service` `/internal/`, Redis Pub/Sub, LiveKit/WebRTC | **Partial / Waiting-Room Gap** (WP-05 closes WS `4403` for `WAITING` users; client needs polling/SSE fallback while waiting) |
| 15 | **Community Channels & Real-Time Chat** | `/community` (`useCommunity.ts`) | Nginx (`/api/v1/live/ws/` + `/api/`) → `live-service` / `server-service` | Postgres, Redis Pub/Sub | **Implemented** (WS reconnect + error toasts fixed in WP-12) |
| 16 | **Course Checkout, Coupons & Refunds** | `/courses/[id]` | Nginx → `api-gateway` → `server-service` | Razorpay/Stripe/Mock, Postgres | **Incomplete in UI** (no UI consumer calls `/coupons/validate`, `/payments/purchase`, or `/payments/create`) |
| 17 | **Platform Subscriptions & Billing** | `/pricing`, `subscription-billing-view.tsx` | Nginx → `api-gateway` → `server-service` | Postgres (`platform_plans`, `platform_subscriptions`) | **Implemented** (double `.data` unwrap fixed in WP-06) |
| 18 | **Module Installations & Entitlements** | `/tools`, `/institution/[id]` | Nginx → `api-gateway` → `server-service` / `ai-service` / `live-service` | Postgres (`institution_module_installations`) | **Implemented** |
| 19 | **Certificates & Verification** | `/dashboard/my-learning`, `/api/v1/certificates/*` | Nginx → `api-gateway` → `server-service` | Postgres (`certificates`) | **Backend Implemented** (`/download` added in WP-12; UI claim/download flow needs E2E check) |
| 20 | **Platform Admin Operations** | `/admin` | Nginx → `api-gateway` → `server-service` | Postgres | **Hardened with Fallback** (role guard added in WP-06; `admin/page.tsx:164` still falls back to `MOCK_INSTITUTIONS` on error) |
| 21 | **Search & Discovery** | `/`, `/courses`, `/institution/slug/[slug]` | Nginx → `api-gateway` → `server-service` | Postgres (`pg_trgm`), Redis (`search:*`) | **Implemented** |

---

## 3. Cross-Service Integration, Contract & Reliability Findings

1. **Nginx / Ingress Strips `X-Institution-ID` (P0 E2E Blocker):**
   - **Evidence:** `apps/nginx/conf.d/default.conf:78` (`proxy_set_header X-Institution-ID "";`) and `deploy/helm/learniox/values.yaml:21` (`more_clear_input_headers ... "X-Institution-ID"`).
   - **Impact:** `apiClient` (`src/lib/api/client.ts:39`) and `ai-tutor-drawer.tsx:192` send `X-Institution-ID`, which `ai-service/app/middleware/auth.py:108` requires (`400 AI_INSTITUTION_REQUIRED`). All AI Tutor, Setup Agent, and AI Assessment calls fail behind Nginx/Ingress.
2. **Waiting Room Admission Notification Deadlock (P1 E2E Gap):**
   - **Evidence:** WP-05 enforces `admission_status == "ADMITTED"` in `apps/live-service/app/api/v1/endpoints/ws.py` (closing `WAITING` users with `4403`). Meanwhile, `apps/client-service/src/hooks/useClassroomSocket.ts:134` listens for `ADMISSION_UPDATE` on that WebSocket.
   - **Impact:** A `WAITING` student cannot connect to the classroom WS to receive `ADMISSION_UPDATE` unless `live/[classId]/page.tsx` polls `create_join_ticket` while in `'waiting'` state.
3. **Silent Mock Fallbacks in UI Mask Backend Failures (P1):**
   - `apps/client-service/src/app/admin/page.tsx:74,164,181` silently returns `MOCK_INSTITUTIONS` when `/institutions` fails.
   - `apps/client-service/src/app/courses/[id]/learn/page.tsx:64,213` silently renders `COURSE_PLAYLIST_DATA` when `structureData` is unavailable.
4. **Course Checkout & Coupon Validation Unwired in UI (P1):**
   - Search across `apps/client-service/src/` found zero callers of `/coupons/validate`, `/payments/purchase`, or `/payments/create`—only `useCheckoutSubscription` in `subscription-billing-view.tsx` is wired.
5. **Duplicate Click / Retry Idempotency:**
   - `apiClient` (`client.ts:73-119`) correctly serializes concurrent `401` refreshes via `failedQueue` + `isRefreshing` mutex, preventing duplicate refresh token rotation races from parallel React Query fetches.
   - Submit buttons in checkout/setup-agent modals should disable during `isPending` / `isLoading` and pass idempotency keys where supported.

---

## 4. Recommended E2E Testing Framework & Architecture

### 4.1 Framework Recommendation: **Playwright** (`@playwright/test`)
Playwright is strongly recommended over Cypress for LearnioX because:
1. **Multi-Context / Multi-User Sessions:** Live classroom E2E (Instructor admits Student from waiting room, Host starts session, Student joins WS & receives whiteboard sync) and Cross-Tenant RBAC isolation require two independent browser contexts (`browser.newContext()`) with separate cookies and `localStorage` running concurrently—Playwright handles this natively; Cypress does not.
2. **Native WebSocket & SSE Inspection:** Playwright supports inspecting WS frames (`page.on('websocket')`), mocking/aborting SSE streams (`page.route`), and testing reconnection without plugins.
3. **Next.js App Router + Trace Viewer:** Built-in `trace: 'on-first-retry'`, `webServer` integration, and Chromium/Firefox/WebKit matrix in GitHub Actions.

### 4.2 Proposed Directory & Page Object Structure
```text
apps/client-service/
  playwright.config.ts
  e2e/
    fixtures/
      auth.fixture.ts          # Pre-authenticated storageState for student, instructor, admin
      test-data.fixture.ts     # Ephemeral seeded tenant/course IDs + teardown
    pages/
      LoginPage.ts
      CourseLearnPage.ts
      LiveClassroomPage.ts
      InstitutionStudioPage.ts
    specs/
      auth.spec.ts
      tenant-isolation.spec.ts
      learning-and-ai.spec.ts
      live-classroom.spec.ts
      billing-and-admin.spec.ts
```

---

## 5. Test Data, Environment Isolation & CI Strategy

- **Zero Production / Zero Real External Charges:** Run E2E against a dedicated Docker Compose test profile (`ENVIRONMENT=test`, `PAYMENT_PROVIDER=MOCK`, `AI_PROVIDER=mock`, `STORAGE_PROVIDER=local`, `AUTO_SEED=False` with a dedicated deterministic E2E seed script).
- **Selector Standard:** Add `data-testid` attributes on interactive controls (login submit, institution switcher, waiting room status, AI tutor input, checkout button) rather than brittle Tailwind classes.
- **CI Execution (`ci.yml`):**
  1. Run fast smoke E2E suite (`@smoke`: auth, course player, `/admin` guard, community WS) on every PR against `next start` + backend test containers (1–2 workers, `retries: 1`, `trace: 'on-first-retry'`).
  2. Run full cross-browser + multi-context suite (`@nightly`: waiting room admission, 401 refresh race, OAuth callback mock, SSE streaming) on `main` / nightly schedule.

---

## 6. Prioritized E2E Automation Backlog

| Priority | Scenario | Type | Key Assertions |
| :---: | :--- | :--- | :--- |
| **P0** | **Login, 401 Token Refresh & Logout** | Happy + Failure | Login stores session; expired access token triggers single `/auth/refresh` mutex call and replays request; logout clears session and blocks `/dashboard`. |
| **P0** | **Institution Switching & Cross-Tenant Isolation** | Security | User in Org A switches to Org B (`X-Institution-ID` preserved end-to-end); attempting Org C resource returns `403` and renders error state (no mock fallback). |
| **P0** | **`/admin` Role Guard & Non-Admin Denial** | Security | Non-admin navigating to `/admin` sees "Admin Access Required" (never `MOCK_INSTITUTIONS`); superuser loads live institutions. |
| **P0** | **AI Tutor SSE & Setup Agent Behind Nginx** | Integration | Verifies `X-Institution-ID` reaches `ai-service`, SSE tokens stream into `ai-tutor-drawer`, and `setup-agent-modal` dry-run/execute unwraps `response.data`. |
| **P1** | **Live Classroom Multi-User Waiting Room** | Multi-Context | Student joins → `WAITING` (no `media_token`, WS blocked `4403`); Host admits in Context 2 → Student transitions to `'in-class'` and receives chat/whiteboard sync. |
| **P1** | **Subscription Checkout & Plan Entitlements** | Happy + Failure | Institution owner selects plan on `/institution/[id]`, completes mock checkout, and sees updated quota in `useInstitutionSubscription`. |
| **P1** | **Course Enrollment, Video Playback & Certificate** | Happy | Learner enrolls, plays `/api/v1/storage/files/{id}/preview`, completes lessons, claims & downloads certificate. |
| **P2** | **Community Channel WS Reconnect & Error Toasts** | Resilience | Simulate WS drop → verify jittered reconnect restores live messages; simulate API 500 on `joinChannel` → verify `toast.error` (not `toast.success`). |
| **P2** | **Browser Compatibility (Chromium, Firefox, WebKit)** | Cross-Browser | Verify SSE `ReadableStream`, WebSocket reconnect, and HttpOnly cookie `SameSite` behavior across all 3 engines. |
