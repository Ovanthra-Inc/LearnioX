import logging
from unittest.mock import MagicMock, patch
import pytest

from app.services.email_service import EmailService
from app.core.config import settings


@pytest.mark.asyncio
async def test_send_verification_email_does_not_log_token(caplog):
    """Test that account verification emails do not leak the active token to logs or stdout."""
    secret_token = "super_secret_verification_token_999888"
    user_email = "student@learniox.com"

    with caplog.at_level(logging.DEBUG):
        result = await EmailService.send_verification_email(
            to_email=user_email,
            name="Alice Student",
            token=secret_token,
        )

    assert result is True
    # Ensure the token never appears in any log message at any level
    for record in caplog.records:
        assert secret_token not in record.message
        assert f"token={secret_token}" not in record.message


@pytest.mark.asyncio
async def test_send_password_reset_email_does_not_log_token(caplog):
    """Test that password reset emails do not leak the active token to logs or stdout."""
    secret_token = "high_entropy_password_reset_token_12345"
    user_email = "teacher@learniox.com"

    with caplog.at_level(logging.DEBUG):
        result = await EmailService.send_password_reset_email(
            to_email=user_email,
            name="Bob Teacher",
            token=secret_token,
        )

    assert result is True
    # Ensure the token never appears in any log message at any level
    for record in caplog.records:
        assert secret_token not in record.message
        assert f"token={secret_token}" not in record.message


@pytest.mark.asyncio
async def test_send_email_smtp_success():
    """Test successful SMTP email delivery path."""
    with patch("app.core.config.settings.SMTP_HOST", "smtp.learniox.local"), \
         patch("app.core.config.settings.SMTP_USER", "smtp_user"), \
         patch("app.core.config.settings.SMTP_PASSWORD", "smtp_pass"), \
         patch("smtplib.SMTP") as mock_smtp:

        mock_server = MagicMock()
        mock_smtp.return_value.__enter__.return_value = mock_server

        result = await EmailService.send_email(
            to_email="recipient@learniox.com",
            subject="Test Subject",
            html_content="<p>Test Body</p>",
        )

        assert result is True
        mock_server.sendmail.assert_called_once()


@pytest.mark.asyncio
async def test_send_email_smtp_failure():
    """Test failed SMTP email delivery path returns False and logs error cleanly."""
    with patch("app.core.config.settings.SMTP_HOST", "smtp.learniox.local"), \
         patch("app.core.config.settings.SMTP_USER", "smtp_user"), \
         patch("smtplib.SMTP", side_effect=Exception("Connection refused")):

        result = await EmailService.send_email(
            to_email="recipient@learniox.com",
            subject="Test Subject",
            html_content="<p>Test Body</p>",
        )

        assert result is False


@pytest.mark.asyncio
async def test_auth_service_signup_background_email_dispatch():
    """Test that signup schedules verification email in background tasks without blocking."""
    from datetime import datetime, timezone
    from fastapi import BackgroundTasks
    from app.services.auth_service import AuthService
    from app.schemas.auth import SignupRequest
    from unittest.mock import AsyncMock, MagicMock
    from uuid import uuid4

    mock_db = AsyncMock()
    auth_service = AuthService(mock_db)
    auth_service.user_repo.get_by_email = AsyncMock(return_value=None)
    fake_user = MagicMock()
    fake_user.id = uuid4()
    fake_user.email = "newuser@example.com"
    fake_user.name = "New User"
    fake_user.is_active = True
    fake_user.is_verified = False
    fake_user.role = "STUDENT"
    fake_user.created_at = datetime.now(timezone.utc)
    fake_user.updated_at = datetime.now(timezone.utc)
    fake_user.picture = None
    fake_user.avatar_file_id = None
    fake_user.provider = "LOCAL"
    fake_user.signup_method = "EMAIL"
    fake_user.last_login_method = None
    fake_user.language = "en"
    fake_user.theme = "dark"
    fake_user.headline = None
    fake_user.bio = None
    fake_user.phone = None
    fake_user.timezone = "UTC"
    fake_user.last_login_at = None

    auth_service.user_repo.create_email_user = AsyncMock(return_value=fake_user)
    auth_service.user_repo.log_auth_audit = AsyncMock()
    auth_service.token_repo.create_refresh_token = AsyncMock()

    bg_tasks = BackgroundTasks()

    payload = SignupRequest(name="New User", email="newuser@example.com", password="SecurePassword123!")
    res = await auth_service.register_email_user(payload, background_tasks=bg_tasks)

    assert res.access_token is not None
    # Verify that EmailService.send_verification_email was queued inside background tasks
    assert len(bg_tasks.tasks) == 1
    task = bg_tasks.tasks[0]
    assert task.func == EmailService.send_verification_email
    assert task.kwargs["to_email"] == "newuser@example.com"
    assert task.kwargs["name"] == "New User"
    assert "token" in task.kwargs


@pytest.mark.asyncio
async def test_auth_service_password_reset_background_email_dispatch():
    """Test that password reset request schedules reset email in background tasks."""
    from fastapi import BackgroundTasks
    from app.services.auth_service import AuthService
    from unittest.mock import AsyncMock, MagicMock
    from uuid import uuid4

    mock_db = AsyncMock()
    auth_service = AuthService(mock_db)
    fake_user = MagicMock()
    fake_user.id = uuid4()
    fake_user.email = "student@example.com"
    fake_user.name = "Student"
    auth_service.user_repo.get_by_email = AsyncMock(return_value=fake_user)
    auth_service.user_repo.set_reset_password_token = AsyncMock()
    auth_service.user_repo.log_auth_audit = AsyncMock()

    bg_tasks = BackgroundTasks()
    res = await auth_service.request_password_reset("student@example.com", background_tasks=bg_tasks)

    assert res is True
    assert len(bg_tasks.tasks) == 1
    task = bg_tasks.tasks[0]
    assert task.func == EmailService.send_password_reset_email
    assert task.kwargs["to_email"] == "student@example.com"

