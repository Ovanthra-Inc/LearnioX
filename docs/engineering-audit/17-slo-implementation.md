# LearnioX SRE, SLI/SLO & Error Budget Architecture

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal Site Reliability Engineer (SRE)  
**Skill Applied:** `slo-implementation` (`.agents/skills/slo-implementation/SKILL.md`)  
**Scope:** End-to-end reliability architecture, SLI/SLO catalogue, error budgets, multi-window burn-rate alerting, RPO/RTO, and operational readiness across `api-gateway`, `server-service`, `task-worker`, `ai-service`, `live-service`, `client-service`, PostgreSQL, PgBouncer, and Redis.

> [!IMPORTANT]
> **Proposed Targets vs. Measured Performance:** No uptime, latency, or traffic figures are fabricated. All SLO targets, error budgets, and RPO/RTO values below are **proposed engineering targets subject to stakeholder approval**, not measured production baselines.

---

## 1. Existing Telemetry & Observability Inventory

| Layer | Currently Instrumented (Verified in Source) | Missing Instrumentation for Complete SLOs |
| :--- | :--- | :--- |
| **`api-gateway`** | `learniox_gateway_requests_total` (`service`, `target_service`, `method`, `endpoint`, `status`), `learniox_gateway_request_duration_seconds` (`0.005..10.0s`) | Circuit breaker state gauge (`learniox_gateway_breaker_state{target_service}`), Redis vs in-memory rate-limiter fallback counter |
| **`server-service`** | `learniox_http_requests_total`, `learniox_http_request_duration_seconds` (`0.005..10.0s`) | Payment webhook outcome counter (`learniox_payment_webhooks_total`), SQLAlchemy pool saturation gauge (`checked_out` / `overflow`) |
| **`task-worker`** | Structured JSON logs + OTel `task-worker` spans (`WP-10`) | **No Prometheus exporter** (`learniox_worker_tasks_total`, `learniox_worker_task_duration_seconds`, `learniox_worker_dlq_total`, queue depth gauge) |
| **`ai-service`** | `learniox_ai_requests_total`, `learniox_ai_request_duration_seconds` (`0.01..60.0s`), `learniox_ai_assessments_generated_total` | `learniox_ai_ttft_seconds` (Time To First Token), `learniox_ai_provider_requests_total{provider,status}` |
| **`live-service`** | `learniox_live_requests_total`, `learniox_live_request_duration_seconds`, `learniox_live_active_websockets_count` | `learniox_live_ws_handshakes_total{code}`, `learniox_live_ws_disconnects_total{code}`, Redis Pub/Sub lag histogram |
| **Infra & Edge** | Nginx JSON access logs (`request_time`, `status`), OTel (Azure Monitor / OTLP) | `postgres_exporter`, `pgbouncer_exporter`, `redis_exporter`, `nginx-prometheus-exporter`, frontend RUM (Web Vitals) |

---

## 2. Service-Wise SLI & Proposed SLO Catalogue (28-Day Rolling Window)

Targets are **intentionally differentiated** by workload characteristics (edge routing vs. transactional commerce vs. high-latency LLM inference):

| Service | SLI Dimension | Measurement Formula (PromQL / Source) | Proposed SLO (28d) | Error Budget (28d) | Telemetry Status |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **`api-gateway`** | Edge Availability | `sum(rate(learniox_gateway_requests_total{status!~"5.."}[28d])) / sum(rate(learniox_gateway_requests_total[28d]))` | **99.95%** | **20.16 min** (0.05%) | **Available** |
| **`api-gateway`** | Gateway Overhead Latency | Proxy overhead / fast-path routes (`le="0.25"`) | **95% ≤ 250ms** | 5% | **Available** |
| **`server-service`** | Core API Availability | `sum(rate(learniox_http_requests_total{status!~"5.."}[28d])) / sum(rate(learniox_http_requests_total[28d]))` | **99.9%** | **40.32 min** (0.1%) | **Available** |
| **`server-service`** | Core API Latency | `sum(rate(learniox_http_request_duration_seconds_bucket{le="0.5"}[28d])) / sum(rate(learniox_http_request_duration_seconds_count[28d]))` | **95% ≤ 500ms** | 5% | **Available** |
| **`live-service`** | Classroom API & WS Availability | `sum(rate(learniox_live_requests_total{status!~"5.."}[28d])) / sum(rate(learniox_live_requests_total[28d]))` + WS handshake success | **99.9%** | **40.32 min** (0.1%) | **Partial** (add WS handshake counter) |
| **`live-service`** | Classroom Join / REST Latency | `learniox_live_request_duration_seconds_bucket{le="0.25"}` | **95% ≤ 250ms** | 5% | **Available** |
| **`ai-service`** | AI Availability | `sum(rate(learniox_ai_requests_total{status!~"5.."}[28d])) / sum(rate(learniox_ai_requests_total[28d]))` | **99.5%** | **3.36 hrs** (0.5%) | **Available** |
| **`ai-service`** | AI Tutor TTFT / Gen Latency | Tutor TTFT (`le="2.0"`) & Assessment Gen (`le="10.0"`) | **95% ≤ 2s TTFT / ≤ 10s Gen** | 5% | **Needs TTFT metric** (`request_duration` available) |
| **`task-worker`** | Job Completion & Queue Age | `successful_tasks / total_enqueued_tasks` (non-DLQ) | **99.5%** | 0.5% | **Needs worker metrics** |

