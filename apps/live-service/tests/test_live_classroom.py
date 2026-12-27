import time
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch
import jwt
import pytest

from app.core.config import settings
from app.models.classroom import (
    AdmissionStatus,
    ClassroomParticipant,
    ClassroomStatus,
    LiveClassroom,
    MeetingSession,
    ParticipantRole,
    SessionStatus,
)
from app.services.classroom_service import ClassroomService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    return session


@pytest.fixture
def classroom_service(mock_db):
    service = ClassroomService(db=mock_db)
    service.repo = MagicMock()
    service.media_provider = MagicMock()
    service.media_provider.generate_token = AsyncMock(return_value="mock_media_token_abc")
    service.media_provider.create_room = AsyncMock()
    service.media_provider.end_room = AsyncMock()
    with patch("app.services.internal_client.is_module_enabled", new_callable=AsyncMock, return_value=True):
        yield service


@pytest.mark.asyncio
async def test_join_ticket_role_assignment_host(classroom_service):
    """Test join ticket gives HOST role and ADMITTED status when instructor joins."""
    instructor_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = None
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": True}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-host12"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.upsert_participant = AsyncMock()

    res = await classroom_service.create_join_ticket(
        classroom_id=classroom_id,
        user_id=instructor_id,
        user_email="instructor@learniox.com",
        display_name="Prof. Ramanujan",
        avatar_url=None,
    )

    assert res["role"] == "HOST"
    assert res["admission_status"] == "ADMITTED"
    assert res["media_token"] == "mock_media_token_abc"

    # Decode and verify HMAC JWT ticket signature
    payload = jwt.decode(res["ticket"], settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    assert payload["role"] == "HOST"
    assert payload["admission_status"] == "ADMITTED"
    assert payload["classroom_id"] == str(classroom_id)


@pytest.mark.asyncio
async def test_join_ticket_role_assignment_student_and_waiting_room(classroom_service):
    """Test student join ticket defaults to WAITING status when waiting room is active."""
    instructor_id = uuid.uuid4()
    student_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = None
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": True}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-class99"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.get_participant = AsyncMock(return_value=None)  # Not previously admitted
    classroom_service.repo.upsert_participant = AsyncMock()

    res = await classroom_service.create_join_ticket(
        classroom_id=classroom_id,
        user_id=student_id,
        user_email="student@learniox.com",
        display_name="Student Bob",
        avatar_url=None,
    )

    assert res["role"] == "STUDENT"
    assert res["admission_status"] == "WAITING"

    payload = jwt.decode(res["ticket"], settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    assert payload["role"] == "STUDENT"
    assert payload["admission_status"] == "WAITING"


@pytest.mark.asyncio
async def test_join_ticket_unauthenticated_guest(classroom_service):
    """Test unauthenticated guest without LMS ID gets GUEST role in WAITING state."""
    instructor_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = None
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": True, "guest_allowed": True}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-class99"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.upsert_participant = AsyncMock()

    res = await classroom_service.create_join_ticket(
        classroom_id=classroom_id,
        user_id=None,
        user_email=None,
        display_name="Auditor Guest",
        avatar_url=None,
    )

    assert res["role"] == "GUEST"
    assert res["admission_status"] == "WAITING"
    assert res["user_id"] is None


@pytest.mark.asyncio
async def test_waiting_room_admission_and_denial(classroom_service):
    """Test host admitting or denying waiting room participants with WS broadcasts."""
    session_id = uuid.uuid4()
    host_id = uuid.uuid4()
    student_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.instructor_id = host_id
    fake_session = MagicMock()
    fake_session.classroom = fake_classroom
    classroom_service.repo.get_session_by_id = AsyncMock(return_value=fake_session)

    classroom_service.repo.update_participant_admission = AsyncMock(return_value=1)

    with patch("app.services.classroom_service.ws_manager.publish_event", new_callable=AsyncMock) as mock_pub:
        # 1. Admit action
        count_admit = await classroom_service.admit_deny_participants(
            session_id=session_id, user_ids=[student_id], action="ADMIT", host_id=host_id
        )
        assert count_admit == 1
        classroom_service.repo.update_participant_admission.assert_called_with(
            session_id, [student_id], AdmissionStatus.ADMITTED
        )
        mock_pub.assert_called_once()
        assert mock_pub.call_args[0][1]["action"] == "ADMIT"

        # 2. Deny action
        mock_pub.reset_mock()
        count_deny = await classroom_service.admit_deny_participants(
            session_id=session_id, user_ids=[student_id], action="DENY", host_id=host_id
        )
        assert count_deny == 1
        classroom_service.repo.update_participant_admission.assert_called_with(
            session_id, [student_id], AdmissionStatus.DENIED
        )
        mock_pub.assert_called_once()
        assert mock_pub.call_args[0][1]["action"] == "DENY"


@pytest.mark.asyncio
async def test_non_owner_cannot_update_classroom(classroom_service):
    classroom_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    attacker_id = uuid.uuid4()
    classroom = MagicMock()
    classroom.instructor_id = owner_id
    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=classroom)
    classroom_service.repo.update_classroom = AsyncMock()

    from app.schemas.classroom import ClassroomUpdateRequest

    with pytest.raises(PermissionError):
        await classroom_service.update_classroom(
            classroom_id,
            ClassroomUpdateRequest(title="Hijacked"),
            instructor_id=attacker_id,
        )

    classroom_service.repo.update_classroom.assert_not_called()


@pytest.mark.asyncio
async def test_non_owner_cannot_start_or_end_session(classroom_service):
    classroom_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    attacker_id = uuid.uuid4()
    classroom = MagicMock()
    classroom.instructor_id = owner_id
    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=classroom)

    with pytest.raises(PermissionError):
        await classroom_service.start_session(classroom_id, host_id=attacker_id)

    session = MagicMock()
    session.classroom_id = classroom_id
    session.classroom = classroom
    classroom_service.repo.get_session_by_id = AsyncMock(return_value=session)
    with pytest.raises(PermissionError):
        await classroom_service.end_session(uuid.uuid4(), host_id=attacker_id)


