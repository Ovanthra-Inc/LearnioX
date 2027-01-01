"""
Core middleware package for LearnioX Server Service.

Contains pure ASGI middlewares (avoiding BaseHTTPMiddleware response buffering and
background task-group commit races):
- PreSendCommitMiddleware — commits active DB transactions before sending response headers
- RequestIDMiddleware  — generates a request X-Request-ID on every request  (LOW-05)
- SecurityHeadersMiddleware — injects OWASP-recommended HTTP security headers  (LOW-07)
- AccessLogMiddleware — JSON-structured request access log

Rate limiting is configured in main.py via slowapi.
"""
import logging
import time
import uuid
from typing import Any
from pythonjsonlogger import jsonlogger
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings
from app.core.response import APIResponse
from app.database.session import reset_request_db_sessions, set_request_db_sessions

logger = logging.getLogger("server-service.middleware")


# ─── Structured JSON Logger Setup ────────────────────────────────────────────
def configure_json_logging(log_level: str = "INFO") -> None:
    """
    Replace the default basicConfig formatter with a JSON formatter.
    Call this once at application startup before any other logging.
    """
    handler = logging.StreamHandler()
    formatter = jsonlogger.JsonFormatter(
        fmt="%(asctime)s %(levelname)s %(name)s %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%SZ",
    )
    handler.setFormatter(formatter)

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.addHandler(handler)
    root_logger.setLevel(getattr(logging, log_level.upper(), logging.INFO))


async def _rollback_sessions(sessions: list[Any]) -> None:
    for session in sessions:
        if session.in_transaction():
            await session.rollback()


# ─── Pre-Send DB Commit Middleware ───────────────────────────────────────────
class PreSendCommitMiddleware:
    """
    Commits active request-scoped AsyncSessions before forwarding `http.response.start`.

    Prevents read-after-write races where clients receive HTTP 200/201 and send an
    immediate follow-up request before FastAPI's generator dependency cleanup commits.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        sessions: list[Any] = []
        token = set_request_db_sessions(sessions)
        finalized = False
        suppressed = False

        async def send_after_commit(message: Message) -> None:
            nonlocal finalized, suppressed
            if suppressed:
                return
            if message["type"] == "http.response.start" and not finalized:
                finalized = True
                status_code = message.get("status", 200)
                if status_code >= 500:
                    await _rollback_sessions(sessions)
                else:
                    try:
                        for session in sessions:
                            if session.in_transaction():
                                await session.commit()
                    except Exception as exc:
                        suppressed = True
                        logger.error(
                            "Database commit failed before sending HTTP response: %s",
                            exc,
                            exc_info=True,
                        )
                        await _rollback_sessions(sessions)
                        err_msg = (
                            "An unexpected internal server error occurred"
                            if settings.is_production
                            else f"Internal server error: {exc}"
                        )
                        err_response = JSONResponse(
                            status_code=500,
                            content=APIResponse.fail(
                                message=err_msg,
                                code="INTERNAL_SERVER_ERROR",
                            ).model_dump(),
                        )
                        await err_response(scope, receive, send)
                        return
            await send(message)

        try:
            await self.app(scope, receive, send_after_commit)
        finally:
            reset_request_db_sessions(token)


# ─── Request ID Middleware (LOW-05 fix) ───────────────────────────────────────
class RequestIDMiddleware:
    """
    Propagates or generates a UUID for every request (X-Request-ID),
    echoes it in the response headers, and stores it in request state.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        req_headers = Headers(scope=scope)
        request_id = req_headers.get("x-request-id") or str(uuid.uuid4())
        scope.setdefault("state", {})["request_id"] = request_id

        async def send_with_request_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id
            await send(message)

        await self.app(scope, receive, send_with_request_id)


# ─── Security Headers Middleware (LOW-07) ─────────────────────────────────────
class SecurityHeadersMiddleware:
    """
    Adds OWASP-recommended HTTP security headers to every response.
    These are equivalent to Node.js Helmet.js defaults.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        is_https = scope.get("scheme") == "https"

        async def send_with_security_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["X-XSS-Protection"] = "1; mode=block"
                headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
                headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
                if is_https:
                    headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
            await send(message)

        await self.app(scope, receive, send_with_security_headers)


# ─── Access Log Middleware ─────────────────────────────────────────────────────
class AccessLogMiddleware:
    """
    Emits a structured JSON access log entry for every HTTP request.
    Fields: method, path, status_code, duration_ms, request_id.
    """

    def __init__(self, app: ASGIApp, logger_name: str = "server-service.access") -> None:
        self.app = app
        self.logger = logging.getLogger(logger_name)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        start = time.perf_counter()
        status_code = 500

        async def send_capture(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_capture)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            state = scope.get("state") or {}
            req_headers = Headers(scope=scope)
            request_id = state.get("request_id") or req_headers.get("x-request-id") or "-"
            client = scope.get("client")
            self.logger.info(
                "HTTP request",
                extra={
                    "method": scope.get("method", "-"),
                    "path": scope.get("path", "-"),
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                    "request_id": request_id,
                    "client": client[0] if client else "unknown",
                },
            )
