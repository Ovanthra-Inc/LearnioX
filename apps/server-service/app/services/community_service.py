import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from redis.asyncio import Redis

from app.core.exceptions import (
    ForbiddenException,
    NotFoundException,
    UnauthorizedException,
    ValidationException,
)
from app.models.community import (
    CommunityChannel,
    CommunityChannelMember,
    CommunityMessage,
    CommunityReaction,
    CommunityType,
    AccessLevel,
    DiscordCategory,
    MessageContentType,
)
from app.models.course import Course
from app.models.enrollment import Enrollment, EnrollmentStatus
from app.models.member import InstitutionMember, MemberStatus
from app.models.user import User
from app.repositories.community_repository import CommunityRepository
from app.schemas.community import (
    CommunityChannelResponse,
    CommunityMessageResponse,
    CommunityReactionItem,
    FacultyAssignee,
    LastMessageSchema,
    MessageAttachmentSchema,
    ReplyToSchema,
    CommunityRuleSchema,
    CreateCommunityChannelRequest,
    UpdateCommunityChannelRequest,
    SendCommunityMessageRequest,
)

logger = logging.getLogger("server-service.community")


class CommunityService:
    def __init__(self, db: AsyncSession, redis: Optional[Redis] = None):
        self.db = db
        self.redis = redis
        self.repo = CommunityRepository(db)

    # ─── Redis Pub/Sub Helper ─────────────────────────────────────────────────
    async def _publish_event(self, channel_id: str, event_type: str, data: Dict[str, Any]) -> None:
        if self.redis is None:
            return
        payload = {
            "type": event_type,
            "channel_id": channel_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **data,
        }
        try:
            await self.redis.publish(f"community:{channel_id}:events", json.dumps(payload))
        except Exception as e:
            logger.warning(f"Failed to publish community event to Redis: {e}")

    # ─── Access Verification ──────────────────────────────────────────────────
    async def verify_read_access(
        self,
        channel: CommunityChannel,
        user: Optional[User] = None,
    ) -> bool:
        """Verify if a user (or anonymous guest) can read channel messages."""
        if channel.is_public or channel.access_level == AccessLevel.PUBLIC_FREE.value:
            return True

        if not user:
            raise UnauthorizedException("Authentication required to access this private channel")

        # Root admin bypass
        if user.role in ("SUPERADMIN", "ADMIN"):
            return True

        # Check membership directly
        for m in channel.members:
            if m.user_id == user.id:
                return True

        if channel.access_level == AccessLevel.ENROLLED_ONLY.value and channel.course_id:
            # Check enrollment
            stmt = select(Enrollment).where(
                Enrollment.user_id == user.id,
                Enrollment.course_id == channel.course_id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
            res = await self.db.execute(stmt)
            if res.scalars().first():
                return True

        if channel.access_level == AccessLevel.INSTITUTION_ONLY.value and channel.institution_id:
            # Check institution member
            stmt = select(InstitutionMember).where(
                InstitutionMember.user_id == user.id,
                InstitutionMember.institution_id == channel.institution_id,
                InstitutionMember.status == MemberStatus.ACTIVE,
            )
            res = await self.db.execute(stmt)
            if res.scalars().first():
                return True

        raise ForbiddenException("You do not have permission to view this channel")

    async def verify_write_access(
        self,
        channel: CommunityChannel,
        user: User,
    ) -> str:
        """
        Verify if a user can post to this channel.
        Returns the user's role in this channel (OWNER, INSTRUCTOR, TA, STUDENT).
        """
        if channel.type == CommunityType.ANNOUNCEMENT_ONLY.value:
            # Only channel lead, institution admin, or instructor can post
            user_member = next((m for m in channel.members if m.user_id == user.id), None)
            role = user_member.role if user_member else user.role
            if role not in ("OWNER", "INSTITUTION_ADMIN", "INSTRUCTOR", "ADMIN", "SUPERADMIN"):
                raise ForbiddenException("Only instructors and administrators can post in announcement channels")
            return role

        # Check read access first
        await self.verify_read_access(channel, user)

        # Check if user is muted
        for m in channel.members:
            if m.user_id == user.id and m.is_muted:
                raise ForbiddenException("You are muted in this channel")

        user_member = next((m for m in channel.members if m.user_id == user.id), None)
        return user_member.role if user_member else ("STUDENT" if user.role == "STUDENT" else "INSTRUCTOR")

    # ─── DTO Serialization ────────────────────────────────────────────────────
    def _format_channel_response(
        self,
        channel: CommunityChannel,
        user_member: Optional[CommunityChannelMember] = None,
        last_msg: Optional[CommunityMessage] = None,
        unread_count: int = 0,
        pinned_msg: Optional[CommunityMessage] = None,
        current_user_id: Optional[UUID] = None,
    ) -> CommunityChannelResponse:
        lead_dto = None
        if channel.channel_lead:
            lead_dto = FacultyAssignee(
                id=str(channel.channel_lead.id),
                name=channel.channel_lead.name or "Educator",
                email=channel.channel_lead.email,
                role="OWNER",
                avatar=channel.channel_lead.picture,
            )

        assigned_faculty = []
        for m in channel.members:
            if m.role in ("OWNER", "ADMIN", "INSTRUCTOR", "TA"):
                u = m.user
                if u:
                    assigned_faculty.append(
                        FacultyAssignee(
                            id=str(u.id),
                            name=u.name or "Instructor",
                            email=u.email,
                            role=m.role,
                            avatar=u.picture,
                            assigned_at=m.joined_at.strftime("%b %d, %Y") if m.joined_at else None,
                        )
                    )

        last_msg_dto = None
        if last_msg:
            sender_name = "System"
            if last_msg.sender:
                sender_name = last_msg.sender.name or "User"
            last_msg_dto = LastMessageSchema(
                sender_name=sender_name,
                text=last_msg.content[:80],
                timestamp=last_msg.created_at.strftime("%I:%M %p") if last_msg.created_at else "Just now",
                is_unread=unread_count > 0,
            )

        pinned_dto = None
        if pinned_msg:
            pinned_dto = self._format_message_response(pinned_msg, current_user_id)

        rules_dtos = [
            CommunityRuleSchema(
                id=str(r.id),
                title=r.title,
                description=r.description or "",
                position=r.position,
            )
            for r in (channel.rules or [])
        ]

        return CommunityChannelResponse(
            id=str(channel.id),
            title=channel.title,
            slug=channel.slug,
            description=channel.description or "",
            type=channel.type,
            access_level=channel.access_level,
            category=channel.category,
            is_public=channel.is_public,
            is_free_accessible=channel.is_free_accessible,
            is_voice=channel.is_voice,
            course_id=str(channel.course_id) if channel.course_id else None,
            course_title=channel.course.title if channel.course else None,
            course_slug=channel.course.slug if channel.course else None,
            course_level=channel.course.level.value if channel.course and hasattr(channel.course.level, "value") else None,
            institution_id=str(channel.institution_id) if channel.institution_id else None,
            institution_name=channel.institution.name if channel.institution else None,
            banner_color=channel.banner_color or "from-blue-600 to-cyan-700",
            verified=True,
            channel_lead=lead_dto,
            assigned_faculty=assigned_faculty,
            member_count=max(len(channel.members), 1),
            online_count=max(len(channel.members) // 3, 1),
            unread_count=unread_count,
            last_message=last_msg_dto,
            pinned_message=pinned_dto,
            rules=rules_dtos,
            is_pinned=False,
            is_joined=user_member is not None,
            is_muted=user_member.is_muted if user_member else False,
            created_at=channel.created_at.isoformat() if channel.created_at else datetime.now(timezone.utc).isoformat(),
        )

    def _format_message_response(
        self,
        msg: CommunityMessage,
        current_user_id: Optional[UUID] = None,
    ) -> CommunityMessageResponse:
        sender_name = "Anonymous"
        sender_avatar = None
        if msg.sender:
            sender_name = msg.sender.name or "User"
            sender_avatar = msg.sender.picture

        # Aggregate reactions
        reaction_map: Dict[str, Dict[str, Any]] = {}
        for r in msg.reactions:
            if r.emoji not in reaction_map:
                reaction_map[r.emoji] = {
                    "count": 0,
                    "has_reacted": False,
                    "users": [],
                }
            reaction_map[r.emoji]["count"] += 1
            reaction_map[r.emoji]["users"].append(str(r.user_id))
            if current_user_id and r.user_id == current_user_id:
                reaction_map[r.emoji]["has_reacted"] = True

        reactions_list = [
            CommunityReactionItem(
                emoji=emoji,
                count=data["count"],
                has_reacted=data["has_reacted"],
                users=data["users"],
            )
            for emoji, data in reaction_map.items()
        ]

        reply_dto = None
        if msg.reply_to:
            r_sender = msg.reply_to.sender.name if msg.reply_to.sender else "User"
            reply_dto = ReplyToSchema(
                id=str(msg.reply_to.id),
                sender_name=r_sender,
                content=msg.reply_to.content[:60],
            )

        return CommunityMessageResponse(
            id=str(msg.id),
            channel_id=str(msg.channel_id),
            sender_id=str(msg.sender_id) if msg.sender_id else None,
            sender_name=sender_name,
            sender_avatar=sender_avatar,
            sender_role=msg.sender_role,
            content=msg.content,
            content_type=msg.content_type,
            language=msg.language,
            attachments=msg.attachments or [],
            reply_to=reply_dto,
            reactions=reactions_list,
            created_at=msg.created_at.strftime("%I:%M %p") if msg.created_at else "Just now",
            is_pinned=msg.is_pinned,
            is_edited=False,
            read_status="sent",
        )

    # ─── Service Methods ──────────────────────────────────────────────────────
    async def list_channels(
        self,
        institution_id: Optional[UUID] = None,
        course_id: Optional[UUID] = None,
        type_filter: Optional[str] = None,
        search: Optional[str] = None,
        user: Optional[User] = None,
    ) -> List[CommunityChannelResponse]:
        user_id = user.id if user else None
        channels_raw = await self.repo.list_channels(
            institution_id=institution_id,
            course_id=course_id,
            type_filter=type_filter,
            search=search,
            user_id=user_id,
        )

        # If zero channels in database, seed initial channels automatically!
        if not channels_raw:
            await self.ensure_seed_channels(user)
            channels_raw = await self.repo.list_channels(
                institution_id=institution_id,
                course_id=course_id,
                type_filter=type_filter,
                search=search,
                user_id=user_id,
            )

        res = []
        for ch, u_mem, last_msg, unread_count in channels_raw:
            res.append(
                self._format_channel_response(
                    channel=ch,
                    user_member=u_mem,
                    last_msg=last_msg,
                    unread_count=unread_count,
                    current_user_id=user_id,
                )
            )
        return res

    async def get_channel_by_id(
        self,
        channel_id: UUID,
        user: Optional[User] = None,
    ) -> CommunityChannelResponse:
        user_id = user.id if user else None
        data = await self.repo.get_channel_by_id(channel_id, user_id=user_id)
        if not data:
            raise NotFoundException("Community channel not found")

        ch, u_mem, pinned_msg = data
        await self.verify_read_access(ch, user)

        return self._format_channel_response(
            channel=ch,
            user_member=u_mem,
            pinned_msg=pinned_msg,
            current_user_id=user_id,
        )

    async def create_channel(
        self,
        payload: CreateCommunityChannelRequest,
        creator: User,
    ) -> CommunityChannelResponse:
        slug = payload.slug
        if not slug:
            slug = payload.title.lower().strip()
            slug = "".join(c if c.isalnum() else "-" for c in slug).strip("-")
            slug = f"{slug}-{uuid.uuid4().hex[:6]}"

        category = payload.category
        if not category:
            if payload.type == CommunityType.ANNOUNCEMENT_ONLY:
                category = DiscordCategory.ANNOUNCEMENTS
            elif payload.type == CommunityType.DOUBT_SOLVING:
                category = DiscordCategory.DOUBT_DESKS
            elif payload.is_voice:
                category = DiscordCategory.VOICE_ROOMS
            else:
                category = DiscordCategory.COURSE_CHANNELS

        access_level = payload.access_level
        if not access_level:
            if payload.is_public:
                access_level = AccessLevel.PUBLIC_FREE
            elif payload.course_id:
                access_level = AccessLevel.ENROLLED_ONLY
            elif payload.institution_id:
                access_level = AccessLevel.INSTITUTION_ONLY
            else:
                access_level = AccessLevel.PUBLIC_FREE

        rules_data = [r.model_dump(by_alias=False) for r in payload.rules] if payload.rules else None

        channel = await self.repo.create_channel(
            title=payload.title,
            slug=slug,
            description=payload.description or "",
            type_str=payload.type.value if hasattr(payload.type, "value") else str(payload.type),
            category_str=category.value if hasattr(category, "value") else str(category),
            access_level_str=access_level.value if hasattr(access_level, "value") else str(access_level),
            is_public=payload.is_public,
            is_free_accessible=payload.is_free_accessible,
            is_voice=payload.is_voice,
            course_id=payload.course_id,
            institution_id=payload.institution_id,
            banner_color=payload.banner_color,
            channel_lead_id=payload.channel_lead_id or creator.id,
            creator_id=creator.id,
            rules_data=rules_data,
        )

        # Welcome message
        if payload.welcome_message:
            await self.repo.create_message(
                channel_id=channel.id,
                sender_id=creator.id,
                sender_role="INSTITUTION_ADMIN" if creator.role in ("ADMIN", "OWNER", "SUPERADMIN") else "INSTRUCTOR",
                content=payload.welcome_message,
                content_type="announcement",
            )

        await self.db.commit()

        # Reload full channel
        full_data = await self.repo.get_channel_by_id(channel.id, user_id=creator.id)
        ch, u_mem, pinned_msg = full_data  # type: ignore
        return self._format_channel_response(
            channel=ch,
            user_member=u_mem,
            pinned_msg=pinned_msg,
            current_user_id=creator.id,
        )

    async def update_channel(
        self,
        channel_id: UUID,
        payload: UpdateCommunityChannelRequest,
        user: User,
    ) -> CommunityChannelResponse:
        data = await self.repo.get_channel_by_id(channel_id, user_id=user.id)
        if not data:
            raise NotFoundException("Community channel not found")
        ch, u_mem, pinned_msg = data

        # RBAC check: Only lead, owner, or admin can update
        is_lead = ch.channel_lead_id == user.id
        is_admin = user.role in ("ADMIN", "SUPERADMIN") or (u_mem and u_mem.role in ("OWNER", "ADMIN"))
        if not (is_lead or is_admin):
            raise ForbiddenException("Only the channel lead or institution administrator can modify channel settings")

        update_dict = {}
        if payload.title is not None:
            update_dict["title"] = payload.title
        if payload.slug is not None:
            update_dict["slug"] = payload.slug
        if payload.description is not None:
            update_dict["description"] = payload.description
        if payload.type is not None:
            update_dict["type"] = payload.type.value if hasattr(payload.type, "value") else str(payload.type)
        if payload.category is not None:
            update_dict["category"] = payload.category.value if hasattr(payload.category, "value") else str(payload.category)
        if payload.access_level is not None:
            update_dict["access_level"] = payload.access_level.value if hasattr(payload.access_level, "value") else str(payload.access_level)
        if payload.is_public is not None:
            update_dict["is_public"] = payload.is_public
        if payload.is_free_accessible is not None:
            update_dict["is_free_accessible"] = payload.is_free_accessible
        if payload.is_voice is not None:
            update_dict["is_voice"] = payload.is_voice
        if payload.banner_color is not None:
            update_dict["banner_color"] = payload.banner_color
        if payload.channel_lead_id is not None:
            update_dict["channel_lead_id"] = payload.channel_lead_id

        await self.repo.update_channel(channel_id, update_dict)
        await self.db.commit()

        reloaded = await self.repo.get_channel_by_id(channel_id, user_id=user.id)
        ch_r, u_mem_r, pinned_r = reloaded  # type: ignore
        return self._format_channel_response(
            channel=ch_r,
            user_member=u_mem_r,
            pinned_msg=pinned_r,
            current_user_id=user.id,
        )

    async def delete_channel(self, channel_id: UUID, user: User) -> bool:
        data = await self.repo.get_channel_by_id(channel_id, user_id=user.id)
        if not data:
            raise NotFoundException("Community channel not found")
        ch, u_mem, _ = data

        is_lead = ch.channel_lead_id == user.id
        is_admin = user.role in ("ADMIN", "SUPERADMIN") or (u_mem and u_mem.role in ("OWNER", "ADMIN"))
        if not (is_lead or is_admin):
            raise ForbiddenException("Only channel lead or administrator can delete this channel")

        res = await self.repo.delete_channel(channel_id)
        await self.db.commit()
        return res

    # ─── Messages & Reactions ─────────────────────────────────────────────────
    async def list_messages(
        self,
        channel_id: UUID,
        limit: int = 50,
        before_id: Optional[UUID] = None,
        user: Optional[User] = None,
    ) -> List[CommunityMessageResponse]:
        data = await self.repo.get_channel_by_id(channel_id, user_id=user.id if user else None)
        if not data:
            raise NotFoundException("Community channel not found")
        ch, _, _ = data
        await self.verify_read_access(ch, user)

        # Mark messages read if user
        if user:
            await self.repo.update_last_read(channel_id, user.id)
            await self.db.commit()

        user_id = user.id if user else None
        messages = await self.repo.list_messages(channel_id=channel_id, limit=limit, before_id=before_id)
        return [self._format_message_response(m, current_user_id=user_id) for m in messages]

    async def send_message(
        self,
        channel_id: UUID,
        payload: SendCommunityMessageRequest,
        sender: User,
    ) -> CommunityMessageResponse:
        data = await self.repo.get_channel_by_id(channel_id, user_id=sender.id)
        if not data:
            raise NotFoundException("Community channel not found")
        ch, _, _ = data

        sender_role = await self.verify_write_access(ch, sender)

        msg = await self.repo.create_message(
            channel_id=channel_id,
            sender_id=sender.id,
            sender_role=sender_role,
            content=payload.content,
            content_type=payload.content_type,
            language=payload.language,
            reply_to_id=payload.reply_to_id,
            attachments=payload.attachments,
        )
        await self.db.commit()

        msg_dto = self._format_message_response(msg, current_user_id=sender.id)

        # Broadcast via Redis Pub/Sub
        await self._publish_event(
            channel_id=str(channel_id),
            event_type="COMMUNITY_MESSAGE_NEW",
            data={"message": msg_dto.model_dump(by_alias=True)},
        )

        return msg_dto

    async def toggle_reaction(
        self,
        message_id: UUID,
        emoji: str,
        user: User,
    ) -> Dict[str, Any]:
        msg = await self.repo.get_message_by_id(message_id)
        if not msg:
            raise NotFoundException("Message not found")

        has_reacted, updated_reactions = await self.repo.toggle_reaction(
            message_id=message_id,
            user_id=user.id,
            emoji=emoji,
        )
        await self.db.commit()

        # Format reaction list
        reaction_map: Dict[str, Dict[str, Any]] = {}
        for r in updated_reactions:
            if r.emoji not in reaction_map:
                reaction_map[r.emoji] = {"count": 0, "has_reacted": False, "users": []}
            reaction_map[r.emoji]["count"] += 1
            reaction_map[r.emoji]["users"].append(str(r.user_id))
            if r.user_id == user.id:
                reaction_map[r.emoji]["has_reacted"] = True

        reactions_dtos = [
            CommunityReactionItem(
                emoji=e,
                count=d["count"],
                has_reacted=d["has_reacted"],
                users=d["users"],
            ).model_dump(by_alias=True)
            for e, d in reaction_map.items()
        ]

        # Broadcast update to Redis
        await self._publish_event(
            channel_id=str(msg.channel_id),
            event_type="COMMUNITY_REACTION_UPDATE",
            data={
                "message_id": str(message_id),
                "emoji": emoji,
                "reactions": reactions_dtos,
            },
        )

        return {
            "has_reacted": has_reacted,
            "reactions": reactions_dtos,
        }

    async def toggle_pin_message(
        self,
        message_id: UUID,
        user: User,
    ) -> Dict[str, Any]:
        msg = await self.repo.get_message_by_id(message_id)
        if not msg:
            raise NotFoundException("Message not found")

        is_pinned, updated_msg = await self.repo.toggle_pin(message_id)
        await self.db.commit()

        # Broadcast via Redis
        await self._publish_event(
            channel_id=str(msg.channel_id),
            event_type="COMMUNITY_MESSAGE_PINNED",
            data={
                "message_id": str(message_id),
                "is_pinned": is_pinned,
            },
        )

        return {"is_pinned": is_pinned}

    async def join_channel(self, channel_id: UUID, user: User) -> bool:
        data = await self.repo.get_channel_by_id(channel_id, user_id=user.id)
        if not data:
            raise NotFoundException("Channel not found")
        ch, _, _ = data
        await self.verify_read_access(ch, user)

        await self.repo.join_channel(channel_id, user.id, role="STUDENT")
        await self.db.commit()
        return True

    async def leave_channel(self, channel_id: UUID, user: User) -> bool:
        res = await self.repo.leave_channel(channel_id, user.id)
        await self.db.commit()
        return res

    async def toggle_mute(self, channel_id: UUID, user: User) -> bool:
        is_muted = await self.repo.toggle_mute(channel_id, user.id)
        await self.db.commit()
        return is_muted

    async def clear_channel_messages(self, channel_id: UUID, user: User) -> int:
        data = await self.repo.get_channel_by_id(channel_id, user_id=user.id)
        if not data:
            raise NotFoundException("Channel not found")
        ch, u_mem, _ = data
        is_lead = ch.channel_lead_id == user.id
        is_admin = user.role in ("ADMIN", "SUPERADMIN") or (u_mem and u_mem.role in ("OWNER", "ADMIN"))
        if not (is_lead or is_admin):
            raise ForbiddenException("Only instructors or administrators can clear chat history")

        count = await self.repo.clear_channel_messages(channel_id)
        await self.db.commit()
        return count

    async def assign_faculty(
        self,
        channel_id: UUID,
        faculty_user_id: UUID,
        role: str,
        admin_user: User,
    ) -> FacultyAssignee:
        data = await self.repo.get_channel_by_id(channel_id, user_id=admin_user.id)
        if not data:
            raise NotFoundException("Channel not found")
        ch, u_mem, _ = data
        is_lead = ch.channel_lead_id == admin_user.id
        is_admin = admin_user.role in ("ADMIN", "SUPERADMIN") or (u_mem and u_mem.role in ("OWNER", "ADMIN"))
        if not (is_lead or is_admin):
            raise ForbiddenException("Only channel lead or administrator can assign faculty")

        # Verify target user exists
        stmt = select(User).where(User.id == faculty_user_id)
        res = await self.db.execute(stmt)
        target_user = res.scalars().first()
        if not target_user:
            raise NotFoundException("Target faculty user not found")

        member = await self.repo.assign_faculty(channel_id, faculty_user_id, role=role)
        await self.db.commit()

        return FacultyAssignee(
            id=str(target_user.id),
            name=target_user.name or "Educator",
            email=target_user.email,
            role=member.role,
            avatar=target_user.picture,
            assigned_at="Just now",
        )

    async def remove_faculty(
        self,
        channel_id: UUID,
        faculty_user_id: UUID,
        admin_user: User,
    ) -> bool:
        data = await self.repo.get_channel_by_id(channel_id, user_id=admin_user.id)
        if not data:
            raise NotFoundException("Channel not found")
        ch, u_mem, _ = data
        is_lead = ch.channel_lead_id == admin_user.id
        is_admin = admin_user.role in ("ADMIN", "SUPERADMIN") or (u_mem and u_mem.role in ("OWNER", "ADMIN"))
        if not (is_lead or is_admin):
            raise ForbiddenException("Only channel lead or administrator can remove faculty")

        res = await self.repo.remove_faculty(channel_id, faculty_user_id)
        await self.db.commit()
        return res

    # ─── Course Auto-Sync ─────────────────────────────────────────────────────
    async def get_or_create_course_channel(self, course: Course, creator_id: Optional[UUID] = None) -> CommunityChannel:
        """Auto-provisions a linked community channel when a course is created or published."""
        stmt = select(CommunityChannel).where(CommunityChannel.course_id == course.id)
        res = await self.db.execute(stmt)
        existing = res.scalars().first()
        if existing:
            return existing

        slug = f"course-{course.slug}" if course.slug else f"course-{uuid.uuid4().hex[:8]}"
        channel = await self.repo.create_channel(
            title=f"#{course.title[:80]}",
            slug=slug,
            description=f"Official course channel for {course.title}. Collaborate with instructors, TAs, and peers.",
            type_str=CommunityType.COURSE_CHANNEL.value,
            category_str=DiscordCategory.COURSE_CHANNELS.value,
            access_level_str=AccessLevel.PUBLIC_FREE.value if course.is_free else AccessLevel.ENROLLED_ONLY.value,
            is_public=course.is_free,
            is_free_accessible=course.is_free,
            course_id=course.id,
            institution_id=course.institution_id,
            channel_lead_id=creator_id or course.instructor_id,
            creator_id=creator_id or course.instructor_id,
        )
        await self.db.commit()
        return channel

    # ─── Seed Bootstrap ───────────────────────────────────────────────────────
    async def ensure_seed_channels(self, creator: Optional[User] = None) -> None:
        """Seed realistic initial channels if community_channels table is empty."""
        creator_id = creator.id if creator else None

        seeds = [
            {
                "title": "global-announcements",
                "slug": "global-announcements",
                "description": "Verified institution updates, platform feature drops, hackathons, and global certification announcements.",
                "type": CommunityType.ANNOUNCEMENT_ONLY.value,
                "category": DiscordCategory.ANNOUNCEMENTS.value,
                "access_level": AccessLevel.PUBLIC_FREE.value,
                "banner_color": "from-amber-600 to-orange-700",
                "welcome": "Welcome to LearnioX Community Hub! Check here for official hackathons, releases, and platform updates.",
            },
            {
                "title": "fullstack-mastery",
                "slug": "fullstack-mastery",
                "description": "Architecture discussions, code reviews, and project collaboration for modern full-stack web engineering.",
                "type": CommunityType.COURSE_CHANNEL.value,
                "category": DiscordCategory.COURSE_CHANNELS.value,
                "access_level": AccessLevel.PUBLIC_FREE.value,
                "banner_color": "from-blue-600 to-indigo-700",
                "welcome": "Welcome everyone! Feel free to share your React, Next.js, and FastAPI architecture questions here.",
            },
            {
                "title": "doubt-desk-general",
                "slug": "doubt-desk-general",
                "description": "24/7 dedicated TA and mentor debugging desk. Paste code snippets and get rapid peer guidance.",
                "type": CommunityType.DOUBT_SOLVING.value,
                "category": DiscordCategory.DOUBT_DESKS.value,
                "access_level": AccessLevel.PUBLIC_FREE.value,
                "banner_color": "from-purple-600 to-fuchsia-700",
                "welcome": "Welcome to Doubt Desk! Post your stack traces, syntax issues, or Docker questions for quick debugging.",
            },
            {
                "title": "campus-social-lounge",
                "slug": "campus-social-lounge",
                "description": "Open social lounge for cross-cohort networking, study group formation, and tech career discussions.",
                "type": CommunityType.GENERAL_LOUNGE.value,
                "category": DiscordCategory.COURSE_CHANNELS.value,
                "access_level": AccessLevel.PUBLIC_FREE.value,
                "banner_color": "from-cyan-600 to-blue-700",
                "welcome": "Hey learners! Grab a coffee and say hi. What project are you building this week?",
            },
        ]

        for s in seeds:
            ch = await self.repo.create_channel(
                title=s["title"],
                slug=s["slug"],
                description=s["description"],
                type_str=s["type"],
                category_str=s["category"],
                access_level_str=s["access_level"],
                banner_color=s["banner_color"],
                creator_id=creator_id,
            )
            await self.repo.create_message(
                channel_id=ch.id,
                sender_id=creator_id,
                sender_role="INSTRUCTOR",
                content=s["welcome"],
                content_type="announcement",
            )

        await self.db.commit()
