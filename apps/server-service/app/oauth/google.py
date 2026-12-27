import urllib.parse
from typing import Any, Dict, Optional
import httpx
import jwt
from app.core.config import settings
from app.core.exceptions import UnauthorizedException, ValidationException
from app.oauth.base import BaseOAuthProvider, OAuthUserPayload
from app.utils.oauth import create_signed_state, verify_signed_state


class GoogleOAuthProvider(BaseOAuthProvider):
    """
    Google OAuth 2.0 and OpenID Connect identity provider implementation.
    """

    AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
    TOKEN_URL = "https://oauth2.googleapis.com/token"
    USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"

    @property
    def provider_name(self) -> str:
        return "google"

    @property
    def is_configured(self) -> bool:
        """Returns True if valid Google OAuth credentials exist in settings."""
        client_id = settings.GOOGLE_CLIENT_ID or ""
        client_secret = settings.GOOGLE_CLIENT_SECRET or ""
        return bool(
            client_id
            and not client_id.startswith("mock")
            and client_secret
            and not client_secret.startswith("mock")
        )

    def get_authorization_url(
        self,
        state: Optional[str] = None,
        code_challenge: Optional[str] = None,
        code_challenge_method: Optional[str] = None,
    ) -> str:
        # Check if credentials are fully configured
        if not self.is_configured:
            raise ValidationException(
                message="Google OAuth is not configured. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.",
                error_code="GOOGLE_OAUTH_NOT_CONFIGURED",
            )

        signed_state = state if (state and verify_signed_state(state)) else create_signed_state(state or "")
        params = {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope": "openid email profile",
            "prompt": "select_account",
            "state": signed_state,
        }

        if code_challenge:
            params["code_challenge"] = code_challenge
            params["code_challenge_method"] = code_challenge_method or "S256"

        return f"{self.AUTH_URL}?{urllib.parse.urlencode(params)}"

    async def authenticate_code(
        self,
        code: str,
        code_verifier: Optional[str] = None,
    ) -> OAuthUserPayload:
        if not self.is_configured:
            raise UnauthorizedException(
                message="Google OAuth credentials are not configured on this server.",
                error_code="GOOGLE_OAUTH_NOT_CONFIGURED",
            )

        # 2. Exchange authorization code for tokens with Google API
        data = {
            "code": code,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "grant_type": "authorization_code",
        }
        if code_verifier:
            data["code_verifier"] = code_verifier

        async with httpx.AsyncClient(timeout=15.0) as client:
            try:
                response = await client.post(self.TOKEN_URL, data=data)
            except Exception as exc:
                raise UnauthorizedException(
                    message=f"Failed to connect to Google OAuth service: {str(exc)}",
                    error_code="GOOGLE_NETWORK_ERROR",
                )

            if response.status_code != 200:
                error_body = response.text
                raise UnauthorizedException(
                    message="Failed to exchange authorization code with Google",
                    error_code="GOOGLE_AUTH_FAILED",
                    details=[error_body],
                )

            token_data = response.json()
            access_token = token_data.get("access_token")
            id_token_str = token_data.get("id_token")

            # Try to decode and validate claims from id_token first
            user_info: Dict[str, Any] = {}
            if id_token_str:
                try:
                    # id_token is received directly from Google's TLS token endpoint; verify claims explicitly
                    claims = jwt.decode(
                        id_token_str,
                        options={"verify_signature": False, "verify_aud": False, "verify_exp": True},
                    )
                    iss = claims.get("iss")
                    aud = claims.get("aud")
                    if iss not in {"https://accounts.google.com", "accounts.google.com"}:
                        raise UnauthorizedException(
                            message="Invalid Google identity token issuer.",
                            error_code="GOOGLE_INVALID_ID_TOKEN",
                        )
                    if aud != settings.GOOGLE_CLIENT_ID:
                        raise UnauthorizedException(
                            message="Google identity token audience mismatch.",
                            error_code="GOOGLE_INVALID_ID_TOKEN",
                        )
                    user_info = {
                        "email": claims.get("email"),
                        "name": claims.get("name") or (claims.get("email", "").split("@")[0]),
                        "picture": claims.get("picture"),
                        "id": claims.get("sub"),
                        "email_verified": claims.get("email_verified"),
                    }
                except UnauthorizedException:
                    raise
                except jwt.ExpiredSignatureError:
                    raise UnauthorizedException(
                        message="Google identity token has expired.",
                        error_code="GOOGLE_INVALID_ID_TOKEN",
                    )
                except Exception:
                    user_info = {}

            # Fallback to userinfo endpoint if email or email_verified was incomplete in id_token
            if (not user_info.get("email") or user_info.get("email_verified") is None) and access_token:
                headers = {"Authorization": f"Bearer {access_token}"}
                user_res = await client.get(self.USERINFO_URL, headers=headers)
                if user_res.status_code != 200:
                    raise UnauthorizedException(
                        message="Failed to fetch user profile from Google",
                        error_code="GOOGLE_USER_INFO_FAILED",
                    )
                info = user_res.json()
                user_info = {
                    "email": info.get("email"),
                    "name": info.get("name") or (info.get("email", "").split("@")[0]),
                    "picture": info.get("picture"),
                    "id": info.get("id") or user_info.get("id"),
                    "email_verified": info.get("verified_email"),
                }

            if not user_info.get("email"):
                raise UnauthorizedException(
                    message="Google account did not return a valid email address.",
                    error_code="GOOGLE_EMAIL_MISSING",
                )

            if user_info.get("email_verified") is not True:
                raise UnauthorizedException(
                    message="Google account email address is not verified.",
                    error_code="GOOGLE_EMAIL_UNVERIFIED",
                )

            return OAuthUserPayload(
                email=user_info["email"],
                name=user_info.get("name", user_info["email"].split("@")[0]),
                picture=user_info.get("picture"),
                provider="google",
                provider_id=str(user_info.get("id", user_info["email"])),
                email_verified=True,
                raw_data=token_data,
            )
