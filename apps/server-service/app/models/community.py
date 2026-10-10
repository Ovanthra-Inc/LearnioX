import enum
import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, JSON
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database.base import Base


class CommunityType(str, enum.Enum):
    COURSE_CHANNEL = "COURSE_CHANNEL"
    ANNOUNCEMENT_ONLY = "ANNOUNCEMENT_ONLY"
    STUDY_GROUP = "STUDY_GROUP"
    DOUBT_SOLVING = "DOUBT_SOLVING"
    GENERAL_LOUNGE = "GENERAL_LOUNGE"
    DIRECT_CHAT = "DIRECT_CHAT"


class AccessLevel(str, enum.Enum):
    PUBLIC_FREE = "PUBLIC_FREE"
    ENROLLED_ONLY = "ENROLLED_ONLY"
    INSTITUTION_ONLY = "INSTITUTION_ONLY"
    INVITE_ONLY = "INVITE_ONLY"


class DiscordCategory(str, enum.Enum):
    ANNOUNCEMENTS = "ANNOUNCEMENTS"
    COURSE_CHANNELS = "COURSE_CHANNELS"
    DOUBT_DESKS = "DOUBT_DESKS"
    FACULTY_ONLY = "FACULTY_ONLY"
    VOICE_ROOMS = "VOICE_ROOMS"


class MessageContentType(str, enum.Enum):
    TEXT = "text"
    CODE = "code"
    FILE = "file"
    ANNOUNCEMENT = "announcement"
    AUDIO = "audio"


class CommunityChannel(Base):
    __tablename__ = "community_channels"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(
        UUID(as_uuid=True),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    course_id = Column(
        UUID(as_uuid=True),
        ForeignKey("courses.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title = Column(String(100), nullable=False)
    slug = Column(String(100), index=True, nullable=False)
    description = Column(Text, nullable=True)
    type = Column(String(50), default=CommunityType.COURSE_CHANNEL.value, nullable=False)
    category = Column(String(50), default=DiscordCategory.COURSE_CHANNELS.value, nullable=False)
    access_level = Column(String(50), default=AccessLevel.PUBLIC_FREE.value, nullable=False)
    is_public = Column(Boolean, default=True, nullable=False)
    is_free_accessible = Column(Boolean, default=True, nullable=False)
    is_voice = Column(Boolean, default=False, nullable=False)
    banner_color = Column(String(50), nullable=True)
    channel_lead_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    institution = relationship("Institution")
    course = relationship("Course")
    channel_lead = relationship("User", foreign_keys=[channel_lead_id])
    members = relationship(
        "CommunityChannelMember",
        back_populates="channel",
        cascade="all, delete-orphan",
    )
    messages = relationship(
        "CommunityMessage",
        back_populates="channel",
        cascade="all, delete-orphan",
    )
    rules = relationship(
        "CommunityRule",
        back_populates="channel",
        cascade="all, delete-orphan",
        order_by="CommunityRule.position",
    )


class CommunityChannelMember(Base):
    __tablename__ = "community_channel_members"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    channel_id = Column(
        UUID(as_uuid=True),
        ForeignKey("community_channels.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    role = Column(String(50), default="STUDENT", nullable=False)  # OWNER, INSTRUCTOR, TA, STUDENT, GUEST
    is_muted = Column(Boolean, default=False, nullable=False)
    last_read_at = Column(DateTime(timezone=True), nullable=True)
    joined_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint("channel_id", "user_id", name="uq_channel_user"),
    )

    channel = relationship("CommunityChannel", back_populates="members")
    user = relationship("User")


class CommunityMessage(Base):
    __tablename__ = "community_messages"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    channel_id = Column(
        UUID(as_uuid=True),
        ForeignKey("community_channels.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    sender_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    sender_role = Column(String(50), default="STUDENT", nullable=False)
    content = Column(Text, nullable=False)
    content_type = Column(String(50), default=MessageContentType.TEXT.value, nullable=False)
    language = Column(String(50), nullable=True)  # python, typescript, etc.
    reply_to_id = Column(
        UUID(as_uuid=True),
        ForeignKey("community_messages.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_pinned = Column(Boolean, default=False, nullable=False)
    is_deleted = Column(Boolean, default=False, nullable=False)
    attachments = Column(JSON, nullable=True)  # List of MessageAttachment dicts
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    channel = relationship("CommunityChannel", back_populates="messages")
    sender = relationship("User", foreign_keys=[sender_id])
    reply_to = relationship("CommunityMessage", remote_side=[id])
    reactions = relationship(
        "CommunityReaction",
        back_populates="message",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        Index("idx_community_messages_channel_created", "channel_id", "created_at"),
    )


class CommunityReaction(Base):
    __tablename__ = "community_reactions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    message_id = Column(
        UUID(as_uuid=True),
        ForeignKey("community_messages.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    emoji = Column(String(16), nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint("message_id", "user_id", "emoji", name="uq_message_user_emoji"),
    )

    message = relationship("CommunityMessage", back_populates="reactions")
    user = relationship("User")


class CommunityRule(Base):
    __tablename__ = "community_rules"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    channel_id = Column(
        UUID(as_uuid=True),
        ForeignKey("community_channels.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    title = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    position = Column(Integer, default=0, nullable=False)

    channel = relationship("CommunityChannel", back_populates="rules")
