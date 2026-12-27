import asyncio
import json
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch
import pytest

from app.models.classroom import (
    AdmissionStatus,
    AttendanceRecord,
    AttendanceStatus,
    ClassroomParticipant,
    MeetingSession,
    ParticipantRole,
)
from app.services.classroom_service import ClassroomService
from app.ws.connection_manager import ClassroomConnectionManager
from app.api.v1.endpoints.ws import _can_read_community_channel


@pytest.fixture
def mock_websocket():
    ws = AsyncMock()
    ws.accept = AsyncMock()
    ws.send_text = AsyncMock()
    return ws


@pytest.fixture
def connection_manager():
    mgr = ClassroomConnectionManager()
    mgr.redis_pool = None  # in-memory mode for unit test
    return mgr


@pytest.mark.asyncio
async def test_ws_connection_lifecycle(connection_manager, mock_websocket):
    """Test connecting and disconnecting WebSockets within session room."""
    session_id = "test-session-123"
    conn_id = "conn-abc-456"
    user_info = {"user_id": str(uuid.uuid4()), "display_name": "Alice"}

    # 1. Connect
    await connection_manager.connect(session_id, conn_id, mock_websocket, user_info)
    assert session_id in connection_manager.active_rooms
    assert conn_id in connection_manager.active_rooms[session_id]
    mock_websocket.accept.assert_called_once()

    # 2. Local broadcast
    test_event = {"type": "CHAT_MESSAGE", "content": "Hello class!"}
    await connection_manager.broadcast_local(session_id, test_event)
    mock_websocket.send_text.assert_called_with(json.dumps(test_event))

    # 3. Disconnect
    await connection_manager.disconnect(session_id, conn_id)
    assert session_id not in connection_manager.active_rooms
    assert conn_id not in connection_manager.connection_meta


