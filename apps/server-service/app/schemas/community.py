from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.models.community import (
    CommunityType,
    AccessLevel,
    DiscordCategory,
    MessageContentType,
)


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class CommunityRuleSchema(CamelModel):
    id: Optional[str] = None
    title: str = Field(..., max_length=150)
    description: Optional[str] = None
    position: int = 0


class FacultyAssignee(CamelModel):
    id: str
    name: str
    email: str
    role: str = "INSTRUCTOR"  # OWNER, ADMIN, INSTRUCTOR, TA
    avatar: Optional[str] = None
    assigned_at: Optional[str] = None


class MessageAttachmentSchema(CamelModel):
    id: str
    type: str = "file"  # file, image, code, link, audio
    title: str
    url: str
    size: Optional[str] = None
    extension: Optional[str] = None


class ReplyToSchema(CamelModel):
    id: str
    sender_name: str
    content: str


class CommunityReactionItem(CamelModel):
    emoji: str
    count: int = 0
    has_reacted: bool = False
    users: Optional[List[str]] = None


class CreateCommunityChannelRequest(CamelModel):
    title: str = Field(..., min_length=2, max_length=100)
    slug: Optional[str] = None
    description: Optional[str] = ""
    type: CommunityType = CommunityType.COURSE_CHANNEL
    category: Optional[DiscordCategory] = None
    access_level: Optional[AccessLevel] = None
    is_public: bool = True
    is_free_accessible: bool = True
    is_voice: bool = False
    course_id: Optional[UUID] = None
    course_title: Optional[str] = None
    institution_id: Optional[UUID] = None
    banner_color: Optional[str] = "from-blue-600 to-cyan-700"
    channel_lead_id: Optional[UUID] = None
    rules: Optional[List[CommunityRuleSchema]] = None
    welcome_message: Optional[str] = None


class UpdateCommunityChannelRequest(CamelModel):
    title: Optional[str] = Field(None, min_length=2, max_length=100)
    slug: Optional[str] = None
    description: Optional[str] = None
    type: Optional[CommunityType] = None
    category: Optional[DiscordCategory] = None
    access_level: Optional[AccessLevel] = None
    is_public: Optional[bool] = None
    is_free_accessible: Optional[bool] = None
    is_voice: Optional[bool] = None
    banner_color: Optional[str] = None
    channel_lead_id: Optional[UUID] = None
    rules: Optional[List[CommunityRuleSchema]] = None


class SendCommunityMessageRequest(CamelModel):
    content: str = Field(..., min_length=1)
    content_type: str = "text"  # text, code, file, announcement, audio
    language: Optional[str] = None  # python, typescript, etc.
    reply_to_id: Optional[UUID] = None
    attachments: Optional[List[Dict[str, Any]]] = None


class ToggleReactionRequest(CamelModel):
    emoji: str = Field(..., min_length=1, max_length=16)


class AssignFacultyRequest(CamelModel):
    user_id: UUID
    role: str = "INSTRUCTOR"  # OWNER, ADMIN, INSTRUCTOR, TA


class CommunityMessageResponse(CamelModel):
    id: str
    channel_id: str
    sender_id: Optional[str] = None
    sender_name: str = "Unknown"
    sender_avatar: Optional[str] = None
    sender_role: str = "STUDENT"
    content: str
    content_type: str = "text"
    language: Optional[str] = None
    attachments: Optional[List[Dict[str, Any]]] = None
    reply_to: Optional[ReplyToSchema] = None
    reactions: List[CommunityReactionItem] = []
    created_at: str
    is_pinned: bool = False
    is_edited: bool = False
    read_status: Optional[str] = "sent"


class LastMessageSchema(CamelModel):
    sender_name: str
    text: str
    timestamp: str
    is_unread: bool = False


class CommunityChannelResponse(CamelModel):
    id: str
    title: str
    slug: str
    description: str = ""
    type: str
    access_level: str
    category: str
    is_public: bool = True
    is_free_accessible: bool = True
    is_voice: bool = False

    course_id: Optional[str] = None
    course_title: Optional[str] = None
    course_slug: Optional[str] = None
    course_level: Optional[str] = None
    institution_id: Optional[str] = None
    institution_name: Optional[str] = None

    avatar: Optional[str] = None
    banner_color: Optional[str] = None
    verified: bool = True

    channel_lead: Optional[FacultyAssignee] = None
    assigned_faculty: List[FacultyAssignee] = []

    member_count: int = 1
    online_count: int = 1
    unread_count: int = 0

    last_message: Optional[LastMessageSchema] = None
    pinned_message: Optional[CommunityMessageResponse] = None
    rules: List[CommunityRuleSchema] = []

    is_pinned: bool = False
    is_joined: bool = False
    is_muted: bool = False
    created_at: str


class CommunityChannelListResponse(CamelModel):
    items: List[CommunityChannelResponse]
    total: int


class CommunityMessageListResponse(CamelModel):
    items: List[CommunityMessageResponse]
    total: int
    has_more: bool = False
