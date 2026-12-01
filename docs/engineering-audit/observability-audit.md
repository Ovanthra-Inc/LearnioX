# LearnioX — End-to-End Observability & Distributed Tracing Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only Observability, Tracing, Metrics & Logging Audit  
**Methodology:** `distributed-tracing` (`.agents/skills/distributed-tracing/SKILL.md`)

---

## 1. Current State & Correlation Gaps

- **OpenTelemetry Lock-In & Sampling:** All 4 Python services (`app/core/telemetry.py`) use `configure_azure_monitor()` and no-op when `APPLICATIONINSIGHTS_CONNECTION_STRING` is unset. No vendor-neutral `OTLPSpanExporter`, no `sampling_ratio`, and no `excluded_urls` on `FastAPIInstrumentor`.
- **Broken Log-to-Trace & `ContextVar` Correlation:** `LearnioxJsonFormatter` (`logging_config.py:25-54`) has no `ContextVar` for `request_id` and does not inject `trace_id`/`span_id` (`LoggingInstrumentor` is absent). `server-service/app/main.py:78` and `worker.py:50` log `settings.REDIS_URL` verbatim.
- **Broken Cross-Service & Worker Propagation:**
  - `client-service/src/lib/api/client.ts` injects no `X-Request-ID` or `traceparent`.
  - `nginx.conf:28` logs `$http_x_request_id` (empty if client omits) instead of `$request_id`.
  - `api-gateway` `CORSMiddleware` omits `traceparent`/`tracestate` in `allow_headers`.
  - `server-service/app/services/assessment_service.py` (4 `client.post` calls) and `ai-service/app/middleware/auth.py:123-126` do not forward `X-Request-ID`.
  - `task-worker` (`worker.py`) never calls `setup_telemetry()`, and `TaskEnvelope` (`task_queue.py:42-83`) carries no `traceparent` or `request_id`.
- **Prometheus High-Cardinality & Dead/Missing Metrics:**
  - All 4 `metrics.py` files fall back to raw `request.url.path` on unmatched routes (`route.path if route else request.url.path`), risking unbounded cardinality.
  - `api-gateway` catch-all `/{path:path}` (`proxy.py:103`) collapses all proxied routes with no `target_service` label.
  - Dead metrics: `learniox_ai_assessments_generated_total` (`ai-service`) and `learniox_live_active_websockets_count` (`live-service`).
  - Missing metrics: DB pool (`checkedout`, `overflow`), Redis queue/DLQ depth, `CircuitBreaker` state/trips, AI provider latency/token usage, SSE TTFT/cancellations, WS message counters, and dependency readiness gauges.

## 2. Recommended Target Architecture & SLOs

- **Vendor-Neutral Pipeline:** Retain `FastAPIInstrumentor`, `HTTPXClientInstrumentor`, `SQLAlchemyInstrumentor`, `RedisInstrumentor`, and `prometheus-client`; add `OTLPSpanExporter` + `ParentBased(TraceIdRatioBased(0.05))`, `ContextVar` `request_id` + `trace_id`/`span_id` in JSON logs, `traceparent` propagation in `TaskEnvelope`, and domain metrics for DB pools, Redis queues, Circuit Breakers, AI tokens, and WebSockets.
- **Proposed 30-Day SLOs:**
  - `api-gateway` / `server-service`: `99.9%` non-5xx availability, P95 `< 300ms`.
  - `auth`: `99.95%` availability, P95 `< 250ms`.
  - `live-service` WS: `99.9%` handshake success, P95 broadcast `< 150ms`.
  - `ai-service`: `99.0%` non-fallback rate, SSE TTFT P95 `< 2.5s`.
  - `task-worker`: `99.5%` completion (non-DLQ), P95 queue wait `< 10s`.
