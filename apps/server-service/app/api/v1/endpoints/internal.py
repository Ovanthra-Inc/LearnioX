"""Internal service-to-service authorization endpoints."""

import hmac
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.database.session import get_db
from app.models.community import CommunityChannel, CommunityChannelMember
from app.models.course import Course
from app.models.enrollment import Enrollment, EnrollmentStatus
from app.models.institution import Institution, InstitutionSettings
from app.models.member import InstitutionMember, MemberStatus
from app.models.module_installation import InstitutionModuleInstallation
from app.models.user import User

router = APIRouter(prefix="/internal", tags=["Internal Services"])


def _verify_internal_key(request: Request) -> None:
    supplied_key = request.headers.get("x-internal-key", "")
    expected_key = settings.INTERNAL_API_KEY or ""
    if not expected_key or not hmac.compare_digest(supplied_key, expected_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Valid internal service credentials are required.",
        )


@router.get("/institutions/{institution_id}/ai-access")
async def check_institution_ai_access(
    institution_id: UUID,
    request: Request,
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    """Allow the AI service to enforce institution membership and AI activation."""
    _verify_internal_key(request)

    user_is_active = await db.scalar(
        select(exists().where(User.id == user_id, User.is_active.is_(True)))
    )
    if not user_is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="AI is unavailable.")

    institution = await db.scalar(
        select(Institution).where(
            Institution.id == institution_id,
            Institution.is_deleted.is_(False),
        )
    )
    if institution is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="AI is unavailable.")

    is_active_member = await db.scalar(
        select(
            exists().where(
                InstitutionMember.institution_id == institution_id,
                InstitutionMember.user_id == user_id,
                InstitutionMember.status == MemberStatus.ACTIVE,
            )
        )
    )
    is_active_learner = await db.scalar(
        select(
            exists().where(
                Enrollment.institution_id == institution_id,
                Enrollment.user_id == user_id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
        )
    )

    if institution.owner_id != user_id and not is_active_member and not is_active_learner:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="AI is unavailable.")

    module_installation = await db.scalar(
        select(InstitutionModuleInstallation).where(
            InstitutionModuleInstallation.institution_id == institution_id,
            InstitutionModuleInstallation.module_id == "ai.learning",
        )
    )
    if module_installation is not None:
        if not module_installation.is_enabled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="AI is unavailable.")
        return {"success": True, "data": {"allowed": True}}

    institution_settings = await db.scalar(
        select(InstitutionSettings).where(
            InstitutionSettings.institution_id == institution_id
        )
    )
    # Older institutions without a settings row retain the model's enabled default.
    if institution_settings is not None and not institution_settings.enable_ai:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="AI is unavailable.")

    return {"success": True, "data": {"allowed": True}}


@router.get("/institutions/{institution_id}/modules/{module_id}")
async def check_institution_module_enabled(
    institution_id: UUID,
    module_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Allow internal services to check whether a tenant module is enabled."""
    _verify_internal_key(request)
    enabled = await db.scalar(
        select(InstitutionModuleInstallation.is_enabled).where(
            InstitutionModuleInstallation.institution_id == institution_id,
            InstitutionModuleInstallation.module_id == module_id,
        )
    )
    return {
        "success": True,
        "data": {"is_enabled": True if enabled is None else bool(enabled)},
    }


@router.get("/institutions/{institution_id}/members/{user_id}")
async def check_institution_membership(
    institution_id: UUID,
    user_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Allow internal services to verify institution owner or active membership."""
    _verify_internal_key(request)
    is_owner = await db.scalar(
        select(
            exists().where(
                Institution.id == institution_id,
                Institution.owner_id == user_id,
                Institution.is_deleted.is_(False),
            )
        )
    )
    is_active_member = await db.scalar(
        select(
            exists().where(
                InstitutionMember.institution_id == institution_id,
                InstitutionMember.user_id == user_id,
                InstitutionMember.status == MemberStatus.ACTIVE,
            )
        )
    )
    return {
        "success": True,
        "data": {"is_member": bool(is_owner or is_active_member)},
    }


@router.get("/courses/{course_id}/enrollments/{user_id}")
async def check_course_enrollment(
    course_id: UUID,
    user_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Allow internal services to verify active course enrollment."""
    _verify_internal_key(request)
    is_enrolled = await db.scalar(
        select(
            exists().where(
                Enrollment.course_id == course_id,
                Enrollment.user_id == user_id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
        )
    )
    return {"success": True, "data": {"is_enrolled": bool(is_enrolled)}}


@router.get("/community/channels/{channel_id}/access")
async def get_community_channel_access(
    channel_id: UUID,
    request: Request,
    user_id: Optional[UUID] = None,
    db: AsyncSession = Depends(get_db),
):
    """Allow live-service community WS to check channel access without cross-service SQL."""
    _verify_internal_key(request)
    channel = await db.scalar(
        select(CommunityChannel).where(CommunityChannel.id == channel_id)
    )
    if channel is None:
        return {"success": True, "data": None}

    resolved_institution_id = channel.institution_id
    if resolved_institution_id is None and channel.course_id is not None:
        resolved_institution_id = await db.scalar(
            select(Course.institution_id).where(Course.id == channel.course_id)
        )

    is_member = False
    is_enrolled = False
    is_institution_member = False
    is_institution_owner = False
    user_active = False

    if user_id is not None:
        user_active = bool(
            await db.scalar(
                select(exists().where(User.id == user_id, User.is_active.is_(True)))
            )
        )
        is_member = bool(
            await db.scalar(
                select(
                    exists().where(
                        CommunityChannelMember.channel_id == channel_id,
                        CommunityChannelMember.user_id == user_id,
                    )
                )
            )
        )
        if channel.course_id is not None:
            is_enrolled = bool(
                await db.scalar(
                    select(
                        exists().where(
                            Enrollment.course_id == channel.course_id,
                            Enrollment.user_id == user_id,
                            Enrollment.status == EnrollmentStatus.ACTIVE,
                        )
                    )
                )
            )
        if resolved_institution_id is not None:
            is_institution_member = bool(
                await db.scalar(
                    select(
                        exists().where(
                            InstitutionMember.institution_id == resolved_institution_id,
                            InstitutionMember.user_id == user_id,
                            InstitutionMember.status == MemberStatus.ACTIVE,
                        )
                    )
                )
            )
            is_institution_owner = bool(
                await db.scalar(
                    select(
                        exists().where(
                            Institution.id == resolved_institution_id,
                            Institution.owner_id == user_id,
                        )
                    )
                )
            )

    access_level = (
        channel.access_level.value
        if hasattr(channel.access_level, "value")
        else str(channel.access_level)
    )
    return {
        "success": True,
        "data": {
            "is_public": bool(channel.is_public),
            "access_level": access_level,
            "course_id": str(channel.course_id) if channel.course_id else None,
            "institution_id": str(resolved_institution_id) if resolved_institution_id else None,
            "channel_lead_id": str(channel.channel_lead_id) if channel.channel_lead_id else None,
            "is_member": is_member,
            "is_enrolled": is_enrolled,
            "is_institution_member": is_institution_member,
            "is_institution_owner": is_institution_owner,
            "user_active": user_active,
        },
    }
