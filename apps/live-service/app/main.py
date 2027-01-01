import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.asyncio import ConnectionPool

from app.api.v1.router import api_v1_router
from app.core.config import settings
from app.core.logging_config import setup_logging
from app.core.telemetry import setup_telemetry
from app.core.metrics import LiveMetricsMiddleware, metrics_endpoint
from app.database.base import Base
from app.database.session import engine
from app.ws.connection_manager import ws_manager

logger = setup_logging("live-service", log_level="DEBUG" if settings.DEBUG else "INFO")


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_telemetry(app, "live-service", engine=engine)
    logger.info("Initializing LearnioX Live Classroom Service...")
    logger.info(f"Environment: {settings.ENVIRONMENT} | Port: {settings.PORT} | Media Provider: {settings.MEDIA_PROVIDER}")

    # 1. Initialize PostgreSQL database tables
    if settings.ENVIRONMENT != "production":
        try:
            async with engine.begin() as conn:
                from sqlalchemy import text
                if "postgresql" in str(engine.url):
                    await conn.execute(text("SELECT pg_advisory_xact_lock(987654321)"))
                await conn.run_sync(Base.metadata.create_all)
            logger.info("Live Classroom database tables verified/created successfully.")
        except Exception as e:
            logger.error(f"Failed to initialize database tables: {e}")
    else:
        logger.info("Production mode detected: skipping automatic DDL table creation. Managed via versioned migrations.")

    # 2. Initialize Redis connection pool for WebSocket Pub/Sub
    try:
        redis_pool = ConnectionPool.from_url(
            settings.REDIS_URL,
            db=settings.REDIS_DB,
            decode_responses=True,
            max_connections=50,
        )
        ws_manager.initialize_redis(redis_pool)
        from app.ws.community_connection_manager import community_ws_manager
        community_ws_manager.initialize_redis(redis_pool)
        logger.info("Redis Pub/Sub Connection Pool initialized for live-service and community hub.")
    except Exception as e:
        logger.warning(f"Could not connect to Redis: {e}. Running with in-memory fallback.")

    yield

    logger.info("Shutting down LearnioX Live Classroom Service...")
    await ws_manager.shutdown()
    from app.ws.community_connection_manager import community_ws_manager
    await community_ws_manager.shutdown()
    if ws_manager.redis_pool:
        await ws_manager.redis_pool.disconnect()
    from app.services.internal_client import close_internal_http_client
    from app.services.media_provider import close_livekit_http_client
    await close_internal_http_client()
    await close_livekit_http_client()
    await engine.dispose()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version="1.0.0",
    description="LearnioX Live Virtual Classroom, WebSockets signaling, and attendance service",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url=None,
    lifespan=lifespan,
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(LiveMetricsMiddleware, service_name="live-service")


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id", "live-req")
    logger.info(f"[{request_id}] {request.method} {request.url.path}")
    response = await call_next(request)
    response.headers["x-request-id"] = request_id
    return response


# Unified HTTPException & Validation Handlers
@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    detail = exc.detail
    if isinstance(detail, dict) and "success" in detail:
        return JSONResponse(status_code=exc.status_code, content=detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "message": str(detail),
            "data": None,
            "error": {"code": f"HTTP_{exc.status_code}", "details": [str(detail)]},
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "message": "Validation failed",
            "data": None,
            "error": {
                "code": "VALIDATION_ERROR",
                "details": [str(err.get("msg", err)) for err in exc.errors()],
            },
        },
    )


# Global Exception Handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled error in live-service: {str(exc)}", exc_info=True)
    is_prod = settings.ENVIRONMENT.lower() == "production"
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "An internal error occurred in Live Classroom service.",
            "data": None,
            "error": {"code": "INTERNAL_SERVER_ERROR", "details": [] if is_prod else [str(exc)]},
        },
    )


# Health check endpoints
@app.get("/health", tags=["Health"])
@app.get("/api/v1/live/health", tags=["Health"])
async def live_health():
    """Liveness probe: verifies ASGI process is operational."""
    return {
        "success": True,
        "message": "Live Classroom service process is alive",
        "data": {
            "status": "healthy",
            "service": "live-service",
            "media_provider": settings.MEDIA_PROVIDER,
            "environment": settings.ENVIRONMENT,
        },
        "error": None,
    }


@app.get("/ready", tags=["Health"])
@app.get("/api/v1/live/ready", tags=["Health"])
async def live_readiness():
    """Readiness probe: validates PostgreSQL and Redis Pub/Sub reachability."""
    from sqlalchemy import text as _text
    import asyncio
    from redis.asyncio import Redis

    db_ok = False
    db_err = None
    try:
        async def _check_db():
            async with engine.connect() as conn:
                await conn.execute(_text("SELECT 1"))
        await asyncio.wait_for(_check_db(), timeout=3.0)
        db_ok = True
    except Exception as exc:
        db_err = str(exc)

    redis_ok = False
    redis_err = None
    r = None
    try:
        if ws_manager.redis_pool:
            r = Redis(connection_pool=ws_manager.redis_pool)
            redis_ok = bool(await asyncio.wait_for(r.ping(), timeout=2.0))
    except Exception as exc:
        redis_err = str(exc)
    finally:
        if r is not None:
            try:
                await r.aclose()
            except Exception:
                pass

    is_prod = settings.ENVIRONMENT.lower() == "production"
    is_ready = (db_ok and redis_ok) if is_prod else (db_ok or settings.DEBUG or not is_prod)
    status_code = 200 if is_ready else 503

    return JSONResponse(
        status_code=status_code,
        content={
            "success": is_ready,
            "message": f"Live Service readiness: {'healthy' if db_ok and redis_ok else ('degraded' if db_ok and not is_prod else 'unhealthy')}",
            "data": {
                "status": "healthy" if is_ready else "unhealthy",
                "service": "live-service",
                "dependencies": {
                    "postgresql": "ok" if db_ok else "error",
                    "redis": "ok" if redis_ok else ("error" if is_prod else "degraded"),
                },
            },
            "error": None if is_ready else {
                "code": "SERVICE_NOT_READY",
                "details": ["Service dependencies unavailable"] if is_prod else [f"Database: {db_err}", f"Redis: {redis_err}"],
            },
        },
    )


@app.get("/metrics", tags=["Metrics"])
@app.get("/api/v1/live/metrics", tags=["Metrics"])
async def live_metrics():
    return metrics_endpoint()


# Include API v1 Router explicitly with /api/v1/live
app.include_router(api_v1_router, prefix="/api/v1/live")
