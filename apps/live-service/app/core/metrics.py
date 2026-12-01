import time
from prometheus_client import Counter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.logging_config import reset_request_id, set_request_id

EXCLUDED_METRICS_PATHS = {
    "/metrics",
    "/health",
    "/ready",
    "/favicon.ico",
    "/api/v1/live/health",
    "/api/v1/live/ready",
    "/api/v1/live/metrics",
}

LIVE_HTTP_REQUESTS_TOTAL = Counter(
    "learniox_live_requests_total",
    "Total count of HTTP requests handled by LearnioX Live Classroom Service",
    ["service", "method", "endpoint", "status"],
)

LIVE_HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "learniox_live_request_duration_seconds",
    "Histogram of live classroom HTTP request latency in seconds (p50, p95, p99)",
    ["service", "method", "endpoint"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
)

LIVE_ACTIVE_WEBSOCKETS = Gauge(
    "learniox_live_active_websockets_count",
    "Number of currently active WebSocket connections in live classroom & community",
)

LIVE_WS_HANDSHAKES_TOTAL = Counter(
    "learniox_live_ws_handshakes_total",
    "Total live/community WebSocket handshake outcomes by close/accept code",
    ["hub", "code"],
)

LIVE_WS_DISCONNECTS_TOTAL = Counter(
    "learniox_live_ws_disconnects_total",
    "Total live/community WebSocket disconnects by close code",
    ["hub", "code"],
)


class LiveMetricsMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, service_name: str = "live-service"):
        super().__init__(app)
        self.service_name = service_name

    async def dispatch(self, request: Request, call_next):
        if request.url.path in EXCLUDED_METRICS_PATHS:
            return await call_next(request)

        rid = request.headers.get("x-request-id") or getattr(request.state, "request_id", None)
        rid_token = set_request_id(rid)
        start_time = time.perf_counter()
        route = request.scope.get("route")
        endpoint = route.path if route else "__unmatched__"

        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        finally:
            reset_request_id(rid_token)
            duration = time.perf_counter() - start_time
            LIVE_HTTP_REQUESTS_TOTAL.labels(
                service=self.service_name,
                method=request.method,
                endpoint=endpoint,
                status=str(status_code),
            ).inc()
            LIVE_HTTP_REQUEST_DURATION_SECONDS.labels(
                service=self.service_name,
                method=request.method,
                endpoint=endpoint,
            ).observe(duration)


def metrics_endpoint():
    """Prometheus-compatible plaintext metrics exposition endpoint."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
