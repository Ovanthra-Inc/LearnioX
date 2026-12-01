import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.api.deps import get_current_active_user, get_current_user
from app.core.exceptions import UnauthorizedException


@pytest.mark.asyncio
async def test_get_current_user_evicts_cache_when_deactivated():
    user_id = uuid.uuid4()
    inactive_user = SimpleNamespace(id=user_id, is_active=False, name="Disabled", email="d@learniox.com")
    mock_request = SimpleNamespace(cookies={})
    mock_credentials = SimpleNamespace(credentials="valid-token")
    mock_db = MagicMock()
    mock_redis = MagicMock()
    mock_repo = MagicMock()
    mock_repo.get_by_id = AsyncMock(return_value=inactive_user)

    with patch("app.api.deps.decode_token", return_value={"type": "access", "sub": str(user_id)}), patch(
        "app.api.deps.cache_get", new=AsyncMock(return_value={"id": str(user_id)})
    ), patch("app.api.deps.cache_delete", new=AsyncMock()) as mock_del, patch(
        "app.api.deps.UserRepository", return_value=mock_repo
    ):
        with pytest.raises(UnauthorizedException) as exc_info:
            await get_current_user(
                request=mock_request,
                credentials=mock_credentials,
                db=mock_db,
                redis=mock_redis,
            )

    assert exc_info.value.error_code == "USER_DEACTIVATED"
    mock_del.assert_awaited_once()


@pytest.mark.asyncio
async def test_get_current_active_user_rejects_inactive():
    inactive = SimpleNamespace(id=uuid.uuid4(), is_active=False)
    with pytest.raises(UnauthorizedException):
        await get_current_active_user(current_user=inactive)
