import jwt
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from app.core.config import settings


class GatewayAuthClaimsMiddleware(BaseHTTPMiddleware):
    """
    Inspects JWT Authorization tokens at the Gateway level, extracts user claims,
    and attaches X-User-ID and X-User-Email headers for downstream microservices.
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        auth_header = request.headers.get("Authorization")
        token = None
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1]
        elif "access_token" in request.cookies:
            token = request.cookies.get("access_token")

        if token:
            payload = None
            for key in (settings.SECRET_KEY, settings.SECRET_KEY_PREVIOUS):
                if not key:
                    continue
                try:
                    payload = jwt.decode(token, key, algorithms=[settings.ALGORITHM])
                    break
                except jwt.ExpiredSignatureError:
                    break
                except Exception:
                    continue
            if payload:
                sub = payload.get("sub")
                if sub:
                    request.state.user_id = sub
                    request.state.user_email = payload.get("email")
                    request.state.user_role = payload.get("role")
        return await call_next(request)