---

## 3. Critical User Journey Reliability Matrix

| User Journey | Dependencies | Primary SLIs | Proposed SLO (28d) | Ownership |
| :--- | :--- | :--- | :---: | :--- |
| **Auth (Login, Refresh, OAuth)** | `nginx`, `api-gateway`, `server-service`, Postgres, Redis | Availability (`status!~"5.."` on `/api/v1/auth/*`), Latency (`≤ 300ms`) | **99.95%** avail, **p95 ≤ 300ms** | Identity / Backend |
| **Course Learning & Video Playback** | `nginx`, `api-gateway`, `server-service`, Storage/S3, Postgres | Course/preview `2xx/3xx/4xx` vs `5xx` rate, preview TTFB (`≤ 500ms`) | **99.9%** avail, **p95 ≤ 500ms** | Learning Platform |
| **Payments, Webhooks & Entitlements** | `server-service`, Postgres, Redis lock, Razorpay/Stripe | Webhook reconciliation success (`status=200` / no `500`), zero duplicate/dropped grants | **99.95%** correctness, **p95 ≤ 1s** | Commerce Team |
| **Live Classroom & Community WS** | `nginx`, `live-service`, `server-service` (`/internal/*`), Redis Pub/Sub | Join-ticket success, WS handshake success (excl. `4401`/`4403`), message fanout | **99.9%** avail, **p95 ≤ 250ms** | Realtime Team |
| **AI Tutor SSE & Assessments** | `nginx`, `api-gateway`, `ai-service`, `server-service`, Azure/Gemini | Stream start success (`status=200`), TTFT (`≤ 2.0s`), Assessment completion (`≤ 15.0s`) | **99.5%** avail, **p95 ≤ 2s TTFT** | AI Platform |
| **Video HLS Transcode & Emails** | `server-service`, `task-worker`, Redis (`noeviction`), `ffmpeg`, SMTP | Task success rate (without DLQ), queue wait-to-start latency (`≤ 60s`) | **99.5%** within 60s | Async / Infra |

---

## 4. Error Budget Policy

| Remaining 28-Day Error Budget | Engineering & Release Action |
| :--- | :--- |
| **> 50%** | Normal feature velocity; standard PR gates and automated staging → production promotion. |
| **25% – 50%** | Elevated review: require canary/soak verification in staging; defer high-risk schema or infra changes. |
| **10% – 25%** | Change freeze on non-critical features for the affected service; prioritize reliability/bug-fix PRs. |
| **≤ 0% (Exhausted)** | **Hard feature freeze** on the affected service until postmortem action items restore budget burn below 1×; only P0 security/reliability fixes allowed. |

---

## 5. Multi-Window, Multi-Burn-Rate Alerting Strategy

Using Google SRE multi-window burn-rate alerts (for a 28-day window, e.g., `99.9%` SLO where `error_budget = 0.001`):

| Alert Tier | Burn Rate | Short / Long Windows | Budget Consumed | Action & Routing |
| :--- | :---: | :---: | :---: | :--- |
| **Page (P0/P1)** | **14.4×** | `5m` AND `1h` | 2% in 1 hr | Immediate PagerDuty/Slack page; trigger incident response & rollback evaluation. |
| **Page (P1)** | **6×** | `30m` AND `6h` | 5% in 6 hrs | Urgent page during on-call; investigate dependency degradation (Redis/PgBouncer/LLM). |
| **Ticket (P2)** | **3×** | `2h` AND `24h` | 10% in 1 day | Create high-priority ticket; investigate slow burn before budget exhaustion. |
| **Ticket (P3)** | **1×** | `6h` AND `72h` | 10% in 3 days | Engineering backlog review during weekly reliability sync. |

