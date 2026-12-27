import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch
import pytest

from app.core.exceptions import NotFoundException
from app.models.member import InviteStatus, MemberStatus
from app.schemas.institution import CreateInstitutionRequest
from app.schemas.member import InviteMemberRequest
from app.services.institution_service import InstitutionService
from app.services.member_service import MemberService


@pytest.mark.asyncio
async def test_create_institution_seeds_system_roles():
    """Creating a new institution seeds default settings and system RBAC roles."""
    owner_id = uuid.uuid4()
    inst_id = uuid.uuid4()

    fake_inst = MagicMock()
    fake_inst.id = inst_id
    fake_inst.owner_id = owner_id
    fake_inst.name = "Quantum Academy"
    fake_inst.slug = "quantum-academy"
    fake_inst.tagline = None
    fake_inst.description = None
    fake_inst.email = None
    fake_inst.phone = None
    fake_inst.website = None
    fake_inst.timezone = "Asia/Kolkata"
    fake_inst.language = "en"
    fake_inst.currency = "INR"
    fake_inst.logo_file_id = None
    fake_inst.banner_file_id = None
    fake_inst.favicon_file_id = None
    fake_inst.logo_url = None
    fake_inst.banner_url = None
    fake_inst.favicon_url = None
    fake_inst.visibility = "PUBLIC"
    fake_inst.status = "DRAFT"
    fake_inst.is_verified = False
    fake_inst.created_at = datetime.now(timezone.utc)
    fake_inst.updated_at = datetime.now(timezone.utc)

    db = AsyncMock()
    service = InstitutionService(db)
    service.repo = MagicMock()
    service.repo.get_by_slug = AsyncMock(return_value=None)
    service.repo.create_institution = AsyncMock(return_value=fake_inst)
    service.repo.create_default_settings = AsyncMock()
    service.storage_repo = MagicMock()

    with patch("app.services.institution_service.RoleRepository") as mock_role_repo_cls:
        mock_role_repo = MagicMock()
        mock_role_repo.seed_system_roles_for_institution = AsyncMock(return_value=[])
        mock_role_repo_cls.return_value = mock_role_repo

        res = await service.create_institution(
            owner_id=owner_id,
            payload=CreateInstitutionRequest(name="Quantum Academy"),
        )

    assert res.id == inst_id
    service.repo.create_default_settings.assert_awaited_once_with(inst_id)
    mock_role_repo.seed_system_roles_for_institution.assert_awaited_once_with(
        institution_id=inst_id, created_by=owner_id
    )


@pytest.mark.asyncio
async def test_list_my_institutions_queries_owned_and_member_workspaces():
    """list_my_institutions calls list_by_user so accepted members see their workspaces."""
    user_id = uuid.uuid4()
    db = AsyncMock()
    service = InstitutionService(db)
    service.repo = MagicMock()
    service.repo.list_by_user = AsyncMock(return_value=[])

    res = await service.list_my_institutions(owner_id=user_id)

    assert res == []
    service.repo.list_by_user.assert_awaited_once_with(user_id)


@pytest.mark.asyncio
async def test_invite_member_validates_and_persists_role_id_and_accept_assigns_role():
    """invite_member checks role_id tenant ownership and stores it; accept_invitation assigns the role."""
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    role_id = uuid.uuid4()
    user_id = uuid.uuid4()
    member_id = uuid.uuid4()

    fake_inst = MagicMock()
    fake_inst.id = inst_id
    fake_inst.owner_id = owner_id

    fake_owner = MagicMock()
    fake_owner.email = "owner@example.com"

    fake_invite = MagicMock()
    fake_invite.id = uuid.uuid4()
    fake_invite.institution_id = inst_id
    fake_invite.email = "educator@example.com"
    fake_invite.status = InviteStatus.PENDING
    fake_invite.invite_token = "tok_123"
    fake_invite.expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    fake_invite.role_id = role_id

    fake_user = MagicMock()
    fake_user.id = user_id
    fake_user.email = "educator@example.com"

    fake_member = MagicMock()
    fake_member.id = member_id

    db = AsyncMock()
    service = MemberService(db)
    service.inst_repo = MagicMock()
    service.inst_repo.get_by_id = AsyncMock(return_value=fake_inst)
    service.user_repo = MagicMock()
    service.user_repo.get_by_id = AsyncMock(side_effect=[fake_owner, fake_user])
    service.user_repo.get_by_email = AsyncMock(return_value=fake_user)
    service.repo = MagicMock()
    service.repo.get_member_by_user_and_inst = AsyncMock(return_value=None)
    service.repo.get_pending_invite_by_email = AsyncMock(return_value=None)
    service.repo.create_invite = AsyncMock(return_value=fake_invite)
    service.repo.get_invite_by_token = AsyncMock(return_value=fake_invite)
    service.repo.update_invite = AsyncMock()
    service.repo.create_member = AsyncMock(return_value=fake_member)

    with patch("app.services.member_service.RoleRepository") as mock_role_repo_cls:
        mock_role_repo = MagicMock()
        mock_role_repo.get_role_by_id = AsyncMock(return_value=MagicMock(id=role_id))
        mock_role_repo.assign_member_role = AsyncMock(return_value=True)
        mock_role_repo_cls.return_value = mock_role_repo

        invite_res = await service.invite_member(
            institution_id=inst_id,
            inviter_id=owner_id,
            payload=InviteMemberRequest(email="educator@example.com", role_id=role_id),
        )
        assert invite_res.invite_token == "tok_123"
        assert service.repo.create_invite.await_args.kwargs["role_id"] == role_id

        await service.accept_invitation(invite_token="tok_123", user_id=user_id)
        assert service.repo.create_member.await_args.kwargs["role_id"] == role_id
        assert service.repo.create_member.await_args.kwargs["status"] == MemberStatus.ACTIVE
        mock_role_repo.assign_member_role.assert_awaited_once_with(member_id, role_id)


@pytest.mark.asyncio
async def test_invite_member_rejects_unknown_role_id():
    """invite_member rejects role_id that does not belong to the institution."""
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()

    db = AsyncMock()
    service = MemberService(db)
    service.inst_repo = MagicMock()
    service.inst_repo.get_by_id = AsyncMock(return_value=MagicMock(id=inst_id, owner_id=owner_id))
    service.user_repo = MagicMock()
    service.user_repo.get_by_id = AsyncMock(return_value=MagicMock(email="owner@example.com"))
    service.user_repo.get_by_email = AsyncMock(return_value=None)
    service.repo = MagicMock()
    service.repo.get_pending_invite_by_email = AsyncMock(return_value=None)

    with patch("app.services.member_service.RoleRepository") as mock_role_repo_cls:
        mock_role_repo = MagicMock()
        mock_role_repo.get_role_by_id = AsyncMock(return_value=None)
        mock_role_repo_cls.return_value = mock_role_repo

        with pytest.raises(NotFoundException) as exc:
            await service.invite_member(
                institution_id=inst_id,
                inviter_id=owner_id,
                payload=InviteMemberRequest(email="new@example.com", role_id=uuid.uuid4()),
            )
        assert exc.value.error_code == "ROLE_NOT_FOUND"
