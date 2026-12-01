from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID
from sqlalchemy import select, update, and_
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.refresh_token import RefreshToken


class TokenRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create_refresh_token(
        self,
        user_id: UUID,
        token_hash: str,
        expires_at: datetime,
        device_name: Optional[str] = None,
        device_ip: Optional[str] = None,
        user_agent: Optional[str] = None,
    ) -> RefreshToken:
        token_record = RefreshToken(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=expires_at,
            device_name=device_name,
            device_ip=device_ip,
            user_agent=user_agent,
        )
        self.db.add(token_record)
        await self.db.flush()
        await self.db.refresh(token_record)
        return token_record

    async def get_by_hash(self, token_hash: str) -> Optional[RefreshToken]:
        result = await self.db.execute(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
        return result.scalars().first()

    async def revoke_token(self, token_id: UUID) -> None:
        await self.db.execute(
            update(RefreshToken)
            .where(RefreshToken.id == token_id)
            .values(revoked_at=datetime.now(timezone.utc))
        )

    async def revoke_all_user_tokens(self, user_id: UUID) -> int:
        result = await self.db.execute(
            update(RefreshToken)
            .where(
                and_(
                    RefreshToken.user_id == user_id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
            .values(revoked_at=datetime.now(timezone.utc))
        )
        return int(result.rowcount or 0)

    async def revoke_refresh_token(self, token_hash: str) -> None:
        """Revoke an active refresh token by its SHA-256 hash."""
        await self.db.execute(
            update(RefreshToken)
            .where(
                and_(
                    RefreshToken.token_hash == token_hash,
                    RefreshToken.revoked_at.is_(None),
                )
            )
            .values(revoked_at=datetime.now(timezone.utc))
        )

    async def rotate_refresh_token(
        self,
        old_token_hash: str,
        new_user_id: UUID,
        new_token_hash: str,
        new_expires_at: datetime,
        device_name: Optional[str] = None,
        device_ip: Optional[str] = None,
        user_agent: Optional[str] = None,
    ) -> Optional[RefreshToken]:
        """Atomically revoke old refresh token and issue a new one; returns None if already revoked."""
        result = await self.db.execute(
            update(RefreshToken)
            .where(
                and_(
                    RefreshToken.token_hash == old_token_hash,
                    RefreshToken.revoked_at.is_(None),
                )
            )
            .values(revoked_at=datetime.now(timezone.utc))
        )
        if not result.rowcount:
            return None
        return await self.create_refresh_token(
            user_id=new_user_id,
            token_hash=new_token_hash,
            expires_at=new_expires_at,
            device_name=device_name,
            device_ip=device_ip,
            user_agent=user_agent,
        )

    async def get_active_sessions_for_user(self, user_id: UUID) -> List[RefreshToken]:
        now = datetime.now(timezone.utc)
        result = await self.db.execute(
            select(RefreshToken).where(
                and_(
                    RefreshToken.user_id == user_id,
                    RefreshToken.revoked_at.is_(None),
                    RefreshToken.expires_at > now,
                )
            ).order_by(RefreshToken.created_at.desc())
        )
        return list(result.scalars().all())

    async def get_active_sessions_by_user_id(self, user_id: UUID) -> List[RefreshToken]:
        return await self.get_active_sessions_for_user(user_id)

    async def delete_session(self, session_id: UUID, user_id: UUID) -> bool:
        session = await self.execute_session_lookup(session_id, user_id)
        if not session:
            return False

        session.revoked_at = datetime.now(timezone.utc)
        await self.db.flush()
        return True

    async def execute_session_lookup(self, session_id: UUID, user_id: UUID) -> Optional[RefreshToken]:
        session = await self.db.execute(
            select(RefreshToken).where(
                and_(
                    RefreshToken.id == session_id,
                    RefreshToken.user_id == user_id,
                )
            )
        )
        return session.scalars().first()

    async def revoke_session_by_id(self, user_id: UUID, session_id: UUID) -> bool:
        return await self.delete_session(session_id, user_id)