**Key Saturation & Infrastructure Alerts (Non-SLO Leading Indicators):**
- PostgreSQL / PgBouncer active client connections `> 80%` of `max_client_conn` or waiting clients `> 0` for `2m`.
- Redis memory usage `> 80%` (critical because queue Redis uses `noeviction`—writes fail at 100%).
- `task-worker` DLQ (`learniox:tasks:dead_letter`) length `> 0` or queue depth growing monotonically for `5m`.
- `/ready` probe returning `503` on any pod for `> 1m`.

---

## 6. Proposed RPO, RTO, Severity & Runbook Framework

*(Proposed targets subject to stakeholder approval.)*

| Data / Service Tier | Proposed RPO | Proposed RTO | Recovery Mechanism |
| :--- | :---: | :---: | :--- |
| **PostgreSQL (Auth, Commerce, Enrollments)** | **≤ 5 minutes** (PITR WAL archiving) | **≤ 30 minutes** | Managed Postgres PITR / automated snapshot restore + quarterly restore drill. |
| **Uploaded Media & Certificates (S3 / PVC)** | **≤ 1 hour** (cross-zone replication / versioning) | **≤ 1 hour** | Object versioning + bucket replication. |
| **Redis (Cache, Sessions, Task Queue)** | **≤ 15 minutes** (AOF/RDB) for queue; **0** (ephemeral) for cache | **≤ 15 minutes** | Managed Redis Multi-AZ failover; caches repopulate on miss. |

### Incident Severity & Runbooks
- **SEV-1 (Critical):** Auth outage, payment webhook failure (`500` spike), DB/PgBouncer down, or cross-tenant data leak (`15m` response, immediate rollback/failover).
- **SEV-2 (High):** AI service outage, Live WS outage, or `task-worker` queue stall (`30m` response, circuit-break or scale workers).
- **SEV-3 (Medium):** Single non-critical endpoint 5xx burn or elevated latency (`4h` response).
- **Required Runbooks:** (1) `helm rollback` + `alembic` forward-fix verification, (2) PgBouncer pool saturation mitigation, (3) Redis `noeviction` memory pressure / DLQ replay, (4) AI provider failover (`azure` ↔ `gemini`).

---

## 7. Dashboard Requirements & Capacity Planning Methodology

1. **4 Required Grafana / Azure Monitor Dashboards:**
   - **Golden Signals & SLO Overview:** 28d availability, error budget remaining, burn-rate gauges, and p50/p95/p99 latency per service (`server`, `gateway`, `ai`, `live`).
   - **Data & Queue Saturation:** PgBouncer `cl_active`/`sv_active`, Postgres locks/slow queries, Redis memory/clients, `task-worker` queue depth & DLQ count.
   - **Realtime & AI Health:** `learniox_live_active_websockets_count`, WS handshake/close codes, AI TTFT, provider error rates.
   - **Deployment Correlation:** Annotate dashboards with `sha-*` deployment markers and `5xx` deltas.
2. **Capacity Planning Methodology:** Combine `tests/stress-test/k6-load-test.js` synthetic load tests with Prometheus working-set memory, CPU throttling, and PgBouncer connection saturation curves to size HPA `minReplicas`/`maxReplicas` and DB pool limits empirically.

---

## 8. Operational Readiness & Prioritized SRE Backlog

| Priority | Item | Action |
| :---: | :--- | :--- |
| **P0** | Add `task-worker` Prometheus metrics + `/metrics` endpoint | Export `learniox_worker_tasks_total`, duration, queue depth, and DLQ length. |
| **P0** | Deploy `postgres_exporter`, `pgbouncer_exporter`, and `redis_exporter` | Enable DB connection, lock, and Redis `noeviction` memory saturation alerting. |
| **P1** | Add Prometheus recording rules & multi-window burn-rate alerts | Implement `5m/1h` (14.4×) and `30m/6h` (6×) Alertmanager rules. |
| **P1** | Instrument AI TTFT (`learniox_ai_ttft_seconds`) & WS handshake/close counters | Close telemetry blind spots on `ai-service` SSE and `live-service` WebSockets. |
| **P1** | Instrument payment webhook & SQLAlchemy pool saturation metrics | Track `learniox_payment_webhooks_total` and `learniox_db_pool_checked_out`. |
| **P2** | Establish quarterly `pg_restore` drill & SEV-1/SEV-2 runbooks | Verify proposed RPO (≤ 5m) and RTO (≤ 30m) empirically. |
| **P2** | Enforce Error Budget Policy in release process | Link remaining error budget to staging/prod release gates. |