@pytest.mark.asyncio
async def test_private_session_data_requires_admitted_participant(classroom_service):
    session_id = uuid.uuid4()
    user_id = uuid.uuid4()
    classroom = MagicMock()
    classroom.instructor_id = uuid.uuid4()
    session = MagicMock()
    session.classroom = classroom
    classroom_service.repo.get_session_by_id = AsyncMock(return_value=session)
    classroom_service.repo.get_participant = AsyncMock(return_value=None)

    with pytest.raises(PermissionError):
        await classroom_service.require_session_access(session_id, user_id)

    participant = MagicMock()
    participant.admission_status = AdmissionStatus.ADMITTED
    participant.left_at = None
    classroom_service.repo.get_participant = AsyncMock(return_value=participant)
    assert await classroom_service.require_session_access(session_id, user_id) is session


@pytest.mark.asyncio
async def test_join_ticket_unenrolled_student_denied(classroom_service):
    """Test unenrolled student attempting to join course live classroom is denied (BOLA protection)."""
    instructor_id = uuid.uuid4()
    student_id = uuid.uuid4()
    course_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = course_id
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": True}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-course-class"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.is_user_enrolled = AsyncMock(return_value=False)  # Not enrolled!

    with pytest.raises(PermissionError) as exc_info:
        await classroom_service.create_join_ticket(
            classroom_id=classroom_id,
            user_id=student_id,
            user_email="student@learniox.com",
            display_name="Hacker Bob",
            avatar_url=None,
        )

    assert "Active course enrollment is required" in str(exc_info.value)
    classroom_service.repo.is_user_enrolled.assert_called_once_with(
        user_id=student_id, course_id=course_id
    )


@pytest.mark.asyncio
async def test_join_ticket_enrolled_student_allowed(classroom_service):
    """Test enrolled student is allowed to join course live classroom."""
    instructor_id = uuid.uuid4()
    student_id = uuid.uuid4()
    course_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = course_id
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": False}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-course-class"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.is_user_enrolled = AsyncMock(return_value=True)  # Enrolled!
    classroom_service.repo.upsert_participant = AsyncMock()

    res = await classroom_service.create_join_ticket(
        classroom_id=classroom_id,
        user_id=student_id,
        user_email="student@learniox.com",
        display_name="Enrolled Alice",
        avatar_url=None,
    )

    assert res["role"] == "STUDENT"
    assert res["admission_status"] == "ADMITTED"
    assert res["media_token"] == "mock_media_token_abc"


@pytest.mark.asyncio
async def test_join_ticket_guest_denied_for_course_classroom(classroom_service):
    """Test unauthenticated guest is rejected from joining course live classrooms."""
    instructor_id = uuid.uuid4()
    course_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = course_id
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": True}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-course-class"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)

    with pytest.raises(PermissionError) as exc_info:
        await classroom_service.create_join_ticket(
            classroom_id=classroom_id,
            user_id=None,
            user_email=None,
            display_name="Anonymous Guest",
            avatar_url=None,
        )

    assert "Active course enrollment is required" in str(exc_info.value)


@pytest.mark.asyncio
async def test_waiting_user_withholds_media_token_and_guest_defaults_false(classroom_service):
    """WAITING users must not receive media_token, and guest_allowed defaults to False."""
    instructor_id = uuid.uuid4()
    student_id = uuid.uuid4()
    classroom_id = uuid.uuid4()
    session_id = uuid.uuid4()

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.course_id = None
    fake_classroom.instructor_id = instructor_id
    fake_classroom.settings = {"waiting_room_enabled": True}

    fake_session = MagicMock()
    fake_session.id = session_id
    fake_session.session_code = "lnx-wait-room"

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.get_participant = AsyncMock(return_value=None)
    classroom_service.repo.upsert_participant = AsyncMock()

    # 1. Guest rejected when guest_allowed is omitted
    with pytest.raises(PermissionError, match="Guest learners are not allowed"):
        await classroom_service.create_join_ticket(
            classroom_id=classroom_id,
            user_id=None,
            user_email=None,
            display_name="Guest",
            avatar_url=None,
        )

    # 2. WAITING student gets no media_token
    res = await classroom_service.create_join_ticket(
        classroom_id=classroom_id,
        user_id=student_id,
        user_email="student@learniox.com",
        display_name="Waiting Student",
        avatar_url=None,
    )
    assert res["admission_status"] == "WAITING"
    assert res["media_token"] is None
    classroom_service.media_provider.generate_token.assert_not_called()


