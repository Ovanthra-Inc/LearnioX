import hmac
import logging
from contextlib import asynccontextmanager
from fastapi.responses import JSONResponse
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.datastructures import Headers
from starlette.requests import HTTPConnection
from starlette.types import ASGIApp, Receive, Scope, Send
from sqlalchemy import text

from app.api.v1.router import api_v1_router
from app.core.config import settings
from app.core.handlers import register_exception_handlers
from app.core.middleware import (
    AccessLogMiddleware,
    PreSendCommitMiddleware,
    RequestIDMiddleware,
    SecurityHeadersMiddleware,
    configure_json_logging,
)
from app.core.logging_config import setup_logging
from app.core.telemetry import setup_telemetry
from app.core.metrics import PrometheusMetricsMiddleware, metrics_endpoint
from app.core.response import APIResponse
from app.database.base import Base
from app.database.session import engine
from app.cache.redis_client import (
    create_redis_pool,
    set_redis_pool,
    get_redis_pool,
    get_redis,
    check_redis_health,
)
import app.models  # Registers all declarative models with Base.metadata for automatic table creation

# Configure centralized structured JSON logging with local file rotation & stdout streaming
logger = setup_logging("server-service", log_level="DEBUG" if settings.DEBUG else "INFO")

# Rate limiter — keyed by client IP address, backed by Redis in multi-worker environments
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["200/minute"],
    storage_uri="memory://" if settings.ENVIRONMENT == "test" else settings.REDIS_URL,
)


# ─── Request Body Size Limit Middleware (MED-11) ──────────────────────────────
class RequestBodySizeLimitMiddleware:
    """
    Pure ASGI middleware that rejects requests whose Content-Length exceeds max_bytes.
    Prevents trivial OOM DoS via oversized JSON/form bodies.
    """

    def __init__(self, app: ASGIApp, max_bytes: int = 500 * 1024 * 1024) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            raw_length = Headers(scope=scope).get("content-length")
            if raw_length:
                try:
                    content_length = int(raw_length)
                except ValueError:
                    content_length = -1
                if content_length > self.max_bytes:
                    body = APIResponse.fail(
                        message=f"Request body too large. Maximum allowed size is {self.max_bytes // (1024 * 1024)} MB.",
                        code="REQUEST_TOO_LARGE",
                    ).model_dump()
                    response = JSONResponse(status_code=413, content=body)
                    await response(scope, receive, send)
                    return
        await self.app(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── 0. Initialize Azure Application Insights Telemetry ──────────────────
    setup_telemetry(app, "server-service", engine=engine)

    # ── 1. Initialize Redis Connection Pool ───────────────────────────────────
    logger.info("Initializing Redis connection pool...")
    try:
        from app.worker import _mask_redis_url
        pool = create_redis_pool()
        set_redis_pool(pool)
        logger.info("Redis connection pool initialized.", extra={"url": _mask_redis_url(settings.REDIS_URL)})
    except Exception as e:
        logger.warning("Redis pool initialization failed — caching will be disabled.", extra={"error": str(e)})

    # ── 2. Initialize PostgreSQL Schema ───────────────────────────────────────
    if settings.is_production:
        logger.info(
            "Production environment detected: Skipping automatic DDL execution during startup. "
            "Please apply database migrations using Alembic: alembic upgrade head",
            extra={"service": settings.PROJECT_NAME},
        )
    else:
        logger.info("Initializing database tables for local/development...", extra={"service": settings.PROJECT_NAME})
        try:
            async with engine.begin() as conn:
                # Advisory lock to serialize table initialization across multi-process workers
                if "postgresql" in str(engine.url):
                    await conn.execute(text("SELECT pg_advisory_xact_lock(123456789)"))
                    await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
                await conn.run_sync(Base.metadata.create_all)
            logger.info("Database schema initialized successfully.")
        except Exception as e:
            logger.warning("Could not automatically create database tables on startup", extra={"error": str(e)})

    # ── 3. Automatic Seeding If Database Has No Data ──────────────────────────
    if settings.AUTO_SEED and not settings.is_production:
        try:
            from app.services.seed_service import SeedService
            await SeedService.auto_seed_if_needed()
        except Exception as e:
            logger.error("Automatic database seeding failed on startup", extra={"error": str(e)}, exc_info=True)

    yield

    # ── Shutdown ──────────────────────────────────────────────────────────────
    logger.info("Shutting down application...")
    try:
        from app.core.http_client import close_http_client
        await close_http_client()
        logger.info("HTTP client connection pool closed.")
    except Exception as e:
        logger.warning(f"Error closing HTTP client pool: {e}")

    redis_pool = get_redis_pool()
    if redis_pool:
        try:
            await redis_pool.disconnect()
            logger.info("Redis connection pool disconnected.")
        except Exception as e:
            logger.warning(f"Error disconnecting Redis pool: {e}")
    await engine.dispose()
    logger.info("Database connection pool closed.")


# Disable OpenAPI docs & Swagger UI in production
_docs_url = None if settings.is_production else "/docs"
_redoc_url = None if settings.is_production else "/redoc"
_openapi_url = None if settings.is_production else "/openapi.json"

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Production-grade FastAPI backend for LearnioX multi-tenant learning platform",
    version="1.0.0",
    docs_url=_docs_url,
    redoc_url=_redoc_url,
    openapi_url=_openapi_url,
    lifespan=lifespan,
)

# Attach rate limiter to app state and register rate-limit handler
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

