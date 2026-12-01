# LearnioX Production Readiness Assessment

**Date:** 2026-12-02  
**Author Role:** Principal Engineering Architect & Technical Lead  
**Baseline:** Post-`WP-01`–`WP-12` Source State + Consolidated Findings (`18-consolidated-engineering-findings.md`)  
**Overall Verdict:** **NO-GO for Multi-Replica Production** (6 Active P0 Blockers + Unverified Runtime/Load Baselines)

---

## 1. Scoring Methodology & Evidence Rules

Each service and platform layer is scored on a **0–5 Evidence-Backed Maturity Scale** across all 13 production-readiness dimensions:

| Score | Level | Evidence Criteria |
| :---: | :--- | :--- |
| **5** | **Production-Hardened** | Zero P0/P1 defects; automated integration/E2E tests + runtime/load verification passing; full observability & rollback readiness. |
| **4** | **Production-Capable (Minor Gaps)** | Zero P0 defects; minor P1/P2 hardening items; solid unit/API coverage (`≥ 75%`); core metrics & readiness probes active. |
| **3** | **Conditional / Developing** | Core happy paths work and P0 security issues fixed, but P1 scaling, error-handling, or integration-test gaps remain. |
| **2** | **Early / Pre-Prod Only** | Active P0/P1 blockers (event-loop blocking, broken migrations, missing tests, or unverified contracts). |
| **1** | **Non-Functional / Unsafe** | Severe security, data-loss, or crash-on-boot defects across critical journeys. |
| **N/A** | **Not Applicable** | Dimension does not apply to the component (e.g., Database Integrity for stateless `api-gateway` or `nginx`). |

> [!WARNING]
> **Unavailable / Unverified Measurements:**
> The following runtime metrics have **not** been measured and are explicitly marked **UNVERIFIED** rather than estimated:
> 1. Live `EXPLAIN ANALYZE` query plans and PostgreSQL 16 `alembic upgrade head` execution (`DBG-RV-01`).
> 2. Multi-worker (`--workers 4`) `live-service` Redis Pub/Sub fanout under real load (`DBG-RV-02`).
> 3. `client-service` TypeScript `tsc --noEmit` & Next.js `npm run build` (`DBG-RV-03`, `node_modules` absent locally).
> 4. Live k6 load-test throughput, latency percentiles (p50/p95/p99), and PgBouncer connection saturation curves (`tests/stress-test/k6-load-test.js` unexecuted).
> 5. Live external provider integrations (Azure AI Foundry, Gemini, Whisper, LiveKit, Razorpay/Stripe webhooks, Google OAuth, S3/R2).

---

## 2. Service-by-Service Readiness Matrix (13 Dimensions)

| Dimension | `api-gateway` | `server-service` | `task-worker` | `ai-service` | `live-service` | `client-service` | `nginx` | `Infra / K8s / CI` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1. Functional Correctness** | **4.0** | **3.5** | **3.5** | **3.0** | **3.0** | **2.0** | **2.0** | **2.0** |
| **2. Architecture** | **3.5** | **3.0** | **3.5** | **3.0** | **3.0** | **2.0** | **4.0** | **2.5** |
| **3. API Quality** | **3.5** | **3.5** | **N/A** | **3.0** | **3.0** | **2.5** | **3.0** | **N/A** |
| **4. Security** | **3.5** | **3.5** | **3.5** | **2.5** | **3.0** | **2.0** | **3.5** | **2.0** |
| **5. Tenant Isolation** | **4.0** | **3.5** | **3.5** | **3.5** | **3.5** | **2.5** | **1.5** | **2.5** |
| **6. Database Integrity** | **N/A** | **2.0** | **2.5** | **N/A** | **3.0** | **N/A** | **N/A** | **2.0** |
| **7. Concurrency** | **3.0** | **3.0** | **3.5** | **1.5** | **2.5** | **3.5** | **4.0** | **2.0** |
| **8. Error Handling** | **3.5** | **3.5** | **3.5** | **2.5** | **2.5** | **2.0** | **3.5** | **3.0** |
| **9. Performance** | **3.5** | **2.5** | **3.0** | **2.0** | **2.5** | **2.5** | **4.0** | **2.5** |
| **10. Test Coverage** | **4.0** | **2.5** | **2.5** | **3.2** | **2.4** | **0.5** | **1.0** | **1.5** |
| **11. Observability** | **3.5** | **3.0** | **1.5** | **2.5** | **2.5** | **1.0** | **2.5** | **1.5** |
| **12. Deployment Readiness** | **3.5** | **3.0** | **2.5** | **2.5** | **3.0** | **2.0** | **2.5** | **1.5** |
| **13. Operational Reliability** | **3.0** | **3.0** | **2.0** | **2.5** | **2.5** | **2.0** | **3.0** | **1.5** |
| **Overall Average** | **3.5** | **3.0** | **2.8** | **2.6** | **2.8** | **2.0** | **2.9** | **2.0** |
| **Readiness Verdict** | **CONDITIONAL** | **NO-GO (P0)** | **NO-GO (P0)** | **NO-GO (P0)** | **CONDITIONAL** | **NO-GO (P0)** | **NO-GO (P0)** | **NO-GO (P0)** |

