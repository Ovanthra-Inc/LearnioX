from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

import httpx
import jwt
import pytest

from app.api.deps import get_auth_service
from app.core.config import settings
from app.core.exceptions import UnauthorizedException
from app.main import app
from app.oauth.google import GoogleOAuthProvider
from app.oauth.base import OAuthUserPayload
from app.services.auth_service import AuthService
from app.utils.oauth import create_signed_state


@pytest.mark.asyncio
async def test_google_auth_url_sets_oauth_state_cookie_and_omits_forced_consent(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-client-secret")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "https://localhost/auth/callback/google")

    app.dependency_overrides[get_auth_service] = lambda: AsyncMock()
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
        ) as client:
            res = await client.get(
                "/api/v1/auth/google",
                params={"code_challenge": "abc123", "code_challenge_method": "S256"},
            )
        assert res.status_code == 200
        url = res.json()["data"]["url"]
        assert "prompt=select_account" in url
        assert "prompt=consent" not in url
        assert "code_challenge=abc123" in url
        assert "oauth_state" in res.cookies
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_google_callback_post_rejects_missing_or_mismatched_state():
    app.dependency_overrides[get_auth_service] = lambda: AsyncMock()
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
        ) as client:
            res_missing = await client.post("/api/v1/auth/google/callback", json={"code": "auth-code"})
            assert res_missing.status_code == 403

            valid_state = create_signed_state()
            other_state = create_signed_state()
            client.cookies.set("oauth_state", other_state)
            res_mismatch = await client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code", "state": valid_state},
            )
            assert res_mismatch.status_code == 403
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_google_provider_rejects_unverified_email_and_bad_audience(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "expected-client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "expected-secret")
    provider = GoogleOAuthProvider()

    bad_aud_token = jwt.encode(
        {
            "iss": "https://accounts.google.com",
            "aud": "wrong-client-id",
            "sub": "123",
            "email": "user@example.com",
            "email_verified": True,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "ignored",
        algorithm="HS256",
    )

    unverified_token = jwt.encode(
        {
            "iss": "https://accounts.google.com",
            "aud": "expected-client-id",
            "sub": "123",
            "email": "user@example.com",
            "email_verified": False,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "ignored",
        algorithm="HS256",
    )

    for id_tok, expected_code in ((bad_aud_token, "GOOGLE_INVALID_ID_TOKEN"), (unverified_token, "GOOGLE_EMAIL_UNVERIFIED")):
        mock_response = MagicMock(status_code=200)
        mock_response.json.return_value = {"access_token": "tok", "id_token": id_tok}
        mock_client = MagicMock()
        mock_client.post = AsyncMock(return_value=mock_response)
        mock_cm = MagicMock()
        mock_cm.__aenter__ = AsyncMock(return_value=mock_client)
        mock_cm.__aexit__ = AsyncMock(return_value=False)

        with patch("app.oauth.google.httpx.AsyncClient", return_value=mock_cm):
            with pytest.raises(UnauthorizedException) as exc:
                await provider.authenticate_code("some-code")
            assert exc.value.error_code == expected_code


@pytest.mark.asyncio
async def test_google_login_marks_existing_email_user_verified():
    db = AsyncMock()
    svc = AuthService(db=db)
    existing_user = SimpleNamespace(
        id=uuid.uuid4(),
        email="user@example.com",
        name="User",
        hashed_password="pw",
        is_active=True,
        is_verified=False,
        role="STUDENT",
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
        avatar_file_id=None,
        picture=None,
        headline=None,
        bio=None,
        last_login_at=None,
        last_login_method=None,
        phone=None,
        language="en",
        theme="dark",
        language_preference="en",
        timezone="UTC",
        provider="email",
        provider_id=None,
        signup_method="email_password",
    )

    svc.user_repo = MagicMock()
    svc.user_repo.get_by_email = AsyncMock(return_value=existing_user)
    svc.user_repo.mark_oauth_verified_login = AsyncMock()
    svc.user_repo.log_auth_audit = AsyncMock()
    svc.token_repo = MagicMock()
    svc.token_repo.create_refresh_token = AsyncMock()

    fake_provider = MagicMock()
    fake_provider.authenticate_code = AsyncMock(
        return_value=OAuthUserPayload(
            email="user@example.com",
            name="User",
            picture="https://example.com/p.png",
            provider="google",
            provider_id="google-sub-1",
            email_verified=True,
        )
    )

    with patch("app.oauth.manager.oauth_manager.get_provider", return_value=fake_provider):
        res = await svc.authenticate_with_google_code("code-123")

    assert res.access_token
    svc.user_repo.mark_oauth_verified_login.assert_awaited_once()


@pytest.mark.asyncio
async def test_google_login_existing_user_real_async_session_no_missing_greenlet():
    """Regression test: existing user OAuth login must not expire ORM attributes before UserResponse.model_validate."""
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from sqlalchemy.pool import StaticPool
    from app.models.refresh_token import RefreshToken
    from app.models.user import User, UserAuthAudit

    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: User.__table__.create(sync_conn, checkfirst=True))
        await conn.run_sync(lambda sync_conn: UserAuthAudit.__table__.create(sync_conn, checkfirst=True))
        await conn.run_sync(lambda sync_conn: RefreshToken.__table__.create(sync_conn, checkfirst=True))

    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with session_factory() as db:
        user = User(
            email="existing@example.com",
            name="Existing User",
            hashed_password="hashed_pw",
            provider="email",
            signup_method="email_password",
            is_active=True,
            is_verified=False,
        )
        db.add(user)
        await db.commit()

    async with session_factory() as db:
        svc = AuthService(db=db)
        fake_provider = MagicMock()
        fake_provider.authenticate_code = AsyncMock(
            return_value=OAuthUserPayload(
                email="existing@example.com",
                name="Existing User",
                picture="https://example.com/avatar.png",
                provider="google",
                provider_id="google-sub-99",
                email_verified=True,
            )
        )
        with patch("app.oauth.manager.oauth_manager.get_provider", return_value=fake_provider):
            res = await svc.authenticate_with_google_code("code-999")
        await db.commit()

    assert res.access_token
    assert res.user.email == "existing@example.com"
    assert res.user.is_verified is True
    assert res.user.picture == "https://example.com/avatar.png"
    await engine.dispose()
