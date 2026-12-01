from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.api.v1.endpoints.internal import check_institution_ai_access
from app.core.config import settings


def _internal_request(key: str) -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/api/v1/internal/institutions/ai-access",
            "headers": [(b"x-internal-key", key.encode("utf-8"))],
            "query_string": b"",
            "server": ("testserver", 80),
            "client": ("testclient", 1234),
            "scheme": "http",
        }
    )


@pytest.mark.asyncio
async def test_owner_can_use_ai_when_institution_module_is_enabled(monkeypatch):
    key = "a" * 40
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", key)
    institution_id = uuid4()
    owner_id = uuid4()
    db = AsyncMock()
    db.scalar = AsyncMock(
        side_effect=[
            True,
            SimpleNamespace(owner_id=owner_id),
            False,
            False,
            None,
            SimpleNamespace(enable_ai=True),
        ]
    )

    response = await check_institution_ai_access(
        institution_id, _internal_request(key), owner_id, db
    )

    assert response["data"]["allowed"] is True


@pytest.mark.asyncio
async def test_enrolled_learner_can_use_ai_when_module_is_enabled(monkeypatch):
    key = "b" * 40
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", key)
    institution_id = uuid4()
    owner_id, learner_id = uuid4(), uuid4()
    db = AsyncMock()
    db.scalar = AsyncMock(
        side_effect=[
            True,
            SimpleNamespace(owner_id=owner_id),
            False,
            True,
            None,
            SimpleNamespace(enable_ai=True),
        ]
    )

    response = await check_institution_ai_access(
        institution_id, _internal_request(key), learner_id, db
    )

    assert response["data"]["allowed"] is True


@pytest.mark.asyncio
async def test_institution_ai_setting_blocks_an_authorized_owner(monkeypatch):
    key = "c" * 40
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", key)
    institution_id, owner_id = uuid4(), uuid4()
    db = AsyncMock()
    db.scalar = AsyncMock(
        side_effect=[
            True,
            SimpleNamespace(owner_id=owner_id),
            False,
            False,
            None,
            SimpleNamespace(enable_ai=False),
        ]
    )

    with pytest.raises(HTTPException) as raised:
        await check_institution_ai_access(
            institution_id, _internal_request(key), owner_id, db
        )

    assert raised.value.status_code == 403


@pytest.mark.asyncio
async def test_disabled_registry_entry_blocks_ai_even_if_legacy_setting_is_enabled(monkeypatch):
    key = "g" * 40
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", key)
    institution_id, owner_id = uuid4(), uuid4()
    db = AsyncMock()
    db.scalar = AsyncMock(
        side_effect=[
            True,
            SimpleNamespace(owner_id=owner_id),
            False,
            False,
            SimpleNamespace(is_enabled=False),
        ]
    )

    with pytest.raises(HTTPException) as raised:
        await check_institution_ai_access(
            institution_id, _internal_request(key), owner_id, db
        )

    assert raised.value.status_code == 403
    assert db.scalar.await_count == 5


@pytest.mark.asyncio
async def test_non_member_without_enrollment_cannot_use_institution_ai(monkeypatch):
    key = "d" * 40
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", key)
    institution_id, owner_id, outsider_id = uuid4(), uuid4(), uuid4()
    db = AsyncMock()
    db.scalar = AsyncMock(
        side_effect=[True, SimpleNamespace(owner_id=owner_id), False, False]
    )

    with pytest.raises(HTTPException) as raised:
        await check_institution_ai_access(
            institution_id, _internal_request(key), outsider_id, db
        )

    assert raised.value.status_code == 403


@pytest.mark.asyncio
async def test_internal_ai_access_endpoint_rejects_invalid_service_key(monkeypatch):
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", "e" * 40)
    db = AsyncMock()

    with pytest.raises(HTTPException) as raised:
        await check_institution_ai_access(
            uuid4(), _internal_request("wrong"), uuid4(), db
        )

    assert raised.value.status_code == 401
    db.scalar.assert_not_called()


@pytest.mark.asyncio
async def test_internal_ai_access_rejects_deactivated_users(monkeypatch):
    key = "f" * 40
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", key)
    db = AsyncMock()
    db.scalar = AsyncMock(return_value=False)

    with pytest.raises(HTTPException) as raised:
        await check_institution_ai_access(
            uuid4(), _internal_request(key), uuid4(), db
        )

    assert raised.value.status_code == 403
    db.scalar.assert_awaited_once()
