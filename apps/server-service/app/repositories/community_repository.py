import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID
from sqlalchemy import func, select, or_, and_, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.community import (
    CommunityChannel,
    CommunityChannelMember,
    CommunityMessage,
    CommunityReaction,
    CommunityRule,
    CommunityType,
    AccessLevel,
    DiscordCategory,
    MessageContentType,
)
from app.models.course import Course
from app.models.institution import Institution
from app.models.user import User


class CommunityRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def list_channels(
        self,
        institution_id: Optional[UUID] = None,
        course_id: Optional[UUID] = None,
        type_filter: Optional[str] = None,
        search: Optional[str] = None,
        user_id: Optional[UUID] = None,
    ) -> List[Tuple[CommunityChannel, Optional[CommunityChannelMember], Optional[CommunityMessage], int]]:
        """
        List community channels with options, user membership status, last message, and unread count.
        Returns list of (channel, user_membership, last_message, unread_count).
        """
        stmt = (
            select(CommunityChannel)
            .options(
                selectinload(CommunityChannel.institution),
                selectinload(CommunityChannel.course),
                selectinload(CommunityChannel.channel_lead),
                selectinload(CommunityChannel.members).selectinload(CommunityChannelMember.user),
                selectinload(CommunityChannel.rules),
            )
        )

        filters = []
        if institution_id:
            filters.append(
                or_(
                    CommunityChannel.institution_id == institution_id,
                    CommunityChannel.institution_id.is_(None),
                )
            )
        if course_id:
            filters.append(CommunityChannel.course_id == course_id)
        if type_filter and type_filter != "ALL":
            filters.append(CommunityChannel.type == type_filter)
        if search and search.strip():
            term = f"%{search.strip().lower()}%"
            filters.append(
                or_(
                    func.lower(CommunityChannel.title).like(term),
                    func.lower(CommunityChannel.description).like(term),
                )
            )

        if filters:
            stmt = stmt.where(and_(*filters))

        stmt = stmt.order_by(CommunityChannel.created_at.asc()).limit(100)
        result = await self.db.execute(stmt)
        channels = result.scalars().all()
        if not channels:
            return []

        channel_ids = [ch.id for ch in channels]

        # Batch-fetch latest message per channel
        latest_subq = (
            select(
                CommunityMessage.channel_id.label("channel_id"),
                func.max(CommunityMessage.created_at).label("max_created_at"),
            )
            .where(
                CommunityMessage.channel_id.in_(channel_ids),
                CommunityMessage.is_deleted == False,
            )
            .group_by(CommunityMessage.channel_id)
            .subquery()
        )
        last_msgs_stmt = (
            select(CommunityMessage)
            .join(
                latest_subq,
                and_(
                    CommunityMessage.channel_id == latest_subq.c.channel_id,
                    CommunityMessage.created_at == latest_subq.c.max_created_at,
                ),
            )
            .where(CommunityMessage.is_deleted == False)
            .options(selectinload(CommunityMessage.sender))
        )
        last_msgs_by_channel = {
            msg.channel_id: msg
            for msg in (await self.db.execute(last_msgs_stmt)).scalars().all()
        }

        # Batch-fetch unread counts for channels where user has last_read_at
        unread_filters = []
        user_members_by_channel = {}
        for ch in channels:
            user_member = None
            if user_id:
                for m in ch.members:
                    if m.user_id == user_id:
                        user_member = m
                        break
            user_members_by_channel[ch.id] = user_member
            if user_member and user_member.last_read_at:
                unread_filters.append(
                    and_(
                        CommunityMessage.channel_id == ch.id,
                        CommunityMessage.created_at > user_member.last_read_at,
                    )
                )

        unread_by_channel: dict = {}
        if unread_filters:
            unread_stmt = (
                select(CommunityMessage.channel_id, func.count(CommunityMessage.id))
                .where(
                    or_(*unread_filters),
                    CommunityMessage.is_deleted == False,
                )
                .group_by(CommunityMessage.channel_id)
            )
            unread_by_channel = {
                ch_id: cnt for ch_id, cnt in (await self.db.execute(unread_stmt)).fetchall()
            }

        channel_data = [
            (
                ch,
                user_members_by_channel.get(ch.id),
                last_msgs_by_channel.get(ch.id),
                unread_by_channel.get(ch.id, 0),
            )
            for ch in channels
        ]

        return channel_data

    async def get_channel_by_id(
        self,
        channel_id: UUID,
        user_id: Optional[UUID] = None,
    ) -> Optional[Tuple[CommunityChannel, Optional[CommunityChannelMember], Optional[CommunityMessage]]]:
        """
        Get a specific channel by ID eagerly loading lead, members, rules, and pinned message.
        """
        stmt = (
            select(CommunityChannel)
            .where(CommunityChannel.id == channel_id)
            .options(
                selectinload(CommunityChannel.institution),
                selectinload(CommunityChannel.course),
                selectinload(CommunityChannel.channel_lead),
                selectinload(CommunityChannel.members).selectinload(CommunityChannelMember.user),
                selectinload(CommunityChannel.rules),
            )
        )
        res = await self.db.execute(stmt)
        channel = res.scalars().first()
        if not channel:
            return None

        user_member = None
        if user_id:
            for m in channel.members:
                if m.user_id == user_id:
                    user_member = m
                    break

        pinned_stmt = (
            select(CommunityMessage)
            .where(
                CommunityMessage.channel_id == channel_id,
                CommunityMessage.is_pinned == True,
                CommunityMessage.is_deleted == False,
            )
            .options(
                selectinload(CommunityMessage.sender),
                selectinload(CommunityMessage.reactions),
            )
            .order_by(CommunityMessage.created_at.desc())
            .limit(1)
        )
        pinned_res = await self.db.execute(pinned_stmt)
        pinned_msg = pinned_res.scalars().first()

        return channel, user_member, pinned_msg

    async def get_channel_by_slug(self, slug: str) -> Optional[CommunityChannel]:
        stmt = select(CommunityChannel).where(CommunityChannel.slug == slug)
        res = await self.db.execute(stmt)
        return res.scalars().first()

    async def create_channel(
        self,
        title: str,
        slug: str,
        description: Optional[str] = "",
        type_str: str = CommunityType.COURSE_CHANNEL.value,
        category_str: str = DiscordCategory.COURSE_CHANNELS.value,
        access_level_str: str = AccessLevel.PUBLIC_FREE.value,
        is_public: bool = True,
        is_free_accessible: bool = True,
        is_voice: bool = False,
        course_id: Optional[UUID] = None,
        institution_id: Optional[UUID] = None,
        banner_color: Optional[str] = None,
        channel_lead_id: Optional[UUID] = None,
        creator_id: Optional[UUID] = None,
        rules_data: Optional[List[Dict[str, Any]]] = None,
    ) -> CommunityChannel:
        channel = CommunityChannel(
            id=uuid.uuid4(),
            title=title,
            slug=slug,
            description=description,
            type=type_str,
            category=category_str,
            access_level=access_level_str,
            is_public=is_public,
            is_free_accessible=is_free_accessible,
            is_voice=is_voice,
            course_id=course_id,
            institution_id=institution_id,
            banner_color=banner_color,
            channel_lead_id=channel_lead_id or creator_id,
        )
        self.db.add(channel)
        await self.db.flush()

        # Add creator as OWNER member
        if creator_id:
            member = CommunityChannelMember(
                id=uuid.uuid4(),
                channel_id=channel.id,
                user_id=creator_id,
                role="OWNER",
                is_muted=False,
                last_read_at=datetime.now(timezone.utc),
            )
            self.db.add(member)

        # Add rules if provided
        if rules_data:
            for idx, r in enumerate(rules_data):
                rule = CommunityRule(
                    id=uuid.uuid4(),
                    channel_id=channel.id,
                    title=r.get("title", f"Rule #{idx+1}"),
                    description=r.get("description", ""),
                    position=idx,
                )
                self.db.add(rule)

        await self.db.flush()
        return channel

    async def update_channel(
        self,
        channel_id: UUID,
        update_data: Dict[str, Any],
    ) -> Optional[CommunityChannel]:
        channel_res = await self.db.execute(
            select(CommunityChannel).where(CommunityChannel.id == channel_id)
        )
        channel = channel_res.scalars().first()
        if not channel:
            return None

        for k, v in update_data.items():
            if hasattr(channel, k) and v is not None:
                setattr(channel, k, v)

        channel.updated_at = datetime.now(timezone.utc)
        await self.db.flush()
        return channel

    async def delete_channel(self, channel_id: UUID) -> bool:
        channel_res = await self.db.execute(
            select(CommunityChannel).where(CommunityChannel.id == channel_id)
        )
        channel = channel_res.scalars().first()
        if not channel:
            return False
        await self.db.delete(channel)
        await self.db.flush()
        return True

    # ─── Membership Operations ────────────────────────────────────────────────
    async def join_channel(
        self,
        channel_id: UUID,
        user_id: UUID,
        role: str = "STUDENT",
    ) -> CommunityChannelMember:
        stmt = select(CommunityChannelMember).where(
            CommunityChannelMember.channel_id == channel_id,
            CommunityChannelMember.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        existing = res.scalars().first()
        if existing:
            return existing

        member = CommunityChannelMember(
            id=uuid.uuid4(),
            channel_id=channel_id,
            user_id=user_id,
            role=role,
            is_muted=False,
            last_read_at=datetime.now(timezone.utc),
        )
        self.db.add(member)
        await self.db.flush()
        return member

    async def leave_channel(self, channel_id: UUID, user_id: UUID) -> bool:
        stmt = delete(CommunityChannelMember).where(
            CommunityChannelMember.channel_id == channel_id,
            CommunityChannelMember.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        await self.db.flush()
        return res.rowcount > 0

    async def toggle_mute(self, channel_id: UUID, user_id: UUID) -> bool:
        stmt = select(CommunityChannelMember).where(
            CommunityChannelMember.channel_id == channel_id,
            CommunityChannelMember.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        member = res.scalars().first()
        if not member:
            # Auto-join then mute
            member = CommunityChannelMember(
                id=uuid.uuid4(),
                channel_id=channel_id,
                user_id=user_id,
                role="STUDENT",
                is_muted=True,
                last_read_at=datetime.now(timezone.utc),
            )
            self.db.add(member)
            await self.db.flush()
            return True

        member.is_muted = not member.is_muted
        await self.db.flush()
        return member.is_muted

    async def update_last_read(self, channel_id: UUID, user_id: UUID) -> None:
        stmt = select(CommunityChannelMember).where(
            CommunityChannelMember.channel_id == channel_id,
            CommunityChannelMember.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        member = res.scalars().first()
        if member:
            member.last_read_at = datetime.now(timezone.utc)
            await self.db.flush()

    async def assign_faculty(
        self,
        channel_id: UUID,
        user_id: UUID,
        role: str = "INSTRUCTOR",
    ) -> CommunityChannelMember:
        stmt = select(CommunityChannelMember).where(
            CommunityChannelMember.channel_id == channel_id,
            CommunityChannelMember.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        member = res.scalars().first()
        if member:
            member.role = role
        else:
            member = CommunityChannelMember(
                id=uuid.uuid4(),
                channel_id=channel_id,
                user_id=user_id,
                role=role,
                is_muted=False,
                last_read_at=datetime.now(timezone.utc),
            )
            self.db.add(member)

        await self.db.flush()
        return member

    async def remove_faculty(self, channel_id: UUID, user_id: UUID) -> bool:
        stmt = select(CommunityChannelMember).where(
            CommunityChannelMember.channel_id == channel_id,
            CommunityChannelMember.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        member = res.scalars().first()
        if member:
            member.role = "STUDENT"
            await self.db.flush()
            return True
        return False

    # ─── Messages Operations ──────────────────────────────────────────────────
    async def list_messages(
        self,
        channel_id: UUID,
        limit: int = 50,
        before_id: Optional[UUID] = None,
    ) -> List[CommunityMessage]:
        stmt = (
            select(CommunityMessage)
            .where(
                CommunityMessage.channel_id == channel_id,
                CommunityMessage.is_deleted == False,
            )
            .options(
                selectinload(CommunityMessage.sender),
                selectinload(CommunityMessage.reply_to).selectinload(CommunityMessage.sender),
                selectinload(CommunityMessage.reactions),
            )
        )

        if before_id:
            before_sub = select(CommunityMessage.created_at).where(CommunityMessage.id == before_id).scalar_subquery()
            stmt = stmt.where(CommunityMessage.created_at < before_sub)

        stmt = stmt.order_by(CommunityMessage.created_at.asc()).limit(limit)
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_message_by_id(self, message_id: UUID) -> Optional[CommunityMessage]:
        stmt = (
            select(CommunityMessage)
            .where(CommunityMessage.id == message_id)
            .options(
                selectinload(CommunityMessage.sender),
                selectinload(CommunityMessage.reactions),
            )
        )
        res = await self.db.execute(stmt)
        return res.scalars().first()

    async def create_message(
        self,
        channel_id: UUID,
        sender_id: Optional[UUID],
        sender_role: str,
        content: str,
        content_type: str = "text",
        language: Optional[str] = None,
        reply_to_id: Optional[UUID] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
    ) -> CommunityMessage:
        msg = CommunityMessage(
            id=uuid.uuid4(),
            channel_id=channel_id,
            sender_id=sender_id,
            sender_role=sender_role,
            content=content,
            content_type=content_type,
            language=language,
            reply_to_id=reply_to_id,
            attachments=attachments,
            is_pinned=False,
            is_deleted=False,
        )
        self.db.add(msg)
        await self.db.flush()

        # Update last_read_at for sender
        if sender_id:
            await self.update_last_read(channel_id, sender_id)

        # Refresh message with relationships
        full_msg = await self.get_message_by_id(msg.id)
        return full_msg or msg

    async def toggle_reaction(
        self,
        message_id: UUID,
        user_id: UUID,
        emoji: str,
    ) -> Tuple[bool, List[CommunityReaction]]:
        """
        Atomic reaction toggle. Returns (has_reacted, updated_reaction_list).
        """
        stmt = select(CommunityReaction).where(
            CommunityReaction.message_id == message_id,
            CommunityReaction.user_id == user_id,
            CommunityReaction.emoji == emoji,
        )
        res = await self.db.execute(stmt)
        existing = res.scalars().first()

        if existing:
            await self.db.delete(existing)
            await self.db.flush()
            has_reacted = False
        else:
            reaction = CommunityReaction(
                id=uuid.uuid4(),
                message_id=message_id,
                user_id=user_id,
                emoji=emoji,
            )
            self.db.add(reaction)
            await self.db.flush()
            has_reacted = True

        # Fetch updated reactions for this message
        r_stmt = select(CommunityReaction).where(CommunityReaction.message_id == message_id)
        r_res = await self.db.execute(r_stmt)
        all_reactions = list(r_res.scalars().all())

        return has_reacted, all_reactions

    async def toggle_pin(self, message_id: UUID) -> Tuple[bool, CommunityMessage]:
        stmt = (
            select(CommunityMessage)
            .where(CommunityMessage.id == message_id)
            .options(selectinload(CommunityMessage.reactions))
        )
        res = await self.db.execute(stmt)
        msg = res.scalars().first()
        if not msg:
            raise ValueError("Message not found")

        msg.is_pinned = not msg.is_pinned
        await self.db.flush()
        return msg.is_pinned, msg

    async def clear_channel_messages(self, channel_id: UUID) -> int:
        stmt = delete(CommunityMessage).where(CommunityMessage.channel_id == channel_id)
        res = await self.db.execute(stmt)
        await self.db.flush()
        return res.rowcount