> **Note on `marketing-service`:** `apps/marketing-service` is an **INACTIVE Phase 2 scaffold** (`README.md`, `.dockerignore` only, commented out in `api-gateway` `routes.py`) and is excluded from production scoring.

---

## 3. Evidence-Backed Service Evaluations

### 3.1 `api-gateway` (Average: `3.5 / 5` — **CONDITIONAL**)
- **Strengths:** Highest test coverage (`78%` stmt, **24/24 passing**), `WP-02` verified header stripping (`X-User-*`, `X-Internal-Key`) and `/api/v1/internal/*` blocking, Prometheus `target_service` labeling, and `/ready` `503` guard.
- **Gaps:** Missing `model_validator` in `config.py` (`CF-SEC-02`), process-local `CircuitBreaker` (`CF-ASYNC-02`), ad-hoc Redis client leak in `/ready` (`CF-ASYNC-04`), `proxy.py` SRP coupling (`CF-EDGE-03`), `telemetry.py` 8% coverage, and missing breaker state gauge (`CF-OBS-02`).

### 3.2 `server-service` (Average: `3.0 / 5` — **NO-GO (P0)**)
- **Strengths:** `WP-01`, `WP-03`, `WP-04`, `WP-07`, `WP-08`, `WP-11` fixed critical auth lifecycle, RBAC catalog, Razorpay isolation, webhook deduplication, `SET LOCAL` PgBouncer compatibility, and async `bcrypt`. **124/124 unit tests passing**.
- **P0/P1 Blockers:**
  - `CF-DB-01` (**P0**): Alembic `0002` broken index DDLs crash clean-DB `alembic upgrade head` on PostgreSQL 16.
  - `CF-TEST-01` (**P1**): `54%` stmt coverage inflated by models/schemas; `deps.py` (`25%`), `institution_service.py` (`18%`), `assessment_service.py` (`27%`), and zero real DB/transaction integration tests.
  - `CF-ASYNC-02` / `CF-ASYNC-03` (**P1**): `SlowAPI` missing `storage_uri` (per-worker limits), `assessment_service.py` fire-and-forget `asyncio.create_task` instead of `DurableTaskQueue`.
  - `CF-DB-03` / `CF-DB-04` / `CF-DB-06` (**P1–P2**): Helm HPA DB connection budget (1,920 > 1,000), `FOR UPDATE` held across external payment I/O, mid-request `db.commit()`, `ReviewService` cache key mismatch (`"search:course_list:*"`).

### 3.3 `task-worker` (Average: `2.8 / 5` — **NO-GO (P0)**)
- **Strengths:** `WP-09` added `SIGTERM` pending-retry drain and `ffmpeg` 120s timeout + `proc.kill()`; `WP-10` added OTel `traceparent` propagation.
- **P0/P1 Blockers:**
  - `CF-OBS-01` (**P0**): **Zero Prometheus `/metrics` endpoint**—cannot monitor queue depth, task failure rate, or DLQ growth (`learniox:tasks:dead_letter`).
  - `CF-RES-03` (**P1**): Compose Redis uses `allkeys-lru` instead of `noeviction`.
  - `CF-K8S-02` / `CF-K8S-04` (**P1–P2**): Helm `uploads-pvc` `RWX` + `standard` stalls worker pods; no liveness check or PDB.

### 3.4 `ai-service` (Average: `2.6 / 5` — **NO-GO (P0)**)
- **Strengths:** `44/44` tests passing (`74%` stmt coverage), `conftest.py` with `AI_PROVIDER="mock"`, `WP-06` fixed `SetupAgent` `system_prompt`, `WP-12` added SSE `is_disconnected()`.
- **P0/P1 Blockers:**
  - `CF-ASYNC-01` (**P0**): `audio_utils.py:112` executes blocking `subprocess.run(cmd, timeout=120)` inside `asyncio.create_task`, freezing the entire worker event loop.
  - `CF-SEC-02` / `CF-ASYNC-02` / `CF-ASYNC-04` (**P1**): No prod `model_validator`, `/docs` open & `str(exc)` leaked in 500s, process-local `_user_rate_limits`, ad-hoc Redis leak in `assessments/router.py`, non-recoverable `InterServiceCircuitBreaker` (`CF-RES-02`), local-disk transcription coupling (`CF-K8S-02`).

