from typing import Any, Dict, List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from redis.asyncio import Redis

from app.api.deps import (
    get_current_active_user,
    get_optional_user,
    get_db,
)
from app.cache.redis_client import get_redis
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.community import (
    CommunityChannelResponse,
    CommunityMessageResponse,
    CreateCommunityChannelRequest,
    UpdateCommunityChannelRequest,
    SendCommunityMessageRequest,
    ToggleReactionRequest,
    AssignFacultyRequest,
    FacultyAssignee,
)
from app.services.community_service import CommunityService

router = APIRouter(prefix="/community", tags=["Community & Chat Hub"])


def get_community_service(
    db: AsyncSession = Depends(get_db),
    redis: Optional[Redis] = Depends(get_redis),
) -> CommunityService:
    return CommunityService(db=db, redis=redis)


# ─── Channels ─────────────────────────────────────────────────────────────────

@router.get(
    "/channels",
    response_model=APIResponse[List[CommunityChannelResponse]],
    summary="List Community Channels with unread counts and filters",
)
async def list_channels(
    institution_id: Optional[UUID] = Query(None, description="Filter by Institution UUID"),
    course_id: Optional[UUID] = Query(None, description="Filter by Course UUID"),
    type: Optional[str] = Query(None, description="Filter by channel type e.g. COURSE_CHANNEL"),
    search: Optional[str] = Query(None, description="Search channel title or description"),
    current_user: Optional[User] = Depends(get_optional_user),
    service: CommunityService = Depends(get_community_service),
):
    channels = await service.list_channels(
        institution_id=institution_id,
        course_id=course_id,
        type_filter=type,
        search=search,
        user=current_user,
    )
    return APIResponse.ok(data=channels, message="Channels retrieved successfully")


