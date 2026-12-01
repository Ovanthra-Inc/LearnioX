import time
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.logging_config import reset_request_id, set_request_id

EXCLUDED_METRICS_PATHS = {
    "/metrics",
    "/health",
    "/ready",
    "/favicon.ico",
    "/api/v1/ai/health",
    "/api/v1/ai/ready",
    "/api/v1/ai/metrics",
}

AI_HTTP_REQUESTS_TOTAL = Counter(
    "learniox_ai_requests_total",
    "Total count of HTTP requests handled by LearnioX AI Microservice",
    ["service", "method", "endpoint", "status"],
)

AI_HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "learniox_ai_request_duration_seconds",
    "Histogram of AI request processing and LLM generation latency in seconds (p50, p95, p99)",
    ["service", "method", "endpoint"],
    buckets=(0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0),
)

AI_ASSESSMENTS_GENERATED_TOTAL = Counter(
    "learniox_ai_assessments_generated_total",
    "Total count of auto-generated assessment items across 14 types",
    ["type", "difficulty"],
)

AI_TTFT_SECONDS = Histogram(
    "learniox_ai_ttft_seconds",
    "Time to first SSE token for AI tutor responses in seconds",
    ["provider"],
    buckets=(0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0),
)

AI_PROVIDER_REQUESTS_TOTAL = Counter(
    "learniox_ai_provider_requests_total",
    "Total upstream AI provider requests by provider and status",
    ["provider", "status"],
)


class AIMetricsMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, service_name: str = "ai-service"):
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
            AI_HTTP_REQUESTS_TOTAL.labels(
                service=self.service_name,
                method=request.method,
                endpoint=endpoint,
                status=str(status_code),
            ).inc()
            AI_HTTP_REQUEST_DURATION_SECONDS.labels(
                service=self.service_name,
                method=request.method,
                endpoint=endpoint,
            ).observe(duration)


def metrics_endpoint():
    """Prometheus-compatible plaintext metrics exposition endpoint."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
