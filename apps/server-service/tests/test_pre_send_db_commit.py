import uuid
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import Depends, HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import Column, String, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import declarative_base

from app.core.config import settings
from app.core.middleware import PreSendCommitMiddleware
from app.database import session as session_module
from app.main import app


_TestBase = declarative_base()


class _CommitProbeRow(_TestBase):
    __tablename__ = "commit_probe_rows"

    id = Column(String(64), primary_key=True)
    value = Column(String(128), nullable=False)


@pytest.mark.asyncio
async def test_pre_send_commit_persists_before_http_response_start(tmp_path, monkeypatch):
    """Data flushed inside a route must be committed BEFORE http.response.start reaches clients."""
    db_file = tmp_path / "pre_send_commit.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    write_engine = create_async_engine(db_url)
    reader_engine = create_async_engine(db_url)
    try:
        async with write_engine.begin() as conn:
            await conn.run_sync(_TestBase.metadata.create_all)

        writer_session_maker = async_sessionmaker(
            bind=write_engine, class_=AsyncSession, expire_on_commit=False, autocommit=False, autoflush=False
        )
        reader_session_maker = async_sessionmaker(
            bind=reader_engine, class_=AsyncSession, expire_on_commit=False, autocommit=False, autoflush=False
        )

        monkeypatch.setattr(session_module, "AsyncSessionLocal", writer_session_maker)
        monkeypatch.setattr(session_module, "db_url", db_url)

        probe_id = str(uuid.uuid4())
        route_path = f"/__test/pre-send-commit-{probe_id}"

        @app.post(route_path)
        async def _probe_write(db: AsyncSession = Depends(session_module.get_db)):
            # Mirrors auth_service / storage_service: flush() only, relying on get_db() for commit.
            db.add(_CommitProbeRow(id=probe_id, value="persisted-before-headers"))
            await db.flush()
            return {"ok": True, "id": probe_id}

        observed_at_response_start = []

        async def _asgi_observer(scope, receive, send):
            async def _observe_send(message):
                if message["type"] == "http.response.start" and scope.get("path") == route_path:
                    async with reader_session_maker() as r_db:
                        found = (
                            await r_db.execute(select(_CommitProbeRow).where(_CommitProbeRow.id == probe_id))
                        ).scalars().first()
                        observed_at_response_start.append(found.value if found else None)
                await send(message)

            await app(scope, receive, _observe_send)

        try:
            transport = ASGITransport(app=_asgi_observer)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                res = await client.post(route_path)

            assert res.status_code == 200
            assert observed_at_response_start == ["persisted-before-headers"]
        finally:
            app.router.routes = [r for r in app.router.routes if getattr(r, "path", None) != route_path]
    finally:
        await write_engine.dispose()
        await reader_engine.dispose()


@pytest.mark.asyncio
async def test_pre_send_commit_rolls_back_on_endpoint_exception(tmp_path, monkeypatch):
    """Errors raised by an endpoint roll back uncommitted writes cleanly."""
    db_file = tmp_path / "pre_send_rollback.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    write_engine = create_async_engine(db_url)
    reader_engine = create_async_engine(db_url)
    try:
        async with write_engine.begin() as conn:
            await conn.run_sync(_TestBase.metadata.create_all)

        writer_session_maker = async_sessionmaker(
            bind=write_engine, class_=AsyncSession, expire_on_commit=False, autocommit=False, autoflush=False
        )
        reader_session_maker = async_sessionmaker(
            bind=reader_engine, class_=AsyncSession, expire_on_commit=False, autocommit=False, autoflush=False
        )

        monkeypatch.setattr(session_module, "AsyncSessionLocal", writer_session_maker)
        monkeypatch.setattr(session_module, "db_url", db_url)

        probe_id = str(uuid.uuid4())
        route_path = f"/__test/pre-send-rollback-{probe_id}"

        @app.post(route_path)
        async def _probe_fail(db: AsyncSession = Depends(session_module.get_db)):
            db.add(_CommitProbeRow(id=probe_id, value="should-rollback"))
            await db.flush()
            raise HTTPException(status_code=400, detail="boom")

        try:
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                res = await client.post(route_path)

            assert res.status_code == 400
            async with reader_session_maker() as r_db:
                found = (
                    await r_db.execute(select(_CommitProbeRow).where(_CommitProbeRow.id == probe_id))
                ).scalars().first()
                assert found is None
        finally:
            app.router.routes = [r for r in app.router.routes if getattr(r, "path", None) != route_path]
    finally:
        await write_engine.dispose()
        await reader_engine.dispose()


@pytest.mark.asyncio
async def test_pre_send_commit_failure_prevents_false_200_and_rolls_back():
    """If session.commit() fails before headers are sent, client receives 500 instead of 200."""
    in_tx = True

    async def _do_rollback():
        nonlocal in_tx
        in_tx = False

    fake_session = AsyncMock(spec=AsyncSession)
    fake_session.in_transaction.side_effect = lambda: in_tx
    fake_session.commit = AsyncMock(side_effect=RuntimeError("db commit exploded"))
    fake_session.rollback = AsyncMock(side_effect=_do_rollback)
    fake_session.close = AsyncMock()

    @asynccontextmanager
    async def _fake_session_ctx():
        yield fake_session

    route_path = f"/__test/pre-send-commit-err-{uuid.uuid4()}"

    @app.post(route_path)
    async def _probe_commit_err(db: AsyncSession = Depends(session_module.get_db)):
        return {"ok": True}

    try:
        with patch.object(session_module, "AsyncSessionLocal", return_value=_fake_session_ctx()), \
             patch.object(session_module, "db_url", "sqlite+aiosqlite:///:memory:"):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                res = await client.post(route_path)

        assert res.status_code == 500
        assert res.json()["error"]["code"] == "INTERNAL_SERVER_ERROR"
        fake_session.commit.assert_awaited_once()
        fake_session.rollback.assert_awaited_once()
        fake_session.close.assert_awaited_once()
    finally:
        app.router.routes = [r for r in app.router.routes if getattr(r, "path", None) != route_path]


@pytest.mark.asyncio
async def test_pure_asgi_middlewares_preserve_headers_and_body_size_limit():
    """Verify security headers, X-Request-ID, and 413 RequestBodySizeLimitMiddleware work cleanly."""
    assert not any(
        "BaseHTTPMiddleware" in repr(mw.cls) for mw in app.user_middleware
    )
    assert any(mw.cls is PreSendCommitMiddleware for mw in app.user_middleware)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        ok_res = await client.get("/health", headers={"X-Request-ID": "req-asgi-check"})
        assert ok_res.status_code == 200
        assert ok_res.headers["X-Request-ID"] == "req-asgi-check"
        assert ok_res.headers["X-Content-Type-Options"] == "nosniff"
        assert ok_res.headers["X-Frame-Options"] == "DENY"

        oversized_bytes = (settings.MAX_FILE_SIZE_MB * 1024 * 1024) + 1024
        too_large = await client.post(
            "/api/v1/auth/login",
            content=b"{}",
            headers={"Content-Length": str(oversized_bytes), "Content-Type": "application/json"},
        )
        assert too_large.status_code == 413
        assert too_large.json()["error"]["code"] == "REQUEST_TOO_LARGE"
