import os
import secrets
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.exceptions import UnauthorizedException, ValidationException
from app.schemas.auth import LoginRequest, SignupRequest
from app.services.auth_service import AuthService


@pytest.mark.integration
@pytest.mark.asyncio
@pytest.mark.skipif(not os.getenv("INTEGRATION_DATABASE_URL"), reason="Requires PostgreSQL")
async def test_student_recovery_and_session_revocation():
    engine = create_async_engine(os.environ["INTEGRATION_DATABASE_URL"])
    try:
        async with AsyncSession(engine, expire_on_commit=False) as db:
            auth = AuthService(db)
            auth._dispatch_email = AsyncMock()
            email = f"{uuid4()}@example.com"
            old, new = secrets.token_hex(16), secrets.token_hex(16)
            signup = await auth.register_email_user(
                SignupRequest(name="Learner", email=email, password=old)
            )
            verification = auth._dispatch_email.await_args.kwargs["token"]
            assert await auth.verify_email(verification)
            with pytest.raises(ValidationException):
                await auth.verify_email(verification)
            await auth.request_password_reset(email)
            reset = auth._dispatch_email.await_args.kwargs["token"]
            assert await auth.reset_password(reset, new)
            with pytest.raises(ValidationException):
                await auth.reset_password(reset, old)
            with pytest.raises(UnauthorizedException):
                await auth.refresh_access_token(signup.refresh_token)
            with pytest.raises(UnauthorizedException):
                await auth.authenticate_with_password(LoginRequest(email=email, password=old))
            session = await auth.authenticate_with_password(LoginRequest(email=email, password=new))
            assert session.user.id == signup.user.id
            assert session.user.is_verified
    finally:
        await engine.dispose()