@pytest.mark.asyncio
async def test_reaction_storm_batching(connection_manager, mock_websocket):
    """Test reaction buffering aggregates bursts into a single batch event."""
    session_id = "session-storm-789"
    conn_id = "conn-789"
    user_info = {"user_id": str(uuid.uuid4()), "display_name": "Bob"}

    await connection_manager.connect(session_id, conn_id, mock_websocket, user_info)

    # Buffer rapid reaction burst
    connection_manager.buffer_reaction(session_id, "🔥")
    connection_manager.buffer_reaction(session_id, "🔥")
    connection_manager.buffer_reaction(session_id, "👏")
    connection_manager.buffer_reaction(session_id, "❤️")
    connection_manager.buffer_reaction(session_id, "🔥")

    assert connection_manager.reaction_buffer[session_id]["🔥"] == 3
    assert connection_manager.reaction_buffer[session_id]["👏"] == 1
    assert connection_manager.reaction_buffer[session_id]["❤️"] == 1

    # Flush reaction buffer manually to test aggregation broadcast
    batch = connection_manager.reaction_buffer.pop(session_id, {})
    event = {
        "type": "REACTIONS_BATCH",
        "reactions": batch,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    await connection_manager.broadcast_local(session_id, event)

    mock_websocket.send_text.assert_called()
    sent_payload = json.loads(mock_websocket.send_text.call_args[0][0])
    assert sent_payload["type"] == "REACTIONS_BATCH"
    assert sent_payload["reactions"]["🔥"] == 3
    assert sent_payload["reactions"]["👏"] == 1

    await connection_manager.disconnect(session_id, conn_id)


@pytest.mark.asyncio
async def test_whiteboard_stroke_synchronization(connection_manager, mock_websocket):
    """Test real-time whiteboard stroke broadcasting across connected room participants."""
    session_id = "whiteboard-session"
    conn_id = "conn-wb"
    user_info = {"user_id": str(uuid.uuid4()), "display_name": "Teacher"}

    await connection_manager.connect(session_id, conn_id, mock_websocket, user_info)

    stroke_event = {
        "type": "WHITEBOARD_STROKE",
        "page_number": 1,
        "stroke": {"tool": "pen", "color": "#ff0000", "points": [[10, 10], [20, 20]]},
        "sender_id": user_info["user_id"],
    }

    await connection_manager.broadcast_local(session_id, stroke_event)
    mock_websocket.send_text.assert_called_with(json.dumps(stroke_event))

    await connection_manager.disconnect(session_id, conn_id)


@pytest.mark.asyncio
async def test_attendance_reconciliation_computation():
    """Test automated attendance status calculation based on session duration."""
    session_id = uuid.uuid4()
    mock_db = AsyncMock()
    service = ClassroomService(db=mock_db)
    service.repo = MagicMock()

    now = datetime.now(timezone.utc)
    started_at = now - timedelta(minutes=60)
    ended_at = now

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.started_at = started_at
    fake_session.ended_at = ended_at
    fake_session.classroom = None

    # Student 1: Attended 50 min / 60 min (83.3%) -> PRESENT
    student1_id = uuid.uuid4()
    p1 = MagicMock()
    p1.user_id = student1_id
    p1.role = ParticipantRole.STUDENT
    p1.total_seconds = 3000
    p1.joined_at = started_at
    p1.left_at = ended_at

    # Student 2: Attended 35 min / 60 min (58.3%) -> LATE
    student2_id = uuid.uuid4()
    p2 = MagicMock()
    p2.user_id = student2_id
    p2.role = ParticipantRole.STUDENT
    p2.total_seconds = 2100
    p2.joined_at = started_at
    p2.left_at = ended_at

    # Student 3: Attended 3 min / 60 min (5%) -> ABSENT
    student3_id = uuid.uuid4()
    p3 = MagicMock()
    p3.user_id = student3_id
    p3.role = ParticipantRole.STUDENT
    p3.total_seconds = 180
    p3.joined_at = started_at
    p3.left_at = ended_at

    service.repo.get_session_by_id = AsyncMock(return_value=fake_session)
    service.repo.list_participants = AsyncMock(return_value=[p1, p2, p3])
    service.repo.save_attendance_record = AsyncMock(side_effect=lambda r: r)

    records = await service.reconcile_attendance(session_id)

    assert len(records) == 3
    assert records[0].status == AttendanceStatus.PRESENT
    assert records[0].attendance_percentage >= 75.0
    assert records[1].status == AttendanceStatus.LATE
    assert records[2].status == AttendanceStatus.ABSENT


@pytest.mark.asyncio
async def test_redis_room_subscriber_recovery():
    """Test that _redis_room_subscriber survives a Redis disconnection and reconnects with backoff."""
    mgr = ClassroomConnectionManager()
    session_id = "recovery-session"
    conn_id = "conn-rec"
    mock_ws = AsyncMock()
    user_info = {"user_id": str(uuid.uuid4()), "display_name": "Charlie"}

    mgr.active_rooms[session_id] = {conn_id: (mock_ws, user_info)}

    # Mock Redis client: failure on first subscribe, success on second
    mock_redis = MagicMock()
    mock_pubsub_fail = AsyncMock()
    mock_pubsub_fail.subscribe = AsyncMock(side_effect=ConnectionError("Redis connection lost"))
    mock_pubsub_fail.unsubscribe = AsyncMock()
    mock_pubsub_fail.aclose = AsyncMock()

    mock_pubsub_ok = AsyncMock()
    mock_pubsub_ok.subscribe = AsyncMock()
    mock_pubsub_ok.unsubscribe = AsyncMock()
    mock_pubsub_ok.aclose = AsyncMock()

    async def sample_messages():
        yield {"type": "message", "data": json.dumps({"type": "TEST_RECONNECT", "status": "ok"})}
        # Remove room to exit loop
        mgr.active_rooms.pop(session_id, None)

    mock_pubsub_ok.listen = sample_messages

    call_count = 0
    def mock_pubsub_factory():
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return mock_pubsub_fail
        return mock_pubsub_ok

    mock_redis.pubsub = mock_pubsub_factory
    mock_redis.aclose = AsyncMock()
    mgr.get_redis = MagicMock(return_value=mock_redis)

    ready_event = asyncio.Event()
    with patch("asyncio.sleep", new_callable=AsyncMock):
        await mgr._redis_room_subscriber(session_id, ready_event)

    assert call_count >= 2
    mock_ws.send_text.assert_called()
    sent_data = json.loads(mock_ws.send_text.call_args[0][0])
    assert sent_data["type"] == "TEST_RECONNECT"


@pytest.mark.asyncio
async def test_connection_manager_shutdown_clean():
    """Test that connection manager shutdown cleanly cancels and awaits all pubsub tasks."""
    mgr = ClassroomConnectionManager()

    async def dummy_worker():
        try:
            while True:
                await asyncio.sleep(0.1)
        except asyncio.CancelledError:
            pass

    task1 = asyncio.create_task(dummy_worker())
    task2 = asyncio.create_task(dummy_worker())
    mgr.pubsub_tasks["room-1"] = task1
    mgr.pubsub_tasks["room-2"] = task2

    await mgr.shutdown()

    assert task1.cancelled() or task1.done()
    assert task2.cancelled() or task2.done()
    assert len(mgr.pubsub_tasks) == 0


def test_private_community_channel_requires_member_or_enrollment():
    user_id = uuid.uuid4()
    base = {
        "is_public": False,
        "access_level": "INVITE_ONLY",
        "channel_lead_id": None,
        "is_member": False,
        "is_enrolled": False,
        "is_institution_member": False,
        "is_institution_owner": False,
        "user_active": True,
    }
    assert _can_read_community_channel(base, None) is False
    assert _can_read_community_channel(base, user_id) is False
    assert _can_read_community_channel({**base, "is_member": True}, user_id) is True
    assert _can_read_community_channel(
        {**base, "access_level": "ENROLLED_ONLY", "is_enrolled": True}, user_id
    ) is True
    assert _can_read_community_channel({**base, "is_public": True}, None) is True
    assert _can_read_community_channel(
        {**base, "is_member": True, "user_active": False}, user_id
    ) is False


@pytest.mark.asyncio
async def test_live_service_does_not_trust_bare_user_id_header():
    from app.api.deps import get_current_user_id

    user_id = uuid.uuid4()
    result = await get_current_user_id(
        x_user_id=str(user_id), x_internal_key=None, authorization=None
    )

    assert result is None


@pytest.mark.asyncio
async def test_ws_rejects_waiting_user_and_debug_bypass_outside_test_env():
    import jwt
    from app.api.v1.endpoints.ws import classroom_websocket_endpoint
    from app.core.config import settings

    session_id = str(uuid.uuid4())
    waiting_ticket = jwt.encode(
        {
            "user_id": str(uuid.uuid4()),
            "session_id": session_id,
            "admission_status": "WAITING",
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    ws_waiting = AsyncMock()
    await classroom_websocket_endpoint(ws_waiting, session_id, ticket=waiting_ticket)
    ws_waiting.close.assert_awaited_once_with(
        code=4403, reason="Participant is not admitted to this classroom session"
    )

    ws_bypass = AsyncMock()
    with patch("app.api.v1.endpoints.ws.settings.ENVIRONMENT", "production"), \
         patch("app.api.v1.endpoints.ws.settings.DEBUG", True):
        await classroom_websocket_endpoint(ws_bypass, session_id, ticket="test_ticket_bypass")
    ws_bypass.close.assert_awaited_once_with(code=4003, reason="Invalid Join Ticket")


@pytest.mark.asyncio
async def test_ws_whiteboard_stroke_succeeds_without_name_error():
    from fastapi import WebSocketDisconnect
    from app.api.v1.endpoints.ws import classroom_websocket_endpoint

    session_id = str(uuid.uuid4())
    ws = AsyncMock()
    ws.receive_text = AsyncMock(
        side_effect=[
            json.dumps({"type": "WHITEBOARD_STROKE", "stroke": {"x": 1}, "page": 1}),
            WebSocketDisconnect(code=1000),
        ]
    )

    with patch("app.api.v1.endpoints.ws.settings.ENVIRONMENT", "test"), \
         patch("app.api.v1.endpoints.ws.ws_manager.connect", new_callable=AsyncMock), \
         patch("app.api.v1.endpoints.ws.ws_manager.disconnect", new_callable=AsyncMock), \
         patch("app.api.v1.endpoints.ws.ws_manager.publish_event", new_callable=AsyncMock) as mock_pub:
        await classroom_websocket_endpoint(ws, session_id, ticket="test_ticket_wb")

    mock_pub.assert_awaited_once()
    published_event = mock_pub.call_args[0][1]
    assert published_event["type"] == "WHITEBOARD_STROKE"
    assert isinstance(published_event["server_ts"], str) and len(published_event["server_ts"]) > 0


@pytest.mark.asyncio
async def test_internal_client_uses_internal_key_and_caches():
    from app.services import internal_client
    from app.core.config import settings

    inst_id = uuid.uuid4()
    mock_redis = AsyncMock()
    mock_redis.get = AsyncMock(side_effect=[None, json.dumps({"is_enabled": False})])
    mock_redis.set = AsyncMock()
    mock_redis.aclose = AsyncMock()

    mock_http_resp = MagicMock()
    mock_http_resp.raise_for_status = MagicMock()
    mock_http_resp.json = MagicMock(return_value={"success": True, "data": {"is_enabled": False}})

    mock_http_client = AsyncMock()
    mock_http_client.__aenter__ = AsyncMock(return_value=mock_http_client)
    mock_http_client.__aexit__ = AsyncMock(return_value=False)
    mock_http_client.get = AsyncMock(return_value=mock_http_resp)

    test_key = uuid.uuid4().hex
    with patch.object(internal_client, "_get_redis", new_callable=AsyncMock, return_value=mock_redis), \
         patch.object(settings, "INTERNAL_API_KEY", test_key), \
         patch("httpx.AsyncClient", return_value=mock_http_client):
        first = await internal_client.is_module_enabled(inst_id, "classroom.live")
        second = await internal_client.is_module_enabled(inst_id, "classroom.live")

    assert first is False
    assert second is False
    mock_http_client.get.assert_awaited_once()
    assert mock_http_client.get.call_args.kwargs["headers"]["X-Internal-Key"] == test_key
    mock_redis.set.assert_awaited_once()


@pytest.mark.asyncio
async def test_live_ready_503_and_prod_500_redaction(monkeypatch):
    from app.core.config import settings
    from app.main import global_exception_handler, live_readiness, ws_manager

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "DEBUG", False)
    monkeypatch.setattr(ws_manager, "redis_pool", None)

    with patch("app.main.engine") as mock_engine:
        mock_conn = AsyncMock()
        mock_conn.execute = AsyncMock()
        mock_ctx = AsyncMock()
        mock_ctx.__aenter__ = AsyncMock(return_value=mock_conn)
        mock_ctx.__aexit__ = AsyncMock(return_value=False)
        mock_engine.connect = MagicMock(return_value=mock_ctx)
        resp = await live_readiness()

    assert resp.status_code == 503

    fake_req = MagicMock()
    err_resp = await global_exception_handler(fake_req, RuntimeError("internal-secret-dsn"))
    assert err_resp.status_code == 500
    assert b"internal-secret-dsn" not in err_resp.body


@pytest.mark.asyncio
async def test_community_ws_authenticates_from_httponly_cookie():
    import jwt
    from fastapi import WebSocketDisconnect
    from app.api.v1.endpoints.ws import community_websocket_endpoint
    from app.core.config import settings

    user_id = str(uuid.uuid4())
    channel_id = str(uuid.uuid4())
    access_cookie = jwt.encode(
        {"sub": user_id, "type": "access", "role": "STUDENT", "name": "Alice"},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    mock_ws = MagicMock()
    mock_ws.headers = {}
    mock_ws.cookies = {"access_token": access_cookie}
    mock_ws.close = AsyncMock()
    mock_ws.accept = AsyncMock()
    mock_ws.receive_text = AsyncMock(side_effect=WebSocketDisconnect(code=1000))

    with patch("app.services.internal_client.get_community_channel_access", new=AsyncMock(return_value={
        "id": channel_id,
        "institution_id": None,
        "is_public": False,
        "access_level": "PRIVATE",
        "is_member": True,
        "user_active": True,
        "is_enrolled": True,
        "is_institution_member": True,
    })), patch("app.ws.community_connection_manager.community_ws_manager.connect", new=AsyncMock()) as mock_connect, patch(
        "app.ws.community_connection_manager.community_ws_manager.disconnect", new=AsyncMock()
    ):
        await community_websocket_endpoint(mock_ws, channel_id=channel_id, token=None)

    mock_ws.close.assert_not_called()
    mock_connect.assert_awaited_once()
    connected_user = mock_connect.call_args.kwargs.get("user_info") or mock_connect.call_args.args[3]
    assert connected_user["user_id"] == user_id
    assert connected_user["is_guest"] is False



