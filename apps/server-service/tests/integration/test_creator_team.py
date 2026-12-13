import os
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.exceptions import ForbiddenException, ValidationException
from app.models.user import User
from app.schemas.institution import CreateInstitutionRequest
from app.schemas.member import InviteMemberRequest
from app.services.institution_service import InstitutionService
from app.services.member_service import MemberService


@pytest.mark.integration
@pytest.mark.asyncio
@pytest.mark.skipif(not os.getenv("INTEGRATION_DATABASE_URL"), reason="Requires PostgreSQL")
async def test_creator_team_invitation():
    engine = create_async_engine(os.environ["INTEGRATION_DATABASE_URL"])
    try:
        async with AsyncSession(engine, expire_on_commit=False) as db:
            owner, teacher = [
                User(name=name, email=f"{uuid4()}@example.com", is_verified=True)
                for name in ("Owner", "Teacher")
            ]
            db.add_all([owner, teacher])
            await db.flush()
            academy = await InstitutionService(db).create_institution(
                owner.id, CreateInstitutionRequest(name=f"School {uuid4()}")
            )
            team = MemberService(db)
            invitation = await team.invite_member(
                academy.id, owner.id, InviteMemberRequest(email=teacher.email)
            )
            with pytest.raises(ForbiddenException):
                await team.accept_invitation(invitation.invite_token, owner.id)
            await team.accept_invitation(invitation.invite_token, teacher.id)
            with pytest.raises(ValidationException):
                await team.accept_invitation(invitation.invite_token, teacher.id)
            member = await team.get_my_member_info(academy.id, teacher.id)
            assert member.status == "ACTIVE"
            assert (await team.suspend_member(member.id, academy.id, owner.id)).status == "SUSPENDED"
            assert (await team.activate_member(member.id, academy.id, owner.id)).status == "ACTIVE"
    finally:
        await engine.dispose()
