import json
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import WebSocketDisconnect
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.deps import get_classroom_service, require_user_id
from app.database.base import Base
from app.main import app
from app.models.classroom import (
    AdmissionStatus,
    ClassroomParticipant,
    ClassroomStatus,
    LiveClassroom,
    MeetingSession,
    ParticipantRole,
    SessionStatus,
)
from app.repositories.classroom_repository import ClassroomRepository
from app.services.classroom_service import ClassroomService


@pytest.mark.asyncio
async def test_mute_all_students_repository_updates_only_non_leaders():
    """mute_all_students mutes STUDENT and GUEST participants while sparing HOST and CO_HOST."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    inst_id = uuid.uuid4()
    host_id = uuid.uuid4()
    cohost_id = uuid.uuid4()
    student_id = uuid.uuid4()
    guest_uid = uuid.uuid4()

    try:
        async with session_factory() as db:
            classroom = LiveClassroom(
                institution_id=inst_id,
                instructor_id=host_id,
                title="Live Geometry",
                status=ClassroomStatus.LIVE,
            )
            db.add(classroom)
            await db.flush()

            session = MeetingSession(
                classroom_id=classroom.id,
                session_code="lnx-mute01",
                status=SessionStatus.ACTIVE,
            )
            db.add(session)
            await db.flush()

            db.add_all(
                [
                    ClassroomParticipant(
                        session_id=session.id,
                        user_id=host_id,
                        display_name="Host Teacher",
                        role=ParticipantRole.HOST,
                        admission_status=AdmissionStatus.ADMITTED,
                        is_muted=False,
                    ),
                    ClassroomParticipant(
                        session_id=session.id,
                        user_id=cohost_id,
                        display_name="Co-Host TA",
                        role=ParticipantRole.CO_HOST,
                        admission_status=AdmissionStatus.ADMITTED,
                        is_muted=False,
                    ),
                    ClassroomParticipant(
                        session_id=session.id,
                        user_id=student_id,
                        display_name="Student Ada",
                        role=ParticipantRole.STUDENT,
                        admission_status=AdmissionStatus.ADMITTED,
                        is_muted=False,
                    ),
                    ClassroomParticipant(
                        session_id=session.id,
                        user_id=guest_uid,
                        display_name="Guest Learner",
                        role=ParticipantRole.GUEST,
                        admission_status=AdmissionStatus.ADMITTED,
                        is_muted=False,
                    ),
                ]
            )
            await db.flush()

            repo = ClassroomRepository(db)
            muted_count = await repo.mute_all_students(session.id)
            assert muted_count == 2

            rows = (
                await db.execute(
                    select(ClassroomParticipant).where(ClassroomParticipant.session_id == session.id)
                )
            ).scalars().all()
            by_role = {row.role: row.is_muted for row in rows}
            assert by_role[ParticipantRole.HOST] is False
            assert by_role[ParticipantRole.CO_HOST] is False
            assert by_role[ParticipantRole.STUDENT] is True
            assert by_role[ParticipantRole.GUEST] is True

            # Verify individual mic update restores only that user
            updated = await repo.set_participant_muted(session.id, student_id, False)
            assert updated == 1
            student_row = await repo.get_participant(session.id, student_id)
            assert student_row is not None
            assert student_row.is_muted is False
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_mute_all_participants_service_commits_and_publishes_ws_event():
    """Host mute_all_participants commits DB state before publishing the MUTE_ALL WS event."""
    mock_db = AsyncMock()
    mock_db.commit = AsyncMock()
    service = ClassroomService(db=mock_db)
    service.require_session_access = AsyncMock()
    service.repo.mute_all_students = AsyncMock(return_value=4)

    session_id = uuid.uuid4()
    host_id = uuid.uuid4()

    with patch("app.services.classroom_service.ws_manager.publish_event", new_callable=AsyncMock) as mock_pub:
        count = await service.mute_all_participants(session_id=session_id, host_id=host_id)

    assert count == 4
    service.require_session_access.assert_awaited_once_with(session_id, host_id, host_only=True)
    service.repo.mute_all_students.assert_awaited_once_with(session_id)
    mock_db.commit.assert_awaited_once()
    mock_pub.assert_awaited_once()
    published_session, published_payload = mock_pub.call_args.args
    assert published_session == str(session_id)
    assert published_payload["type"] == "MUTE_ALL"
    assert published_payload["muted_by"] == str(host_id)


@pytest.mark.asyncio
async def test_mute_all_participants_service_rejects_non_host():
    """Students/non-hosts are rejected before touching DB or publishing MUTE_ALL."""
    mock_db = AsyncMock()
    service = ClassroomService(db=mock_db)
    service.require_session_access = AsyncMock(side_effect=PermissionError("Host only"))
    service.repo.mute_all_students = AsyncMock()

    with patch("app.services.classroom_service.ws_manager.publish_event", new_callable=AsyncMock) as mock_pub:
        with pytest.raises(PermissionError):
            await service.mute_all_participants(session_id=uuid.uuid4(), host_id=uuid.uuid4())

    service.repo.mute_all_students.assert_not_awaited()
    mock_pub.assert_not_awaited()


@pytest.mark.asyncio
async def test_mute_all_http_endpoint_auth_and_permissions(override_deps):
    """POST /sessions/{id}/mute-all enforces auth (401), host-only access (403), and returns 200 for host."""
    session_id = uuid.uuid4()
    host_id = uuid.uuid4()
    student_id = uuid.uuid4()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        unauth_resp = await client.post(f"/api/v1/live/sessions/{session_id}/mute-all")
        assert unauth_resp.status_code == 401

        mock_service = MagicMock()
        mock_service.require_session_access = AsyncMock(side_effect=PermissionError("Host only"))
        mock_service.mute_all_participants = AsyncMock()
        override_deps[require_user_id] = lambda: student_id
        override_deps[get_classroom_service] = lambda: mock_service

        student_resp = await client.post(f"/api/v1/live/sessions/{session_id}/mute-all")
        assert student_resp.status_code == 403
        mock_service.mute_all_participants.assert_not_awaited()

        mock_service.require_session_access = AsyncMock()
        mock_service.mute_all_participants = AsyncMock(return_value=3)
        override_deps[require_user_id] = lambda: host_id

        host_resp = await client.post(f"/api/v1/live/sessions/{session_id}/mute-all")
        assert host_resp.status_code == 200
        payload = host_resp.json()
        assert payload["success"] is True
        assert payload["data"]["muted_count"] == 3


@pytest.mark.asyncio
async def test_ws_mute_all_blocks_student_and_allows_mic_state_broadcast():
    """Student WS MUTE_ALL commands are ignored while MIC_STATE broadcasts PARTICIPANT_MUTE_UPDATE."""
    from app.api.v1.endpoints.ws import classroom_websocket_endpoint

    session_id = str(uuid.uuid4())
    ws = AsyncMock()
    ws.receive_text = AsyncMock(
        side_effect=[
            json.dumps({"type": "MUTE_ALL"}),
            json.dumps({"type": "MIC_STATE", "is_muted": True}),
            WebSocketDisconnect(code=1000),
        ]
    )

    with patch("app.api.v1.endpoints.ws.settings.ENVIRONMENT", "test"), \
         patch("app.api.v1.endpoints.ws.ws_manager.connect", new_callable=AsyncMock), \
         patch("app.api.v1.endpoints.ws.ws_manager.disconnect", new_callable=AsyncMock), \
         patch("app.api.v1.endpoints.ws.ws_manager.publish_event", new_callable=AsyncMock) as mock_pub:
        await classroom_websocket_endpoint(ws, session_id, ticket="test_ticket_student")

    mock_pub.assert_awaited_once()
    event = mock_pub.call_args.args[1]
    assert event["type"] == "PARTICIPANT_MUTE_UPDATE"
    assert event["user_id"] == "test_ticket_student"
    assert event["is_muted"] is True


@pytest.mark.asyncio
async def test_ws_mute_all_allows_host_jwt_ticket():
    """Host JWT ticket sending MUTE_ALL over WS invokes ClassroomService.mute_all_participants."""
    import jwt
    from app.api.v1.endpoints.ws import classroom_websocket_endpoint
    from app.core.config import settings

    host_id = str(uuid.uuid4())
    session_id = str(uuid.uuid4())
    token = jwt.encode(
        {
            "user_id": host_id,
            "display_name": "Host",
            "role": "HOST",
            "admission_status": "ADMITTED",
            "session_id": session_id,
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    ws = AsyncMock()
    ws.receive_text = AsyncMock(
        side_effect=[
            json.dumps({"type": "MUTE_ALL"}),
            WebSocketDisconnect(code=1000),
        ]
    )

    fake_session = MagicMock(id=uuid.UUID(session_id), classroom_id=uuid.uuid4(), classroom=MagicMock(institution_id=uuid.uuid4(), course_id=None))
    mock_service_instance = MagicMock()
    mock_service_instance.repo = MagicMock()
    mock_service_instance.repo.get_session_by_id = AsyncMock(return_value=fake_session)
    mock_service_instance._ensure_classroom_modules = AsyncMock()
    mock_service_instance.mute_all_participants = AsyncMock(return_value=2)

    mock_db_cm = AsyncMock()
    mock_db_cm.__aenter__ = AsyncMock(return_value=AsyncMock())
    mock_db_cm.__aexit__ = AsyncMock(return_value=False)

    with patch("app.api.v1.endpoints.ws.AsyncSessionLocal", return_value=mock_db_cm), \
         patch("app.api.v1.endpoints.ws.ClassroomService", return_value=mock_service_instance), \
         patch("app.api.v1.endpoints.ws.ws_manager.connect", new_callable=AsyncMock), \
         patch("app.api.v1.endpoints.ws.ws_manager.disconnect", new_callable=AsyncMock), \
         patch("app.api.v1.endpoints.ws.ensure_tenant_module_enabled", new_callable=AsyncMock):
        await classroom_websocket_endpoint(ws, session_id, ticket=token)

    mock_service_instance.mute_all_participants.assert_awaited_once_with(
        session_id=uuid.UUID(session_id),
        host_id=uuid.UUID(host_id),
    )
