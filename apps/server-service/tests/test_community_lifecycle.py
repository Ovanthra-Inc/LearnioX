import json
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch
import pytest

from app.core.exceptions import ForbiddenException, NotFoundException, UnauthorizedException
from app.models.community import (
    CommunityChannel,
    CommunityChannelMember,
    CommunityMessage,
    CommunityReaction,
    CommunityType,
    AccessLevel,
    DiscordCategory,
)
from app.models.enrollment import Enrollment, EnrollmentStatus
from app.models.user import User
from app.schemas.community import (
    CreateCommunityChannelRequest,
    SendCommunityMessageRequest,
    AssignFacultyRequest,
)
from app.services.community_service import CommunityService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    session.commit = AsyncMock()
    return session


@pytest.fixture
def mock_redis():
    redis = AsyncMock()
    redis.publish = AsyncMock()
    return redis


@pytest.fixture
def community_service(mock_db, mock_redis):
    service = CommunityService(db=mock_db, redis=mock_redis)
    service.repo = MagicMock()
    return service


def _make_fake_user(user_id=None, role="STUDENT", name="Test User", email="test@example.com"):
    u = MagicMock(spec=User)
    u.id = user_id or uuid.uuid4()
    u.role = role
    u.name = name
    u.email = email
    u.picture = "https://example.com/avatar.png"
    u.is_active = True
    return u


def _make_fake_channel(channel_id=None, access_level=AccessLevel.PUBLIC_FREE.value, channel_type=CommunityType.COURSE_CHANNEL.value):
    ch = MagicMock(spec=CommunityChannel)
    ch.id = channel_id or uuid.uuid4()
    ch.title = "Full-Stack Web Dev"
    ch.slug = "fullstack-web-dev"
    ch.description = "Test channel"
    ch.type = channel_type
    ch.category = DiscordCategory.COURSE_CHANNELS.value
    ch.access_level = access_level
    ch.is_public = (access_level == AccessLevel.PUBLIC_FREE.value)
    ch.is_free_accessible = True
    ch.is_voice = False
    ch.course_id = uuid.uuid4()
    ch.institution_id = uuid.uuid4()
    ch.channel_lead_id = uuid.uuid4()
    ch.channel_lead = None
    ch.institution = None
    ch.course = None
    ch.members = []
    ch.rules = []
    ch.created_at = datetime.now(timezone.utc)
    ch.banner_color = "from-blue-600 to-cyan-700"
    return ch


# ─── 1. Channel Creation & Access Gates ───────────────────────────────────────

@pytest.mark.asyncio
async def test_channel_creation_with_access_gates(community_service):
    creator = _make_fake_user(role="INSTRUCTOR", name="Instructor Jane")
    channel_id = uuid.uuid4()

    fake_ch = _make_fake_channel(channel_id=channel_id, access_level=AccessLevel.PUBLIC_FREE.value)
    community_service.repo.create_channel = AsyncMock(return_value=fake_ch)
    community_service.repo.get_channel_by_id = AsyncMock(return_value=(fake_ch, None, None))

    req = CreateCommunityChannelRequest(
        title="Modern React 19",
        description="React 19 Hooks and Server Components",
        type=CommunityType.COURSE_CHANNEL,
        is_public=True,
    )

    created = await community_service.create_channel(req, creator)
    assert created.title == "Full-Stack Web Dev"
    community_service.repo.create_channel.assert_awaited_once()


@pytest.mark.asyncio
async def test_enrolled_only_access_gate_rejection(community_service, mock_db):
    """Users who are not enrolled must be rejected with ForbiddenException."""
    student = _make_fake_user(role="STUDENT")
    fake_ch = _make_fake_channel(access_level=AccessLevel.ENROLLED_ONLY.value)

    # Database returns no active enrollment
    mock_db.execute = AsyncMock(return_value=MagicMock(scalars=MagicMock(return_value=MagicMock(first=MagicMock(return_value=None)))))

    with pytest.raises(ForbiddenException):
        await community_service.verify_read_access(fake_ch, student)


@pytest.mark.asyncio
async def test_enrolled_only_access_gate_granted(community_service, mock_db):
    """Active enrolled students can access ENROLLED_ONLY channels."""
    student = _make_fake_user(role="STUDENT")
    fake_ch = _make_fake_channel(access_level=AccessLevel.ENROLLED_ONLY.value)

    fake_enrollment = MagicMock(spec=Enrollment)
    fake_enrollment.status = EnrollmentStatus.ACTIVE
    mock_db.execute = AsyncMock(return_value=MagicMock(scalars=MagicMock(return_value=MagicMock(first=MagicMock(return_value=fake_enrollment)))))

    has_access = await community_service.verify_read_access(fake_ch, student)
    assert has_access is True


# ─── 2. Message Creation, Replies, and Announcement Write Guard ───────────────

