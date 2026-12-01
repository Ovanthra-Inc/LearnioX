# LearnioX — Secrets Management & Configuration Security Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only DevSecOps & Secrets Management Audit (All Secret Values Redacted)  
**Methodology:** `secrets-management` (`.agents/skills/secrets-management/SKILL.md`)

---

## 1. Risk Summary & Secret Dependency Matrix

- **Critical Risks:**
  1. `apps/server-service/app/services/seed_service.py:131,138,145,152,163` hardcodes an admin/faculty password (`[REDACTED]`) with `AUTO_SEED=True` (`config.py:29`) active even in production (`main.py:103-106`).
  2. `deploy/helm/learniox/templates/secrets.yaml:10-13` commits hardcoded plaintext `stringData` credentials (`SECRET_KEY`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_URL` — `[REDACTED]`) in Git.
  3. Git history (`33777efdded32569e8c0ea3fd2af496a87b6962d` -> deleted in `e946445f5fd33f05ea0b6ab9f173422606309ed4`) contains **24 legacy `.env` files** under `server/services/*/.env`.
- **High Risks:**
  4. **Excessive Secret Sharing:** `docker-compose.yml` mounts root `.env` (120 vars) into all 6 services including `client-service`; Helm `deployment-gateway.yaml` and `deployment-ai.yaml` mount the full `learniox-secrets` `secretRef` (exposing DB credentials).
  5. **Missing Production Guards:** `api-gateway`, `ai-service`, and `live-service` `config.py` lack production `model_validator`s (`DEBUG=True` and mock fallbacks are unguarded; `live-service` defaults `POSTGRES_PASSWORD` to `[REDACTED]`; `INTERNAL_API_KEY` is optional in all 4 services).
  6. **Unauthenticated Redis & Plaintext PgBouncer:** `docker-compose.yml:37` runs Redis without `--requirepass`/ACLs; PgBouncer (`:66`) uses `AUTH_TYPE: plain` without TLS.
  7. **Log & Error Leakage:** `server-service/app/main.py:78` and `worker.py:50` log `settings.REDIS_URL` verbatim; `ai-service/app/main.py:84-94` and `live-service/app/main.py:96-107` return `str(exc)` in production 500s; `ai-service` leaves `/docs` and `/redoc` enabled in production.
  8. **Zero Rotation Readiness:** `SECRET_KEY`, `INTERNAL_API_KEY`, `WEBHOOK_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `STRIPE_WEBHOOK_SECRET`, `DATABASE_URL`, and `REDIS_URL` only support single-key immediate cutover.
- **Medium Risks:**
  9. Service `.dockerignore` files omit `*.pem`, `*.key`, `*.cert`, `*.crt` (`apps/nginx/.dockerignore` omits `.env*` too); `client-service/src/app/courses/[id]/page.tsx:298-304,1387-1406` unconditionally exposes the Stripe test-card UI shortcut.

## 2. Least-Privilege Target Architecture

- **Docker Compose:** Split root `.env` into per-service env files (`.env.postgres`, `.env.server`, `.env.gateway`, `.env.ai`, `.env.live`, `.env.client`), enable Redis `--requirepass`, and use PgBouncer `scram-sha-256`.
- **Kubernetes / Helm:** Replace `templates/secrets.yaml` with `ExternalSecret` (Azure Key Vault / AWS Secrets Manager / Vault) producing per-service Secrets (`learniox-server-secrets`, `learniox-gateway-secrets`, `learniox-ai-secrets`, `learniox-live-secrets`).
- **Dual-Key Rotation:** Support `*_PREVIOUS` verification keys (`SECRET_KEY_PREVIOUS`, `INTERNAL_API_KEY_PREVIOUS`, `WEBHOOK_SECRET_PREVIOUS`) alongside primary keys.
