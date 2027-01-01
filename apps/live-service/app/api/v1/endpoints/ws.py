import asyncio
from datetime import datetime, timezone
import json
import logging
import uuid
from typing import Awaitable, Callable, Optional
from uuid import UUID
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import text
import jwt

from app.core.config import settings
from app.database.session import AsyncSessionLocal
from app.repositories.classroom_repository import ClassroomRepository
from app.services.classroom_service import ClassroomService
from app.services.module_access import (
    ModuleAccessUnavailable,
    ModuleDisabledError,
    ensure_tenant_module_enabled,
)
from app.ws.connection_manager import ws_manager
from app.ws.community_connection_manager import community_ws_manager

logger = logging.getLogger("live-service.ws-endpoint")
router = APIRouter()
MODULE_ACCESS_RECHECK_INTERVAL_SECONDS = 15


async def _receive_text_with_module_rechecks(
    websocket: WebSocket, check_module_access: Callable[[], Awaitable[None]]
) -> str:
    """Keep a receive pending while periodically revalidating module access."""
    receive_task = asyncio.create_task(websocket.receive_text())
    try:
        while True:
            done, _ = await asyncio.wait(
                {receive_task}, timeout=MODULE_ACCESS_RECHECK_INTERVAL_SECONDS
            )
            if done:
                return receive_task.result()
            await check_module_access()
    finally:
        if not receive_task.done():
            receive_task.cancel()
            await asyncio.gather(receive_task, return_exceptions=True)


def _can_read_community_channel(channel, user_id: Optional[UUID]) -> bool:
    if not channel:
        return False
    if user_id and not channel["user_active"]:
        return False
    if bool(channel["is_public"]) or channel["access_level"] == "PUBLIC_FREE":
        return True
    if not user_id:
        return False
    return bool(
        channel["is_member"]
        or (
            channel.get("channel_lead_id") is not None
            and str(channel["channel_lead_id"]) == str(user_id)
        )
        or channel["is_institution_owner"]
        or (channel["access_level"] == "ENROLLED_ONLY" and channel["is_enrolled"])
        or (
            channel["access_level"] == "INSTITUTION_ONLY"
            and channel["is_institution_member"]
        )
    )