### 3.5 `live-service` (Average: `2.8 / 5` — **CONDITIONAL**)
- **Strengths:** `WP-05` fixed whiteboard auth, `WAITING` `4403` rejection, and `NameError`; `WP-08` replaced cross-service raw SQL with `internal_client.py` and added Alembic `0001`; **25/25 tests passing**.
- **Gaps:** `CF-RES-01` (**P1** waiting-room deadlock with `client-service`), `CF-ASYNC-04` (**P1** per-request `httpx.AsyncClient` in `internal_client.py`), `CF-ASYNC-02` (**P1** process-local `session_clocks`/`reaction_buffer`), `CF-TEST-01` (**P1** `53%` coverage, `community_connection_manager.py` at `17%`, no `conftest.py`), and `DBG-RV-02` (multi-worker Redis Pub/Sub unverified at runtime).

### 3.6 `client-service` (Average: `2.0 / 5` — **NO-GO (P0)**)
- **Strengths:** `WP-06` & `WP-12` fixed double `.data` unwrapping, storage preview URL, `/admin` guard, `error.tsx`/`global-error.tsx`, and `useCommunity.ts` error toasts.
- **P0/P1 Blockers:**
  - `CF-TEST` / `CF-CICD-02` (**P1**): **0 automated tests** (no Playwright, Vitest, or Jest); `tsc --noEmit` & `npm run build` unverified locally (`DBG-RV-03`).
  - `CF-RES-01` / `CF-FE-01` / `CF-FE-02` (**P1**): Waiting-room WS deadlock, silent mock fallbacks (`MOCK_INSTITUTIONS`, `COURSE_PLAYLIST_DATA`), course checkout & coupon validation unwired, unconditional Stripe test-card UI.
  - `CF-SEC-01` (**P1**): `access_token` & `refresh_token` stored in `localStorage`.

### 3.7 `nginx` (Average: `2.9 / 5` — **NO-GO (P0)**)
- **P0 Blocker:** `CF-EDGE-01` (`apps/nginx/conf.d/default.conf:78`) strips `X-Institution-ID`, breaking all browser-initiated AI Tutor, Setup Agent, and AI Assessment calls behind Nginx (`400 AI_INSTITUTION_REQUIRED`).
- **Gaps:** Missing `:443` TLS block (`CF-EDGE-02`), `$http_x_request_id` vs `$request_id` logging (`CF-OBS-03`), and missing `nginx-prometheus-exporter` (`CF-OBS-01`).

### 3.8 `Infra / K8s / Helm / CI-CD` (Average: `2.0 / 5` — **NO-GO (P0)**)
- **P0 Blockers:**
  - `CF-K8S-01`: Helm `values.yaml` enables `pgbouncer`, but `templates/` has **zero** PgBouncer manifests.
  - `CF-EDGE-01`: Helm Ingress `more_clear_input_headers` strips `X-Institution-ID` and lacks `proxy-buffering: "off"` for SSE.
  - `CF-CICD-01`: `.github/workflows/ci.yml` uses Python `3.12` (vs `3.11-slim` Dockerfiles) and lacks linting, `gitleaks`/vuln scanning, Postgres 16 Alembic validation, and `helm lint`/`kubeconform`.
- **P1 Blockers:** `uploads-pvc` `RWX` on `standard` (`CF-K8S-02`), missing pre-upgrade Alembic `Job`, `securityContext`, `NetworkPolicy` (`CF-K8S-03`), missing CD workflows & coverage gates (`CF-CICD-02`), and missing DB/Redis exporters (`CF-OBS-01`).

---

## 4. Production Launch Gate Criteria (Path to `GO`)

LearnioX should move from **NO-GO** to **GO** only when all **6 P0 Blockers** and **Runtime Verification Gates** pass:
1. **P0 Code & Config Gates:** `CF-EDGE-01` (`X-Institution-ID` preserved + SSE buffering off), `CF-ASYNC-01` (async `ffmpeg` subprocess), `CF-DB-01` (clean Postgres 16 `alembic upgrade head`), `CF-K8S-01` (PgBouncer Helm manifests + pool sizing), `CF-CICD-01` (Python 3.11 + lint + security scan + Postgres Alembic + Helm lint), and `CF-OBS-01` (`task-worker` `/metrics` + infra exporters).
2. **P1 Multi-Pod & Journey Gates:** `CF-RES-01` (waiting-room polling), `CF-FE-01..02` (mock fallbacks removed + checkout wired), `CF-ASYNC-02..04` (Redis rate-limiting/locking + pooled `internal_client`), `CF-K8S-02..03` (S3 uploads + `securityContext` + pre-upgrade Alembic `Job`), `CF-CICD-02` (CD staging/prod + Playwright `@smoke`), and `CF-SEC-01..03` (prod `model_validator` + secret rotation).
3. **Runtime Verification Gates:** `DBG-RV-01` (Postgres 16 migration), `DBG-RV-02` (multi-worker WS Redis Pub/Sub), `DBG-RV-03` (`client-service` build), and baseline k6 load test verifying PgBouncer saturation and AI/WS latency.
