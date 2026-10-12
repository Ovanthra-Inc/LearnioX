import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.core.config import settings
from app.core.logging_config import setup_logging
from app.core.telemetry import setup_telemetry
from app.middleware.request_id import GatewayRequestIDMiddleware
from app.middleware.auth_claims import GatewayAuthClaimsMiddleware
from app.core.metrics import GatewayMetricsMiddleware, metrics_endpoint
from app.registry.routes import SERVICE_REGISTRY
from app.router.proxy import router as proxy_router, close_proxy_client

logger = setup_logging("api-gateway", log_level="DEBUG" if settings.DEBUG else "INFO")


def rate_limit_key(request: Request) -> str:
    """Rate limit key prioritizing user ID, institution ID, or client IP address."""
    user_id = request.headers.get("X-User-ID")
    if user_id:
        return f"user:{user_id}"
    inst_id = request.headers.get("X-Institution-ID")
    if inst_id:
        return f"inst:{inst_id}"
    return f"ip:{get_remote_address(request)}"


def rate_limit_exceeded_handler(request: Request, exc: Exception) -> JSONResponse:
    detail = getattr(exc, "detail", str(exc))
    return JSONResponse(
        status_code=429,
        content={
            "success": False,
            "message": f"Rate limit exceeded: {detail}",
            "data": None,
            "error": {"code": "RATE_LIMIT_EXCEEDED", "details": [str(detail)]},
        },
    )


# Rate limiter backed by Redis with automatic in-memory fallback on connection drops
limiter = Limiter(
    key_func=rate_limit_key,
    default_limits=[settings.GATEWAY_RATE_LIMIT_DEFAULT],
    storage_uri=settings.REDIS_URL,
    swallow_errors=True,
    in_memory_fallback_enabled=True,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_telemetry(app, "api-gateway")
    logger.info("Initializing LearnioX BFF API Gateway...")
    yield
    logger.info("Shutting down API Gateway...")
    try:
        await close_proxy_client()
    except Exception as exc:
        logger.warning(f"Error closing proxy client on shutdown: {exc}")


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="LearnioX Central BFF API Gateway & Microservices Router",
    version="1.0.0",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url=None,
    lifespan=lifespan,
)

# Rate Limiter setup
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)

# Middleware Pipeline (LIFO execution order)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(GatewayAuthClaimsMiddleware)
app.add_middleware(GatewayRequestIDMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID", "Accept"],
)
app.add_middleware(GatewayMetricsMiddleware, service_name="api-gateway")

# Gateway Operational Endpoints
@app.get("/health", tags=["Health"])
async def gateway_health():
    """Liveness probe: verifies Gateway process is alive."""
    return {
        "success": True,
        "message": "LearnioX BFF API Gateway is operational",
        "data": {
            "status": "healthy",
            "service": "api-gateway",
            "environment": settings.ENVIRONMENT,
        },
        "error": None,
    }


@app.get("/ready", tags=["Health"])
async def gateway_readiness():
    """Readiness probe: verifies Redis rate-limiter connectivity."""
    import asyncio
    from redis.asyncio import Redis

    redis_ok = False
    try:
        r = Redis.from_url(settings.REDIS_URL, decode_responses=True)
        redis_ok = await asyncio.wait_for(r.ping(), timeout=2.0)
        await r.aclose()
    except Exception:
        pass

    return {
        "success": True,
        "message": f"Gateway readiness: {'healthy' if redis_ok else 'degraded (in-memory rate limiting)'}",
        "data": {
            "status": "healthy",
            "service": "api-gateway",
            "dependencies": {
                "redis": "ok" if redis_ok else "degraded",
            },
        },
        "error": None,
    }


@app.get("/metrics", tags=["Metrics"])
async def gateway_metrics():
    return metrics_endpoint()


@app.get("/gateway/routes", tags=["Routes"])
async def list_gateway_routes(request: Request):
    """
    Internal diagnostic endpoint — lists the active microservice routing table.
    Requires X-Internal-Key header matching the INTERNAL_API_KEY env var.
    This endpoint MUST NOT be exposed in production without proper network-level
    access controls (e.g., only accessible from the internal Docker network).
    """
    internal_key = settings.INTERNAL_API_KEY
    provided_key = request.headers.get("X-Internal-Key", "")
    if not internal_key or provided_key != internal_key:
        from fastapi.responses import JSONResponse
        return JSONResponse(
            status_code=403,
            content={
                "success": False,
                "message": "Access denied: valid X-Internal-Key header required.",
                "data": None,
                "error": {"code": "FORBIDDEN", "details": []},
            },
        )
    return {
        "success": True,
        "message": "Active Microservice Route Registry",
        "data": {
            "routes": [r.to_dict() for r in SERVICE_REGISTRY],
        },
        "error": None,
    }


@app.get("/api/v1/tools", tags=["Tools Hub"])
async def list_tools_hub():
    """
    Public Tools Hub Registry.
    Lists all modular, standalone-usable LearnioX service plugins,
    their capabilities, supported auth methods, and endpoint definitions.
    """
    tools = [
        {
            "id": "learniox-ai-intelligence",
            "name": "AI Intelligence & Assessment Engine",
            "category": "AI_ASSESSMENT_AND_RAG",
            "version": "1.0.0",
            "route_prefix": "/api/v1/ai",
            "capabilities": [
                "assessments.generate_14_types",
                "assessments.automated_rubric_grading",
                "transcription.whisper_stt",
                "curriculum.syllabus_ai_generator",
                "tutor.rag_doubt_resolver",
                "setup_agent.autonomous_academy_provisioning",
            ],
            "standalone_usable": True,
            "auth_methods": ["Bearer JWT", "X-API-Key"],
        },
        {
            "id": "learniox-live-classroom",
            "name": "Live Classroom & WebSockets Hub",
            "category": "REAL_TIME_MEDIA",
            "version": "1.0.0",
            "route_prefix": "/api/v1/live",
            "capabilities": [
                "classroom.webrtc_signaling",
                "classroom.livekit_sfu_grants",
                "classroom.reaction_storm_batching",
                "whiteboard.vector_sync",
                "attendance.automated_reconciliation",
                "community.realtime_websocket_fanout",
            ],
            "standalone_usable": True,
            "auth_methods": ["Bearer JWT", "X-API-Key", "Join Ticket"],
        },
        {
            "id": "learniox-core-os",
            "name": "Core Ed-Tech OS & Community Hub",
            "category": "LMS_CORE_COMMUNITY_PAYMENTS",
            "version": "1.0.0",
            "route_prefix": "/api/v1",
            "capabilities": [
                "courses.full_lifecycle_authoring",
                "community.discord_telegram_channels",
                "rbac.custom_institution_roles",
                "search.fts_trigram_engine",
                "payments.atomic_redis_locks",
                "certificates.automated_generation",
            ],
            "standalone_usable": True,
            "auth_methods": ["Bearer JWT", "X-API-Key"],
        },
    ]
    return {
        "success": True,
        "message": "LearnioX Tools Hub Plugin Registry",
        "data": {
            "total_tools": len(tools),
            "tools": tools,
        },
        "error": None,
    }


# Include Microservice Reverse Proxy Router
app.include_router(proxy_router)