@pytest.mark.asyncio
async def test_message_creation_and_redis_fanout(community_service, mock_redis):
    sender = _make_fake_user(role="STUDENT", name="Alice")
    channel_id = uuid.uuid4()
    msg_id = uuid.uuid4()

    fake_ch = _make_fake_channel(channel_id=channel_id, access_level=AccessLevel.PUBLIC_FREE.value)
    community_service.repo.get_channel_by_id = AsyncMock(return_value=(fake_ch, None, None))

    fake_msg = MagicMock(spec=CommunityMessage)
    fake_msg.id = msg_id
    fake_msg.channel_id = channel_id
    fake_msg.sender_id = sender.id
    fake_msg.sender = sender
    fake_msg.sender_role = "STUDENT"
    fake_msg.content = "How do we configure Docker Compose networks?"
    fake_msg.content_type = "text"
    fake_msg.language = None
    fake_msg.reply_to = None
    fake_msg.reactions = []
    fake_msg.attachments = None
    fake_msg.is_pinned = False
    fake_msg.created_at = datetime.now(timezone.utc)

    community_service.repo.create_message = AsyncMock(return_value=fake_msg)

    req = SendCommunityMessageRequest(content="How do we configure Docker Compose networks?")
    resp = await community_service.send_message(channel_id, req, sender)

    assert resp.content == "How do we configure Docker Compose networks?"
    assert resp.sender_role == "STUDENT"

    # Verify Redis publish occurred
    mock_redis.publish.assert_awaited_once()
    call_args = mock_redis.publish.call_args[0]
    assert call_args[0] == f"community:{channel_id}:events"
    published_payload = json.loads(call_args[1])
    assert published_payload["type"] == "COMMUNITY_MESSAGE_NEW"


@pytest.mark.asyncio
async def test_announcement_channel_blocks_student_posts(community_service):
    """Students cannot post in ANNOUNCEMENT_ONLY channels."""
    student = _make_fake_user(role="STUDENT")
    fake_ch = _make_fake_channel(channel_type=CommunityType.ANNOUNCEMENT_ONLY.value)

    with pytest.raises(ForbiddenException):
        await community_service.verify_write_access(fake_ch, student)


@pytest.mark.asyncio
async def test_announcement_channel_allows_instructor_posts(community_service):
    """Instructors can post in ANNOUNCEMENT_ONLY channels."""
    instructor = _make_fake_user(role="INSTRUCTOR")
    fake_ch = _make_fake_channel(channel_type=CommunityType.ANNOUNCEMENT_ONLY.value)

    role = await community_service.verify_write_access(fake_ch, instructor)
    assert role == "INSTRUCTOR"


# ─── 3. Atomic Reaction Toggle ────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_atomic_reaction_toggle_and_redis_broadcast(community_service, mock_redis):
    user = _make_fake_user()
    message_id = uuid.uuid4()
    channel_id = uuid.uuid4()

    fake_msg = MagicMock(spec=CommunityMessage)
    fake_msg.id = message_id
    fake_msg.channel_id = channel_id
    community_service.repo.get_message_by_id = AsyncMock(return_value=fake_msg)

    # First toggle: add reaction
    fake_r = MagicMock(spec=CommunityReaction)
    fake_r.emoji = "🔥"
    fake_r.user_id = user.id

    community_service.repo.toggle_reaction = AsyncMock(return_value=(True, [fake_r]))

    result = await community_service.toggle_reaction(message_id, "🔥", user)
    assert result["has_reacted"] is True
    assert len(result["reactions"]) == 1
    assert result["reactions"][0]["emoji"] == "🔥"
    assert result["reactions"][0]["count"] == 1

    # Verify Redis broadcast
    mock_redis.publish.assert_awaited_once()
    published = json.loads(mock_redis.publish.call_args[0][1])
    assert published["type"] == "COMMUNITY_REACTION_UPDATE"
    assert published["emoji"] == "🔥"


# ─── 4. Faculty Assignment RBAC ───────────────────────────────────────────────

@pytest.mark.asyncio
async def test_faculty_assignment_by_admin(community_service, mock_db):
    admin = _make_fake_user(role="ADMIN")
    target_faculty_id = uuid.uuid4()
    channel_id = uuid.uuid4()

    fake_ch = _make_fake_channel(channel_id=channel_id)
    community_service.repo.get_channel_by_id = AsyncMock(return_value=(fake_ch, None, None))

    fake_target_user = _make_fake_user(user_id=target_faculty_id, name="Dr. Sarah", email="sarah@test.com")
    mock_db.execute = AsyncMock(return_value=MagicMock(scalars=MagicMock(return_value=MagicMock(first=MagicMock(return_value=fake_target_user)))))

    fake_member = MagicMock(spec=CommunityChannelMember)
    fake_member.role = "INSTRUCTOR"
    community_service.repo.assign_faculty = AsyncMock(return_value=fake_member)

    assigned = await community_service.assign_faculty(
        channel_id=channel_id,
        faculty_user_id=target_faculty_id,
        role="INSTRUCTOR",
        admin_user=admin,
    )

    assert assigned.id == str(target_faculty_id)
    assert assigned.role == "INSTRUCTOR"
    community_service.repo.assign_faculty.assert_awaited_once_with(channel_id, target_faculty_id, role="INSTRUCTOR")


@pytest.mark.asyncio
async def test_faculty_assignment_forbidden_for_regular_student(community_service):
    student = _make_fake_user(role="STUDENT")
    fake_ch = _make_fake_channel()
    community_service.repo.get_channel_by_id = AsyncMock(return_value=(fake_ch, None, None))

    with pytest.raises(ForbiddenException):
        await community_service.assign_faculty(
            channel_id=fake_ch.id,
            faculty_user_id=uuid.uuid4(),
            role="INSTRUCTOR",
            admin_user=student,
        )
