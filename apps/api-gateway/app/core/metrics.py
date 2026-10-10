import time
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

GATEWAY_HTTP_REQUESTS_TOTAL = Counter(
    "learniox_gateway_requests_total",
    "Total count of HTTP requests handled by LearnioX API Gateway",
    ["service", "method", "endpoint", "status"],
)

GATEWAY_HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "learniox_gateway_request_duration_seconds",
    "Histogram of gateway proxy request latency in seconds (p50, p95, p99)",
    ["service", "method", "endpoint"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
)


class GatewayMetricsMiddleware(BaseHTTPMiddleware):
    """
    Measures request count and latency histograms with low cardinality
    for Prometheus scraping at /metrics.
    """

    def __init__(self, app, service_name: str = "api-gateway"):
        super().__init__(app)
        self.service_name = service_name

    async def dispatch(self, request: Request, call_next):
        if request.url.path in ("/metrics", "/health", "/ready", "/favicon.ico"):
            return await call_next(request)

        start_time = time.perf_counter()
        route = request.scope.get("route")
        endpoint = route.path if route else request.url.path

        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        finally:
            duration = time.perf_counter() - start_time
            GATEWAY_HTTP_REQUESTS_TOTAL.labels(
                service=self.service_name,
                method=request.method,
                endpoint=endpoint,
                status=str(status_code),
            ).inc()
            GATEWAY_HTTP_REQUEST_DURATION_SECONDS.labels(
                service=self.service_name,
                method=request.method,
                endpoint=endpoint,
            ).observe(duration)


def metrics_endpoint():
    """Prometheus-compatible plain text metrics exposition endpoint."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