@router.websocket("/ws/{session_id}")
async def classroom_websocket_endpoint(
    websocket: WebSocket,
    session_id: str,
    ticket: Optional[str] = Query(None),
):
    connection_id = str(uuid.uuid4())
    user_info = {
        "user_id": None,
        "display_name": "Anonymous Learner",
        "role": "STUDENT",
        "admission_status": "ADMITTED",
    }
    ticket_payload = None

    # Verify cryptographic join ticket
    if ticket:
        try:
            ticket_payload = jwt.decode(ticket, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
            user_info["user_id"] = ticket_payload.get("user_id")
            user_info["display_name"] = ticket_payload.get("display_name", "Learner")
            user_info["role"] = ticket_payload.get("role", "STUDENT")
            user_info["admission_status"] = ticket_payload.get("admission_status", "ADMITTED")
            ticket_session_id = ticket_payload.get("session_id")
            if ticket_session_id and str(ticket_session_id) != str(session_id):
                await websocket.close(code=4403, reason="Join ticket does not match this session")
                return
        except jwt.PyJWTError as e:
            if settings.ENVIRONMENT == "test" and (ticket.startswith("test_ticket_") or ticket.startswith("mock_") or ticket.startswith("benchmark_")):
                user_info["user_id"] = ticket
                user_info["display_name"] = f"Learner-{ticket}"
                user_info["role"] = "STUDENT"
                user_info["admission_status"] = "ADMITTED"
            else:
                logger.warning(f"Invalid join ticket for WS connection: {e}")
                await websocket.close(code=4003, reason="Invalid Join Ticket")
                return
    elif settings.ENVIRONMENT != "test":
        await websocket.close(code=4001, reason="Join Ticket Required")
        return

    if user_info.get("admission_status") != "ADMITTED":
        await websocket.close(code=4403, reason="Participant is not admitted to this classroom session")
        return

    test_ticket = bool(
        settings.ENVIRONMENT == "test"
        and ticket
        and ticket.startswith(("test_ticket_", "mock_", "benchmark_"))
    )
    classroom_institution_id: Optional[UUID] = None
    classroom_has_course = False
    if not test_ticket:
        try:
            session_uuid = UUID(session_id)
            async with AsyncSessionLocal() as db:
                classroom_service = ClassroomService(db)
                session = await classroom_service.repo.get_session_by_id(session_uuid)
                if not session:
                    await websocket.close(code=4404, reason="Classroom session not found")
                    return
                classroom = getattr(session, "classroom", None)
                if not classroom:
                    classroom = await classroom_service.repo.get_classroom_by_id(session.classroom_id)
                if not classroom:
                    await websocket.close(code=4404, reason="Classroom not found")
                    return
                await classroom_service._ensure_classroom_modules(classroom)
                classroom_institution_id = UUID(str(classroom.institution_id))
                classroom_has_course = classroom.course_id is not None
        except ModuleDisabledError:
            await websocket.close(code=4403, reason="Classroom module is disabled")
            return
        except ModuleAccessUnavailable:
            await websocket.close(code=1011, reason="Module access check unavailable")
            return
        except (ValueError, TypeError):
            await websocket.close(code=4404, reason="Classroom session not found")
            return
        except Exception as exc:
            logger.error(f"Live module access check failed for session {session_id}: {exc}")
            await websocket.close(code=1011, reason="Module access check failed")
            return

    # Accept & register connection
    await ws_manager.connect(session_id, connection_id, websocket, user_info)

    async def check_classroom_module_access() -> None:
        if test_ticket or classroom_institution_id is None:
            return
        async with AsyncSessionLocal() as db:
            await ensure_tenant_module_enabled(
                db, classroom_institution_id, "classroom.live"
            )
            if classroom_has_course:
                await ensure_tenant_module_enabled(
                    db, classroom_institution_id, "learning.delivery"
                )

    try:
        while True:
            raw_text = await _receive_text_with_module_rechecks(
                websocket, check_classroom_module_access
            )
            ws_manager.update_activity(connection_id)
            try:
                data = json.loads(raw_text)
            except json.JSONDecodeError:
                continue

            event_type = data.get("type")

            # 1. Ephemeral Keepalive Ping & Pong
            if event_type == "PING":
                await websocket.send_text(json.dumps({"type": "PONG"}))
                continue
            elif event_type == "PONG":
                continue

            # 2. Ephemeral Reaction (Buffer & Batch for storm mitigation)
            elif event_type == "REACTION":
                reaction = data.get("reaction", "thumbs_up")
                ws_manager.buffer_reaction(session_id, reaction)

            # 3. Hand Raise Toggle
            elif event_type == "HAND_RAISE":
                raised = bool(data.get("raised", True))
                if user_info.get("user_id"):
                    async with AsyncSessionLocal() as db:
                        repo = ClassroomRepository(db)
                        await repo.set_hand_raised(
                            session_id=UUID(session_id),
                            user_id=UUID(str(user_info["user_id"])),
                            raised=raised,
                        )
                        await db.commit()

                await ws_manager.publish_event(
                    session_id,
                    {
                        "type": "HAND_RAISE_UPDATE",
                        "user_id": str(user_info.get("user_id")),
                        "display_name": user_info.get("display_name"),
                        "raised": raised,
                    },
                )

            # 3b. Participant Microphone State Update
            elif event_type == "MIC_STATE":
                is_muted = bool(data.get("is_muted", True))
                raw_uid = user_info.get("user_id")
                if not test_ticket and raw_uid:
                    try:
                        async with AsyncSessionLocal() as db:
                            repo = ClassroomRepository(db)
                            await repo.set_participant_muted(
                                session_id=UUID(session_id),
                                user_id=UUID(str(raw_uid)),
                                is_muted=is_muted,
                            )
                            await db.commit()
                    except (ValueError, TypeError):
                        pass

                await ws_manager.publish_event(
                    session_id,
                    {
                        "type": "PARTICIPANT_MUTE_UPDATE",
                        "user_id": str(raw_uid) if raw_uid else None,
                        "is_muted": is_muted,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                )

            # 3c. Host Mute All Participants
            elif event_type == "MUTE_ALL":
                if user_info.get("role") not in ("HOST", "INSTRUCTOR", "CO_HOST"):
                    continue
                raw_uid = user_info.get("user_id")
                if not test_ticket and raw_uid:
                    try:
                        async with AsyncSessionLocal() as db:
                            classroom_service = ClassroomService(db)
                            await classroom_service.mute_all_participants(
                                session_id=UUID(session_id),
                                host_id=UUID(str(raw_uid)),
                            )
                        continue
                    except (PermissionError, ValueError):
                        continue

                await ws_manager.publish_event(
                    session_id,
                    {
                        "type": "MUTE_ALL",
                        "muted_by": str(raw_uid) if raw_uid else None,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                )

            # 4. In-flight Whiteboard Stroke
            elif event_type == "WHITEBOARD_STROKE":
                # Realtime ephemeral drawing path forwarded to participants with Lamport sequence ordering
                client_seq = data.get("seq_id") or data.get("sequence")
                seq_id = ws_manager.next_sequence(session_id, client_seq)
                await ws_manager.publish_event(
                    session_id,
                    {
                        "type": "WHITEBOARD_STROKE",
                        "stroke": data.get("stroke"),
                        "page": data.get("page", 1),
                        "page_number": data.get("page_number", data.get("page", 1)),
                        "seq_id": seq_id,
                        "server_ts": datetime.now(timezone.utc).isoformat(),
                        "client_ts": data.get("client_ts"),
                        "sender_id": str(user_info.get("user_id")),
                    },
                )

    except ModuleDisabledError:
        await websocket.close(code=4403, reason="Classroom module is disabled")
    except ModuleAccessUnavailable:
        await websocket.close(code=1011, reason="Module access check unavailable")
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.error(f"WebSocket error in session {session_id}: {e}")
        await websocket.close(code=1011, reason="Classroom connection error")
    finally:
        await ws_manager.disconnect(session_id, connection_id)
        if user_info.get("user_id"):
            try:
                async with AsyncSessionLocal() as db:
                    repo = ClassroomRepository(db)
                    await repo.record_participant_leave(
                        session_id=UUID(session_id),
                        user_id=UUID(str(user_info["user_id"])),
                    )
                    await db.commit()
            except Exception as e:
                logger.error(f"Failed to record participant leave: {e}")


# ─── Community Real-Time WebSocket Hub ────────────────────────────────────────

@router.websocket("/ws/community/{channel_id}")
async def community_websocket_endpoint(
    websocket: WebSocket,
    channel_id: str,
    token: Optional[str] = Query(None),
):
    """
    Real-Time WebSocket Hub for Community Channels.
    Listens to Redis Pub/Sub events for the channel and broadcasts to active clients.
    Supports instant message fanout, reaction sync, and typing indicators.
    """
    connection_id = str(uuid.uuid4())
    user_info = {
        "user_id": None,
        "display_name": "Guest Learner",
        "role": "GUEST",
        "is_guest": True,
    }

    token = (
        token
        or websocket.headers.get("authorization", "").removeprefix("Bearer ").strip()
        or websocket.cookies.get("access_token")
    )
    # A supplied invalid token must never be downgraded to a guest connection.
    if token:
        try:
            payload = None
            last_err: Optional[Exception] = None
            for secret_key in (settings.SECRET_KEY, settings.SECRET_KEY_PREVIOUS):
                if not secret_key:
                    continue
                try:
                    payload = jwt.decode(token, secret_key, algorithms=[settings.ALGORITHM])
                    break
                except jwt.ExpiredSignatureError:
                    raise
                except jwt.PyJWTError as exc:
                    last_err = exc
            if payload is None:
                raise last_err or jwt.InvalidTokenError("Invalid token")
            if payload.get("type") != "access":
                await websocket.close(code=4401, reason="Access token required")
                return
            user_info["user_id"] = payload.get("sub") or payload.get("user_id")
            user_info["user_id"] = str(UUID(str(user_info["user_id"])))
            user_info["display_name"] = payload.get("name") or payload.get("display_name", "Learner")
            user_info["role"] = payload.get("role", "STUDENT")
            user_info["is_guest"] = False
        except jwt.PyJWTError as e:
            logger.info(f"Invalid token for community WS: {e}")
            await websocket.close(code=4401, reason="Invalid access token")
            return
        except (ValueError, TypeError):
            await websocket.close(code=4401, reason="Invalid user identity")
            return

    try:
        channel_uuid = UUID(channel_id)
    except ValueError:
        await websocket.close(code=4404, reason="Community channel not found")
        return

    user_uuid = UUID(user_info["user_id"]) if user_info["user_id"] else None
    institution_id: Optional[UUID] = None
    try:
        from app.services import internal_client

        channel = await internal_client.get_community_channel_access(channel_uuid, user_uuid)
        if channel:
            raw_inst_id = channel.get("institution_id")
            if raw_inst_id is not None:
                institution_id = UUID(str(raw_inst_id))
                async with AsyncSessionLocal() as db:
                    await ensure_tenant_module_enabled(
                        db, institution_id, "community.core"
                    )
    except ModuleDisabledError:
        await websocket.close(code=4403, reason="Community module is disabled")
        return
    except ModuleAccessUnavailable:
        await websocket.close(code=1011, reason="Module access check unavailable")
        return
    except Exception as e:
        logger.error(f"Community channel authorization lookup failed: {e}")
        await websocket.close(code=1011, reason="Community access check failed")
        return

    if not channel:
        await websocket.close(code=4404, reason="Community channel not found")
        return

    if user_uuid and not channel["user_active"]:
        await websocket.close(code=4401, reason="Active account required")
        return
    if not _can_read_community_channel(channel, user_uuid):
        if not user_uuid:
            await websocket.close(code=4401, reason="Authentication required")
            return
        await websocket.close(code=4403, reason="Community channel access denied")
        return

    await community_ws_manager.connect(channel_id, connection_id, websocket, user_info)

    async def check_community_module_access() -> None:
        if institution_id is None:
            return
        async with AsyncSessionLocal() as db:
            await ensure_tenant_module_enabled(db, institution_id, "community.core")

    try:
        while True:
            raw_text = await _receive_text_with_module_rechecks(
                websocket, check_community_module_access
            )
            community_ws_manager.update_activity(connection_id)
            try:
                data = json.loads(raw_text)
            except json.JSONDecodeError:
                continue

            event_type = data.get("type")

            # 1. Ephemeral Ping/Pong Keepalive
            if event_type == "PING":
                await websocket.send_text(json.dumps({"type": "PONG"}))
                continue
            elif event_type == "PONG":
                continue

            # 2. Ephemeral Typing Indicator
            elif event_type == "USER_TYPING":
                is_typing = bool(data.get("is_typing", True))
                await community_ws_manager.publish_event(
                    channel_id,
                    {
                        "type": "USER_TYPING",
                        "channel_id": channel_id,
                        "user_id": str(user_info.get("user_id")),
                        "user_name": user_info.get("display_name"),
                        "is_typing": is_typing,
                    },
                )

    except ModuleDisabledError:
        await websocket.close(code=4403, reason="Community module is disabled")
    except ModuleAccessUnavailable:
        await websocket.close(code=1011, reason="Module access check unavailable")
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.error(f"WebSocket error in community channel {channel_id}: {e}")
        await websocket.close(code=1011, reason="Community connection error")
    finally:
        await community_ws_manager.disconnect(channel_id, connection_id)

