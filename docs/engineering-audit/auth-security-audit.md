# LearnioX — Authentication & Authorization Security Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only AuthN, AuthZ, & Multi-Tenant Security Audit  
**Methodology:** `auth-implementation-patterns` (`.agents/skills/auth-implementation-patterns/SKILL.md`)

---

## 1. Trust Boundaries & Identity Lifecycle

- **Nginx (`apps/nginx/conf.d/default.conf`):** Strips `X-User-ID`, `X-User-Role`, `X-User-Email`, `X-Internal-Key`, `X-Institution-ID` on `/api/`. On `/api/v1/live/ws/`, strips `X-User-*` and `X-Internal-Key` (omits `X-Institution-ID`).
- **API Gateway (`auth_claims.py`, `proxy.py`):** Decodes HS256 JWT from `Authorization: Bearer` or `access_token` cookie, strips `x-user-*`/`x-internal-key`, injects `x-internal-key` and verified `x-user-*`. Does not strip `x-institution-id` and does not block `/api/v1/internal/*`.
- **`server-service` (`deps.py`):** Independently re-verifies JWT (`type == "access"`) and DB `user.is_active` (ignores `X-User-ID`).
- **`ai-service` (`middleware/auth.py`):** Requires valid `X-Internal-Key`, `X-User-ID`, `X-Institution-ID`, and verifies tenant entitlement via `server-service` `/api/v1/internal/institutions/{id}/ai-access`.
- **`live-service` (`deps.py`, `ws.py`):** Accepts `X-Internal-Key` + `X-User-ID` or Bearer JWT directly.

## 2. Verified Security Findings

### Critical
1. **`AuthService` Calls Non-Existent `TokenRepository` Methods:** `rotate_refresh_token` (`auth_service.py:495`), `revoke_refresh_token` (`:514`), `get_active_sessions_by_user_id` (`:517`), `revoke_session_by_id` (`:532`) do not exist in `token_repository.py:13-88`, causing `AttributeError` on `/auth/refresh`, `/auth/logout`, `/auth/sessions`.
2. **Cross-Tenant Privilege Escalation in Roles & Permissions:** `PATCH /roles/{id}/permissions` (`roles.py:190-204`), `POST/DELETE /members/{id}/roles` (`permissions.py:38-69`), and role `GET` routes ignore `current_user` and never verify `role.institution_id == member.institution_id`.
3. **Missing Authorization in Assessments:** `AssessmentService` (`assessment_service.py:84-250,376-604,732-762`) ignores `user_id` on quiz/question/assignment mutations and grading; `GET /quizzes/{id}/questions`, `/assignments*`, `/assessments/tasks/{id}` are public; `GET /submissions/{id}` and `/attempts/{id}` lack ownership checks.
4. **`/api/v1/internal/*` Exposed & Stamped by API Gateway:** `proxy.py:154-155` injects `X-Internal-Key` on external requests to `/api/v1/internal/*`.

### High
5. **Cross-Tenant Payment Leakage & Webhook Bypasses:** `require_institution_owner()` (`deps.py:493-511`) only checks ownership of *any* institution; `GET /payments/{history,statistics}` (`payments.py:130-156`) leak all tenants; `GET /payments/{id}` (`:207`) allows reading `user_id=None` records; `POST /payments/webhook` (`:81`) skips HMAC in non-prod.
6. **Live Classroom Whiteboard IDOR, Waiting-Room Bypass & `DEBUG` WS Bypass:** `PUT /sessions/{id}/whiteboard/{page}` (`classroom.py:576-606`) omits `_authorize_session`; `WAITING` users receive `media_token` & WS access (`classroom_service.py:297-354`, `ws.py:86-94`); `guest_allowed` defaults to `True` in `create_join_ticket` (`:299`); `DEBUG=True` bypasses WS auth (`ws.py:96-116`).
7. **Cross-Tenant Member/Invite Enumeration & Invite Hijacking:** `DELETE /institutions/{id}/invites/{id}` and member/invite `GET` routes (`members.py:83-151,223-277`) lack RBAC; `POST /invites/{token}/accept` (`member_service.py:164-204`) skips `user.email == invite.email`.
8. **XSS-Exposed `localStorage` Tokens & OAuth `state` / `is_active` Gaps:** `client-service` (`client.ts:33,87-104`, `useAuth.ts:70-119`) stores `access_token` & `refresh_token` in `localStorage`; `auth_service.py:406-419` skips `user.is_active` on Google OAuth; `client-service` omits `state` on `/auth/google/callback` (403 in prod).

### Medium / Low
9. **RBAC Catalog Mismatches:** `"student.manage"`, `"course.analytics"`, `"membership.manage"`, `"institution.settings.view"` are missing from `PERMISSIONS_CATALOG` (`rbac_catalog.py:1-62`).
10. **Missing Auth Guards:** `GET /membership/statistics`, `GET /coupons`, `GET /storage/statistics`, `GET /courses/{id}/statistics`, `GET /lessons/search`.
11. **Token & CORS Hygiene:** Verification/reset tokens stored unhashed (`user_repository.py:21-27,100-122`); refresh reuse does not revoke token family; 7-day cookie max-age vs 30-day JWT `exp`; JWTs lack `iss`, `aud`, access-token `jti`; `bcrypt` truncates >72 bytes (`security.py:15,24`); `CORSMiddleware` allows `*` methods/headers.