@pytest.mark.asyncio
async def test_create_classroom_requires_institution_membership(classroom_service):
    from app.schemas.classroom import ClassroomCreateRequest

    classroom_service.repo.is_institution_member = AsyncMock(return_value=False)
    req = ClassroomCreateRequest(
        institution_id=uuid.uuid4(),
        title="Unauthorized Room",
    )
    with pytest.raises(PermissionError, match="active member of the institution"):
        await classroom_service.create_classroom(req, instructor_id=uuid.uuid4())


@pytest.mark.asyncio
async def test_save_whiteboard_page_requires_session_authorization():
    from fastapi import HTTPException
    from app.api.v1.endpoints.classroom import save_whiteboard_page

    mock_service = MagicMock()
    mock_service.require_session_access = AsyncMock(
        side_effect=PermissionError("Not authorized for this session")
    )
    with pytest.raises(HTTPException) as exc_info:
        await save_whiteboard_page(
            session_id=uuid.uuid4(),
            page_number=1,
            data={"strokes": []},
            user_id=uuid.uuid4(),
            service=mock_service,
        )
    assert exc_info.value.status_code == 403


@pytest.mark.asyncio
async def test_get_classroom_allows_enrolled_student_and_blocks_outsider():
    from datetime import datetime, timezone
    from fastapi import HTTPException
    from app.api.v1.endpoints.classroom import get_classroom

    classroom_id = uuid.uuid4()
    inst_id = uuid.uuid4()
    course_id = uuid.uuid4()
    instructor_id = uuid.uuid4()
    student_id = uuid.uuid4()
    outsider_id = uuid.uuid4()
    now = datetime.now(timezone.utc)

    fake_classroom = MagicMock()
    fake_classroom.id = classroom_id
    fake_classroom.institution_id = inst_id
    fake_classroom.course_id = course_id
    fake_classroom.lesson_id = None
    fake_classroom.instructor_id = instructor_id
    fake_classroom.title = "Live Sync"
    fake_classroom.description = None
    fake_classroom.scheduled_start = None
    fake_classroom.scheduled_end = None
    fake_classroom.actual_start = None
    fake_classroom.actual_end = None
    fake_classroom.status = "LIVE"
    fake_classroom.provider = "dev"
    fake_classroom.settings = {}
    fake_classroom.created_at = now
    fake_classroom.active_session_id = None
    fake_classroom.active_session_code = None
    fake_classroom.sessions = []

    mock_service = MagicMock()
    mock_service.get_classroom = AsyncMock(return_value=fake_classroom)
    mock_service.repo.is_user_enrolled = AsyncMock(return_value=True)
    mock_service.repo.is_institution_member = AsyncMock(return_value=False)

    res = await get_classroom(classroom_id=classroom_id, user_id=student_id, service=mock_service)
    assert res["success"] is True

    mock_service.repo.is_user_enrolled = AsyncMock(return_value=False)
    with pytest.raises(HTTPException) as exc_info:
        await get_classroom(classroom_id=classroom_id, user_id=outsider_id, service=mock_service)
    assert exc_info.value.status_code == 403


@pytest.mark.asyncio
async def test_join_ticket_preserves_denied_status_on_poll(classroom_service):
    from app.models.classroom import AdmissionStatus

    classroom_id = uuid.uuid4()
    student_id = uuid.uuid4()
    fake_classroom = MagicMock(id=classroom_id, course_id=None, instructor_id=uuid.uuid4(), settings={"waiting_room_enabled": True})
    fake_session = MagicMock(id=uuid.uuid4(), session_code="lnx-deny")
    denied_participant = MagicMock(admission_status=AdmissionStatus.DENIED)

    classroom_service.repo.get_classroom_by_id = AsyncMock(return_value=fake_classroom)
    classroom_service.repo.get_active_session_for_classroom = AsyncMock(return_value=fake_session)
    classroom_service.repo.get_participant = AsyncMock(return_value=denied_participant)
    classroom_service.repo.upsert_participant = AsyncMock()
    classroom_service.media_provider.generate_token = AsyncMock()

    res = await classroom_service.create_join_ticket(
        classroom_id=classroom_id,
        user_id=student_id,
        user_email="s@learniox.com",
        display_name="Denied Student",
        avatar_url=None,
    )
    assert res["admission_status"] == "DENIED"
    assert res["media_token"] is None