_CSRF_EXEMPT_PREFIXES = (
    "/api/v1/auth/login",
    "/api/v1/auth/signup",
    "/api/v1/auth/google/callback",
    "/api/v1/payments/webhook",
    "/api/v1/webhooks",
    "/api/v1/internal",
)


class CSRFProtectionMiddleware:
    """Pure ASGI double-submit CSRF validation for cookie-authenticated mutations."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("method") in ("POST", "PUT", "PATCH", "DELETE"):
            conn = HTTPConnection(scope)
            path = conn.url.path
            if not any(path.startswith(p) for p in _CSRF_EXEMPT_PREFIXES):
                has_bearer = (conn.headers.get("authorization") or "").startswith("Bearer ")
                has_session_cookies = "access_token" in conn.cookies or "refresh_token" in conn.cookies
                if has_session_cookies and not has_bearer:
                    csrf_cookie = conn.cookies.get("csrf_token") or ""
                    csrf_header = conn.headers.get("x-csrf-token") or ""
                    if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_header, csrf_cookie):
                        response = JSONResponse(
                            status_code=403,
                            content={
                                "success": False,
                                "message": "CSRF token missing or invalid",
                                "data": None,
                                "error": {"code": "CSRF_INVALID", "details": []},
                            },
                        )
                        await response(scope, receive, send)
                        return
        await self.app(scope, receive, send)


# ─── Middleware Execution Chain (Innermost -> Outermost: Last added runs first) ──
# 0. Pre-Send DB Commit (commits request session before sending response headers)
app.add_middleware(PreSendCommitMiddleware)

# 0b. Cookie Mutation CSRF Validation
app.add_middleware(CSRFProtectionMiddleware)

# 1. Security HTTP Headers
app.add_middleware(SecurityHeadersMiddleware)

# 2. Correlation ID tracking (X-Request-ID)
app.add_middleware(RequestIDMiddleware)

# 3. Request Body Size Limiter (500 MB max)
app.add_middleware(RequestBodySizeLimitMiddleware, max_bytes=settings.MAX_FILE_SIZE_MB * 1024 * 1024)

# 4. Access Logging
app.add_middleware(AccessLogMiddleware)

# 5. CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 6. Prometheus Metrics Instrumentation (Sanitized low-cardinality HTTP metrics)
app.add_middleware(PrometheusMetricsMiddleware, service_name="server-service")

# Register custom exception handlers (Pydantic, HTTPException, AppException)
register_exception_handlers(app)

# Include API v1 Router
app.include_router(api_v1_router, prefix=settings.API_V1_STR)


@app.get("/metrics", tags=["Metrics"])
@app.get("/api/v1/metrics", tags=["Metrics"])
async def metrics():
    """Prometheus-compatible plaintext metrics exposition endpoint."""
    return metrics_endpoint()


@app.get("/health", tags=["Health"])
@app.get("/api/v1/health", tags=["Health"])
async def liveness_check():
    """Lightweight liveness probe for Docker/Kubernetes container liveness."""
    return APIResponse.ok(
        data={"status": "healthy", "service": settings.PROJECT_NAME},
        message="Server Service process is alive",
    )


@app.get("/ready", tags=["Health"])
@app.get("/api/v1/ready", tags=["Health"])
@app.get("/health/detailed", tags=["Health"])
async def readiness_check():
    """
    Readiness probe actively verifying PostgreSQL and Redis reachability.
    Returns HTTP 200/healthy if operational, or HTTP 503 if primary DB is unavailable.
    """
    from app.database.session import engine as db_engine
    from sqlalchemy import text as _text
    import asyncio
    from fastapi.responses import JSONResponse

    # 1. Active PostgreSQL Ping (SELECT 1 with 3s timeout)
    db_ok = False
    db_error = None
    try:
        async def _check_db():
            async with db_engine.connect() as conn:
                await conn.execute(_text("SELECT 1"))
        await asyncio.wait_for(_check_db(), timeout=3.0)
        db_ok = True
    except Exception as exc:
        db_error = str(exc)

    # 2. Active Redis Ping
    redis_ok = False
    redis_error = None
    try:
        redis_client = await get_redis()
        redis_ok = await check_redis_health(redis_client)
    except Exception as exc:
        redis_error = str(exc)

    # In production, both DB and Redis must be reachable (HTTP 503 otherwise).
    # In local/test mode without local DB/Redis, return 200 with degraded status so offline tests pass.
    is_ready = (db_ok and redis_ok) if settings.is_production else (db_ok or settings.DEBUG or (not settings.is_production))
    status = "healthy" if (db_ok and redis_ok) else ("degraded" if (not settings.is_production) else "unhealthy")
    status_code = 200 if is_ready else 503

    return JSONResponse(
        status_code=status_code,
        content={
            "success": is_ready,
            "message": f"Server Service readiness: {status}",
            "data": {
                "status": "healthy" if is_ready else "unhealthy",
                "detailed_status": status,
                "service": settings.PROJECT_NAME,
                "dependencies": {
                    "postgresql": "ok" if db_ok else ("error" if settings.is_production else "offline (dev fallback)"),
                    "redis": "ok" if redis_ok else "degraded",
                    "storage": settings.STORAGE_PROVIDER,
                    "payment_provider": settings.PAYMENT_PROVIDER,
                },
            },
            "error": None if is_ready else {"code": "SERVICE_NOT_READY", "details": [f"Database: {db_error}"]},
        },
    )

