from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends

from app.api.deps import get_curriculum_service, get_optional_user
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.curriculum import ContentStatisticsResponse, CourseStructureResponse
from app.services.curriculum_service import CurriculumService

router = APIRouter(prefix="/courses/{course_id}", tags=["Course Curriculum Tree & Statistics"])


@router.get(
    "/structure",
    summary="Get Complete Nested Course Curriculum Tree (TOC)",
    response_model=APIResponse[CourseStructureResponse],
)
async def get_course_structure(
    course_id: UUID,
    # TOC is publicly browsable (industry standard: show locked lessons in TOC).
    # Optional user allows the service layer to mark lessons as accessible or locked.
    current_user: Optional[User] = Depends(get_optional_user),
    service: CurriculumService = Depends(get_curriculum_service),
):
    result = await service.get_course_structure(
        course_id=course_id, user_id=current_user.id if current_user else None
    )
    return APIResponse.ok(data=result, message="Course curriculum structure compiled successfully")


@router.get(
    "/content-statistics",
    summary="Get Course Content Summary Statistics",
    response_model=APIResponse[ContentStatisticsResponse],
)
async def get_content_statistics(
    course_id: UUID,
    service: CurriculumService = Depends(get_curriculum_service),
):
    result = await service.get_content_statistics(course_id=course_id)
    return APIResponse.ok(data=result, message="Content statistics retrieved successfully")
