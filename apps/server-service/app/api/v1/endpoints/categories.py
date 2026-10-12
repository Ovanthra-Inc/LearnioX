from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query, status

from app.api.deps import get_current_active_user, get_course_service, require_platform_admin
from app.core.exceptions import ForbiddenException
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.course import CategoryRequest, CategoryResponse
from app.services.course_service import CourseService

router = APIRouter(prefix="/categories", tags=["Course Categories"])


@router.get(
    "",
    summary="List Course Categories / Tracks",
    response_model=APIResponse[List[CategoryResponse]],
)
async def list_categories(
    institution_id: Optional[UUID] = Query(None, description="Optional institution ID for custom tracks"),
    include_global: bool = Query(True, description="Whether to include global platform categories"),
    service: CourseService = Depends(get_course_service),
):
    result = await service.list_categories(institution_id=institution_id, include_global=include_global)
    return APIResponse.ok(data=result, message="Course categories retrieved successfully")


@router.post(
    "",
    summary="Create Course Category or Institution Track",
    response_model=APIResponse[CategoryResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_category(
    body: CategoryRequest,
    current_user: User = Depends(get_current_active_user),
    service: CourseService = Depends(get_course_service),
):
    # If creating a global platform category (institution_id is None), must be platform superuser
    if not body.institution_id and not getattr(current_user, "is_superuser", False):
        raise ForbiddenException(
            message="Only platform administrators can create global platform categories",
            error_code="FORBIDDEN_GLOBAL_CATEGORY",
        )

    result = await service.create_category(
        payload=body,
        institution_id=body.institution_id,
        user_id=current_user.id,
    )
    return APIResponse.ok(data=result, message="Category created successfully")


@router.patch(
    "/{id}",
    summary="Update Course Category / Track",
    response_model=APIResponse[CategoryResponse],
)
async def update_category(
    id: UUID,
    body: CategoryRequest,
    current_user: User = Depends(get_current_active_user),
    service: CourseService = Depends(get_course_service),
):
    result = await service.update_category(
        category_id=id, payload=body, user_id=current_user.id
    )
    return APIResponse.ok(data=result, message="Category updated successfully")


@router.delete(
    "/{id}",
    summary="Delete Course Category / Track",
    response_model=APIResponse[None],
)
async def delete_category(
    id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CourseService = Depends(get_course_service),
):
    await service.delete_category(category_id=id, user_id=current_user.id)
    return APIResponse.ok(message="Category deleted successfully")