@router.post(
    "/channels",
    response_model=APIResponse[CommunityChannelResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Create a new Community Channel",
)
async def create_channel(
    payload: CreateCommunityChannelRequest,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    channel = await service.create_channel(payload=payload, creator=current_user)
    return APIResponse.ok(data=channel, message=f"Channel '#{channel.title}' created successfully")


@router.get(
    "/channels/{channel_id}",
    response_model=APIResponse[CommunityChannelResponse],
    summary="Get Channel Details by ID",
)
async def get_channel_details(
    channel_id: UUID,
    current_user: Optional[User] = Depends(get_optional_user),
    service: CommunityService = Depends(get_community_service),
):
    channel = await service.get_channel_by_id(channel_id=channel_id, user=current_user)
    return APIResponse.ok(data=channel, message="Channel retrieved successfully")


@router.put(
    "/channels/{channel_id}",
    response_model=APIResponse[CommunityChannelResponse],
    summary="Update Channel Details",
)
async def update_channel(
    channel_id: UUID,
    payload: UpdateCommunityChannelRequest,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    channel = await service.update_channel(channel_id=channel_id, payload=payload, user=current_user)
    return APIResponse.ok(data=channel, message="Channel updated successfully")


@router.delete(
    "/channels/{channel_id}",
    response_model=APIResponse[bool],
    summary="Delete Community Channel",
)
async def delete_channel(
    channel_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    success = await service.delete_channel(channel_id=channel_id, user=current_user)
    return APIResponse.ok(data=success, message="Channel deleted successfully")


# ─── Messages ─────────────────────────────────────────────────────────────────

@router.get(
    "/channels/{channel_id}/messages",
    response_model=APIResponse[List[CommunityMessageResponse]],
    summary="Get Channel Messages History",
)
async def list_channel_messages(
    channel_id: UUID,
    limit: int = Query(50, ge=1, le=100),
    before_id: Optional[UUID] = Query(None, description="Cursor for pagination"),
    current_user: Optional[User] = Depends(get_optional_user),
    service: CommunityService = Depends(get_community_service),
):
    messages = await service.list_messages(
        channel_id=channel_id,
        limit=limit,
        before_id=before_id,
        user=current_user,
    )
    return APIResponse.ok(data=messages, message="Messages retrieved successfully")


@router.post(
    "/channels/{channel_id}/messages",
    response_model=APIResponse[CommunityMessageResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Send a message in a channel (persists & fans out via Redis)",
)
async def send_channel_message(
    channel_id: UUID,
    payload: SendCommunityMessageRequest,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    message = await service.send_message(
        channel_id=channel_id,
        payload=payload,
        sender=current_user,
    )
    return APIResponse.ok(data=message, message="Message sent successfully")


@router.delete(
    "/channels/{channel_id}/messages",
    response_model=APIResponse[int],
    summary="Clear Chat History in Channel",
)
async def clear_channel_messages(
    channel_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    deleted_count = await service.clear_channel_messages(channel_id=channel_id, user=current_user)
    return APIResponse.ok(data=deleted_count, message=f"Cleared {deleted_count} messages")


# ─── Reactions & Pinning ──────────────────────────────────────────────────────

@router.post(
    "/messages/{message_id}/reactions",
    response_model=APIResponse[Dict[str, Any]],
    summary="Atomic Toggle Emoji Reaction on a Message",
)
async def toggle_reaction(
    message_id: UUID,
    payload: ToggleReactionRequest,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    result = await service.toggle_reaction(
        message_id=message_id,
        emoji=payload.emoji,
        user=current_user,
    )
    return APIResponse.ok(data=result, message="Reaction updated successfully")


@router.post(
    "/messages/{message_id}/pin",
    response_model=APIResponse[Dict[str, Any]],
    summary="Pin or Unpin a Message",
)
async def toggle_pin_message(
    message_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    result = await service.toggle_pin_message(message_id=message_id, user=current_user)
    return APIResponse.ok(data=result, message="Message pin state toggled")


# ─── Channel Memberships & Roles ──────────────────────────────────────────────

@router.post(
    "/channels/{channel_id}/join",
    response_model=APIResponse[bool],
    summary="Join a Channel",
)
async def join_channel(
    channel_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    success = await service.join_channel(channel_id=channel_id, user=current_user)
    return APIResponse.ok(data=success, message="Joined channel successfully")


@router.post(
    "/channels/{channel_id}/leave",
    response_model=APIResponse[bool],
    summary="Leave a Channel",
)
async def leave_channel(
    channel_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    success = await service.leave_channel(channel_id=channel_id, user=current_user)
    return APIResponse.ok(data=success, message="Left channel successfully")


@router.post(
    "/channels/{channel_id}/mute",
    response_model=APIResponse[Dict[str, bool]],
    summary="Toggle Mute Channel Notifications",
)
async def toggle_mute_channel(
    channel_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    is_muted = await service.toggle_mute(channel_id=channel_id, user=current_user)
    return APIResponse.ok(data={"is_muted": is_muted}, message="Channel mute state updated")


@router.post(
    "/channels/{channel_id}/faculty",
    response_model=APIResponse[FacultyAssignee],
    summary="Assign Instructor or TA to Channel",
)
async def assign_faculty(
    channel_id: UUID,
    payload: AssignFacultyRequest,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    faculty = await service.assign_faculty(
        channel_id=channel_id,
        faculty_user_id=payload.user_id,
        role=payload.role,
        admin_user=current_user,
    )
    return APIResponse.ok(data=faculty, message="Faculty assigned successfully")


@router.delete(
    "/channels/{channel_id}/faculty/{user_id}",
    response_model=APIResponse[bool],
    summary="Remove Faculty Assignment from Channel",
)
async def remove_faculty(
    channel_id: UUID,
    user_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CommunityService = Depends(get_community_service),
):
    success = await service.remove_faculty(
        channel_id=channel_id,
        faculty_user_id=user_id,
        admin_user=current_user,
    )
    return APIResponse.ok(data=success, message="Faculty removed successfully")
