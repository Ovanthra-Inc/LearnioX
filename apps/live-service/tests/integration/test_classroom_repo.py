import os
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine


INTEGRATION_DB_URL = os.getenv("INTEGRATION_DATABASE_URL")


@pytest.mark.integration
@pytest.mark.asyncio
@pytest.mark.skipif(
    not INTEGRATION_DB_URL,
    reason="INTEGRATION_DATABASE_URL not set; PostgreSQL 16 integration tests run in CI.",
)
async def test_live_postgres_classroom_tables_exist():
    engine = create_async_engine(INTEGRATION_DB_URL)
    try:
        async with engine.connect() as conn:
            res = await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'public'"
                )
            )
            tables = {row[0] for row in res.fetchall()}
            assert {
                "live_classrooms", "meeting_sessions", "classroom_participants",
                "attendance_records", "classroom_chat_messages", "classroom_polls",
                "classroom_poll_options", "classroom_poll_responses",
                "classroom_qna_questions", "classroom_whiteboard_snapshots",
            } <= tables
    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.asyncio
@pytest.mark.skipif(not INTEGRATION_DB_URL, reason="Requires migrated PostgreSQL")
async def test_classroom_session_lifecycle():
    from unittest.mock import AsyncMock, patch
    from uuid import uuid4

    from sqlalchemy.ext.asyncio import AsyncSession
    from app.schemas.classroom import ClassroomCreateRequest
    from app.services.classroom_service import ClassroomService, ClassroomStatus, ws_manager

    engine = create_async_engine(INTEGRATION_DB_URL)
    try:
        async with AsyncSession(engine, expire_on_commit=False) as db:
            service = ClassroomService(db)
            service.media_provider = AsyncMock()
            host = uuid4()
            with (
                patch("app.services.classroom_service.ensure_tenant_module_enabled", AsyncMock()),
                patch.object(service.repo, "is_institution_member", AsyncMock(return_value=True)),
                patch.object(ws_manager, "publish_event", AsyncMock()) as publish,
            ):
                room = await service.create_classroom(
                    ClassroomCreateRequest(institution_id=uuid4(), title="Seminar"), host
                )
                with pytest.raises(PermissionError):
                    await service.start_session(room.id, uuid4())
                session, _ = await service.start_session(room.id, host)
                repeated, _ = await service.start_session(room.id, host)
                assert repeated.id == session.id
                service.media_provider.create_room.assert_awaited_once_with(
                    room_name=session.session_code, options=room.settings
                )
                await db.refresh(room)
                assert room.status == ClassroomStatus.LIVE
                await service.end_session(session.id, host)
                await db.refresh(room)
                assert room.status == ClassroomStatus.ENDED
                assert await service.repo.get_active_session_for_classroom(room.id) is None
                service.media_provider.end_room.assert_awaited_once_with(session.session_code)
                assert publish.await_args.args[1]["type"] == "SESSION_ENDED"
    finally:
        await engine.dispose()
