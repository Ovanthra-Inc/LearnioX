import time
from prometheus_client import Counter, Gauge, Histogram, generate_latest, CONTENT_TYPE_LATEST
from starlette.datastructures import Headers
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging_config import reset_request_id, set_request_id

EXCLUDED_METRICS_PATHS = {
    "/metrics",
    "/health",
    "/ready",
    "/favicon.ico",
    "/api/v1/health",
    "/api/v1/ready",
    "/api/v1/metrics",
    "/health/detailed",
}

HTTP_REQUESTS_TOTAL = Counter(
    "learniox_http_requests_total",
    "Total count of HTTP requests",
    ["service", "method", "endpoint", "status"],
)

HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "learniox_http_request_duration_seconds",
    "Histogram of HTTP request processing duration in seconds",
    ["service", "method", "endpoint"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
)

WORKER_TASKS_TOTAL = Counter(
    "learniox_worker_tasks_total",
    "Total background worker tasks processed",
    ["task_name", "status"],
)

WORKER_TASK_DURATION_SECONDS = Histogram(
    "learniox_worker_task_duration_seconds",
    "Background worker task execution duration in seconds",
    ["task_name"],
    buckets=(0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0, 60.0, 120.0),
)

WORKER_DLQ_TOTAL = Counter(
    "learniox_worker_dlq_total",
    "Total background worker tasks routed to the Dead-Letter Queue",
    ["task_name"],
)

WORKER_QUEUE_DEPTH = Gauge(
    "learniox_worker_queue_depth",
    "Current Redis queue depth observed by task-worker",
    ["queue"],
)

PAYMENT_WEBHOOKS_TOTAL = Counter(
    "learniox_payment_webhooks_total",
    "Total payment webhook events processed by provider and status",
    ["provider", "status"],
)

DB_POOL_CHECKED_OUT = Gauge(
    "learniox_db_pool_checked_out",
    "Checked out SQLAlchemy async engine connections",
    ["service"],
)


class PrometheusMetricsMiddleware:
    def __init__(self, app: ASGIApp, service_name: str = "server-service") -> None:
        self.app = app
        self.service_name = service_name

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("path") in EXCLUDED_METRICS_PATHS:
            await self.app(scope, receive, send)
            return

        req_headers = Headers(scope=scope)
        state = scope.get("state") or {}
        rid = req_headers.get("x-request-id") or state.get("request_id")
        rid_token = set_request_id(rid)
        start_time = time.perf_counter()
        status_code = 500

        async def send_capture(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_capture)
        finally:
            reset_request_id(rid_token)
            duration = time.perf_counter() - start_time
            route = scope.get("route")
            endpoint = route.path if route else "__unmatched__"
            method = scope.get("method", "-")
            # Low-cardinality sanitized labels only: NO tokens, emails, or payloads
            HTTP_REQUESTS_TOTAL.labels(
                service=self.service_name,
                method=method,
                endpoint=endpoint,
                status=str(status_code),
            ).inc()
            HTTP_REQUEST_DURATION_SECONDS.labels(
                service=self.service_name,
                method=method,
                endpoint=endpoint,
            ).observe(duration)


def metrics_endpoint():
    """Prometheus-compatible plain text metrics exposition endpoint."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
