from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, List, Optional
from uuid import UUID
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache.redis_client import cache_delete_pattern, cache_get, cache_set, search_key
from app.core.config import settings
from app.core.exceptions import (
    ConflictException,
    ForbiddenException,
    NotFoundException,
    ValidationException,
)
from app.models.course import (
    Course,
    CourseAccessType,
    CourseCategory,
    CourseLevel,
    CourseStatus,
    CourseTag,
    CourseVisibility,
)
from app.models.curriculum import ContentType, CourseModule, Lesson, LessonContent, LessonStatus, LessonType
from app.models.assessment import Quiz, QuizQuestion, QuizStatus
from app.repositories.course_repository import CourseRepository
from app.repositories.institution_repository import InstitutionRepository
from app.repositories.member_repository import MemberRepository
from app.repositories.role_repository import RoleRepository
from app.models.member import MemberStatus
from app.utils.text import slugify
from app.utils.url_validation import is_http_url
from app.schemas.course import (
    CategoryRequest,
    CategoryResponse,
    CourseDetailResponse,
    CourseListResponse,
    CourseResponse,
    CourseStatisticsResponse,
    CreateCourseRequest,
    PricingRequest,
    TagCreateRequest,
    TagResponse,
    UpdateCourseRequest,
)



class CourseService:
    def __init__(self, db: AsyncSession, redis: Optional[Redis] = None, subscription_service: Optional[Any] = None):
        self.db = db
        self.repo = CourseRepository(db)
        self.inst_repo = InstitutionRepository(db)
        self.member_repo = MemberRepository(db)
        self.role_repo = RoleRepository(db)
        self.redis = redis
        self.sub_service = subscription_service

    async def _invalidate_course_cache(self) -> None:
        if self.redis:
            await cache_delete_pattern(self.redis, "search:course_list:*")

    async def _check_institution_access(
        self,
        institution_id: UUID,
        user_id: UUID,
        permission_code: str = "course.update",
    ) -> None:
        inst = await self.inst_repo.get_by_id(institution_id)
        if not inst:
            raise NotFoundException(message="Institution not found", error_code="INSTITUTION_NOT_FOUND")
        if inst.owner_id == user_id:
            return
        member = await self.member_repo.get_member_by_user_and_inst(user_id, institution_id)
        if not member or member.status != MemberStatus.ACTIVE:
            raise ForbiddenException(message="Access denied to institution resources", error_code="FORBIDDEN")
        permissions = await self.role_repo.get_member_effective_permissions(
            member.id, user_id, institution_id
        )
        if permission_code not in permissions:
            raise ForbiddenException(
                message="You do not have permission to manage courses in this institution",
                error_code="FORBIDDEN",
            )

    async def _can_manage_course(self, course: Course, user_id: UUID) -> bool:
        inst = await self.inst_repo.get_by_id(course.institution_id)
        if inst and inst.owner_id == user_id:
            return True
        member = await self.member_repo.get_member_by_user_and_inst(
            user_id, course.institution_id
        )
        if not member or member.status != MemberStatus.ACTIVE:
            return False
        permissions = await self.role_repo.get_member_effective_permissions(
            member.id, user_id, course.institution_id
        )
        return bool(permissions.intersection({"course.create", "course.update", "course.publish"}))

    def _resolve_file_url(self, file_id: Optional[UUID]) -> Optional[str]:
        if not file_id:
            return None
        return f"/api/v1/storage/files/{file_id}/preview"

    async def _to_course_response(self, course: Course) -> CourseResponse:
        return CourseResponse(
            id=course.id,
            institution_id=course.institution_id,
            title=course.title,
            slug=course.slug,
            subtitle=course.subtitle,
            description=course.description,
            level=course.level.value if hasattr(course.level, "value") else str(course.level),
            status=course.status.value if hasattr(course.status, "value") else str(course.status),
            access_type=course.access_type.value if hasattr(course.access_type, "value") else str(course.access_type),
            visibility=course.visibility.value if hasattr(course.visibility, "value") else str(course.visibility),
            price=course.price,
            discount_price=course.discount_price,
            currency=course.currency,
            thumbnail_url=self._resolve_file_url(course.thumbnail_file_id),
            intro_video_url=self._resolve_file_url(course.intro_video_file_id),
            created_at=course.created_at,
        )

    async def _to_course_detail_response(self, course: Course) -> CourseDetailResponse:
        base = await self._to_course_response(course)

        cat_resp = None
        if course.category_id:
            cat = await self.repo.get_category_by_id(course.category_id)
            if cat:
                cat_resp = CategoryResponse(
                    id=cat.id, name=cat.name, slug=cat.slug, parent_id=cat.parent_id
                )

        tags_resp = [
            TagResponse(id=t.id, name=t.name) for t in (course.tags or [])
        ]

        return CourseDetailResponse(
            **base.model_dump(),
            category=cat_resp,
            tags=tags_resp,
            estimated_duration=float(course.estimated_duration or 0),
            certificate_enabled=course.certificate_enabled,
            allow_reviews=course.allow_reviews,
            allow_download=course.allow_download,
            published_at=course.published_at,
        )

    # Course Core Operations
    async def create_course(
        self, user_id: UUID, payload: CreateCourseRequest
    ) -> CourseResponse:
        await self._check_institution_access(
            payload.institution_id, user_id, permission_code="course.create"
        )

        base_slug = slugify(payload.title)
        slug = base_slug
        existing = await self.repo.get_course_by_slug(slug)
        counter = 1
        while existing:
            slug = f"{base_slug}-{counter}"
            existing = await self.repo.get_course_by_slug(slug)
            counter += 1

        course = await self.repo.create_course(
            institution_id=payload.institution_id,
            created_by=user_id,
            title=payload.title,
            slug=slug,
            subtitle=payload.subtitle,
            description=payload.description,
            category_id=payload.category_id,
            language=payload.language,
            level=CourseLevel(payload.level),
            access_type=CourseAccessType(payload.access_type),
            price=float(payload.price),
            currency=payload.currency,
            certificate_enabled=payload.certificate_enabled,
            allow_reviews=payload.allow_reviews,
            allow_download=payload.allow_download,
        )
        await self._invalidate_course_cache()
        return await self._to_course_response(course)

    async def get_course(
        self, course_id: UUID, user_id: Optional[UUID] = None
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._ensure_course_visible(course, user_id)
        return await self._to_course_detail_response(course)

    async def get_course_by_slug(
        self, slug: str, user_id: Optional[UUID] = None
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_slug(slug)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._ensure_course_visible(course, user_id)
        return await self._to_course_detail_response(course)

    async def _ensure_course_visible(
        self, course: Course, user_id: Optional[UUID]
    ) -> None:
        status = course.status.value if hasattr(course.status, "value") else str(course.status)
        visibility = course.visibility.value if hasattr(course.visibility, "value") else str(course.visibility)
        if status == CourseStatus.PUBLISHED.value and visibility in {
            CourseVisibility.PUBLIC.value,
            CourseVisibility.UNLISTED.value,
        }:
            return
        if user_id and await self._can_manage_course(course, user_id):
            return
        if user_id and status == CourseStatus.PUBLISHED.value:
            from app.services.access_service import AccessService

            access = await AccessService(self.db).can_access_course(course.id, user_id)
            if access.allowed and visibility != CourseVisibility.PRIVATE.value:
                return
            if access.allowed and visibility == CourseVisibility.PRIVATE.value:
                # Private free courses still require an explicit enrollment or team access.
                if access.reason != "Free Course":
                    return
        raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

    async def list_courses(
        self,
        page: int = 1,
        limit: int = 20,
        institution_id: Optional[UUID] = None,
        category_id: Optional[UUID] = None,
        level: Optional[str] = None,
        status: Optional[str] = None,
        visibility: Optional[str] = None,
        access_type: Optional[str] = None,
        search: Optional[str] = None,
        sort: str = "desc",
        user_id: Optional[UUID] = None,
    ) -> CourseListResponse:
        # Non-public discovery must be explicitly scoped to an institution and
        # to a course manager. Unscoped results are always public published courses.
        requests_hidden_courses = status not in (None, "PUBLISHED") or visibility not in (None, "PUBLIC")
        if requests_hidden_courses and institution_id and user_id:
            await self._check_institution_access(
                institution_id, user_id, permission_code="course.update"
            )
            if status == "ALL":
                status = None
            if visibility == "ALL":
                visibility = None
        else:
            status = "PUBLISHED"
            visibility = "PUBLIC"
        cache_k = search_key(
            "course_list",
            page=page,
            limit=limit,
            institution_id=str(institution_id) if institution_id else None,
            category_id=str(category_id) if category_id else None,
            level=level,
            status=status,
            visibility=visibility,
            access_type=access_type,
            search=search,
            sort=sort,
            user_id=str(user_id) if institution_id and user_id else None,
        )
        cached = await cache_get(self.redis, cache_k)
        if cached:
            return CourseListResponse.model_validate(cached)

        courses, total = await self.repo.list_courses(
            page=page,
            limit=limit,
            institution_id=institution_id,
            category_id=category_id,
            level=level,
            status=status,
            visibility=visibility,
            access_type=access_type,
            search=search,
            sort=sort,
        )
        responses = [await self._to_course_response(c) for c in courses]
        res = CourseListResponse(total=total, page=page, limit=limit, items=responses)
        await cache_set(self.redis, cache_k, res.model_dump(mode="json"), ttl=settings.CACHE_TTL_COURSE_LISTING)
        return res

    async def update_course(
        self, course_id: UUID, user_id: UUID, payload: UpdateCourseRequest
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(
            course.institution_id, user_id, permission_code="course.update"
        )

        update_dict = payload.model_dump(exclude_unset=True)
        if "title" in update_dict and update_dict["title"]:
            base_slug = slugify(update_dict["title"])
            if base_slug != course.slug:
                slug = base_slug
                existing = await self.repo.get_course_by_slug(slug)
                counter = 1
                while existing and existing.id != course.id:
                    slug = f"{base_slug}-{counter}"
                    existing = await self.repo.get_course_by_slug(slug)
                    counter += 1
                update_dict["slug"] = slug

        updated = await self.repo.update_course(course, update_dict)
        await self._invalidate_course_cache()
        return await self._to_course_detail_response(updated)

    async def soft_delete_course(self, course_id: UUID, user_id: UUID) -> None:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(
            course.institution_id, user_id, permission_code="course.delete"
        )
        success = await self.repo.soft_delete_course(course_id)
        if not success:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._invalidate_course_cache()

    async def publish_course(self, course_id: UUID, user_id: UUID) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(
            course.institution_id, user_id, permission_code="course.publish"
        )
        if not course.description or len(course.description) < 10:
            raise ValidationException(
                message="Course description is too short to publish",
                error_code="PUBLISH_VALIDATION_FAILED",
            )

        lesson_rows = await self.db.execute(
            select(Lesson, LessonContent)
            .join(CourseModule, CourseModule.id == Lesson.module_id)
            .outerjoin(LessonContent, LessonContent.lesson_id == Lesson.id)
            .where(
                CourseModule.course_id == course_id,
                CourseModule.is_published.is_(True),
                Lesson.status == LessonStatus.PUBLISHED,
            )
        )
        usable_lesson_found = False
        for lesson, content in lesson_rows.all():
            if not content:
                continue
            lesson_type = lesson.lesson_type
            content_type = content.content_type
            if lesson_type == LessonType.VIDEO:
                usable_lesson_found = content_type == ContentType.VIDEO and bool(content.file_id)
            elif lesson_type == LessonType.PDF:
                usable_lesson_found = content_type == ContentType.PDF and bool(content.file_id)
            elif lesson_type == LessonType.LINK:
                usable_lesson_found = content_type == ContentType.LINK and is_http_url(content.external_url)
            elif lesson_type == LessonType.QUIZ:
                quiz_id = await self.db.scalar(
                    select(Quiz.id).where(
                        Quiz.lesson_id == lesson.id,
                        Quiz.status == QuizStatus.PUBLISHED,
                    )
                )
                question_count = 0
                if quiz_id:
                    question_count = await self.db.scalar(
                        select(func.count(QuizQuestion.id)).where(QuizQuestion.quiz_id == quiz_id)
                    ) or 0
                usable_lesson_found = (
                    content_type == ContentType.TEXT and bool(quiz_id and question_count > 0)
                )
            elif lesson_type in {LessonType.ASSIGNMENT, LessonType.LIVE}:
                usable_lesson_found = bool(
                    (content.text_content and content.text_content.strip())
                    or is_http_url(content.external_url)
                    or content.file_id
                )
            if usable_lesson_found:
                break

        if not usable_lesson_found:
            raise ValidationException(
                message=(
                    "A course needs at least one published lesson with content matching its lesson type. "
                    "Attach a video, file, link, or publish a quiz with questions before publishing the course."
                ),
                error_code="PUBLISH_VALIDATION_FAILED",
            )

        now = datetime.now(timezone.utc)
        if self.sub_service:
            await self.sub_service.check_entitlement(course.institution_id, "courses.max_published", Decimal("1.00"))

        updated = await self.repo.update_course(
            course, {"status": CourseStatus.PUBLISHED, "published_at": now}
        )
        await self._invalidate_course_cache()
        return await self._to_course_detail_response(updated)

    async def draft_course(self, course_id: UUID, user_id: UUID) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)
        updated = await self.repo.update_course(course, {"status": CourseStatus.DRAFT})
        await self._invalidate_course_cache()
        return await self._to_course_detail_response(updated)

    async def archive_course(self, course_id: UUID, user_id: UUID) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(
            course.institution_id, user_id, permission_code="course.archive"
        )

        updated = await self.repo.update_course(course, {"status": CourseStatus.ARCHIVED})
        await self._invalidate_course_cache()
        return await self._to_course_detail_response(updated)

    async def restore_course(self, course_id: UUID, user_id: UUID) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id, include_deleted=True)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(
            course.institution_id, user_id, permission_code="course.delete"
        )

        updated = await self.repo.update_course(
            course, {"is_deleted": False, "deleted_at": None, "status": CourseStatus.DRAFT}
        )
        await self._invalidate_course_cache()
        return await self._to_course_detail_response(updated)

    async def duplicate_course(self, course_id: UUID, user_id: UUID) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)

        new_title = f"Copy of {course.title}"
        base_slug = slugify(new_title)
        slug = base_slug
        existing = await self.repo.get_course_by_slug(slug)
        counter = 1
        while existing:
            slug = f"{base_slug}-{counter}"
            existing = await self.repo.get_course_by_slug(slug)
            counter += 1

        new_course = await self.repo.create_course(
            institution_id=course.institution_id,
            created_by=user_id,
            title=new_title,
            slug=slug,
            subtitle=course.subtitle,
            description=course.description,
            category_id=course.category_id,
            language=course.language,
            level=course.level,
            access_type=course.access_type,
            price=float(course.price),
            currency=course.currency,
            certificate_enabled=course.certificate_enabled,
            allow_reviews=course.allow_reviews,
            allow_download=course.allow_download,
        )
        await self._invalidate_course_cache()
        return await self._to_course_detail_response(new_course)

    # Media & Pricing Updates
    async def set_thumbnail(
        self, course_id: UUID, file_id: Optional[UUID], user_id: UUID
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)

        updated = await self.repo.update_course(course, {"thumbnail_file_id": file_id})
        return await self._to_course_detail_response(updated)

    async def set_intro_video(
        self, course_id: UUID, file_id: Optional[UUID], user_id: UUID
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)

        updated = await self.repo.update_course(course, {"intro_video_file_id": file_id})
        return await self._to_course_detail_response(updated)

    async def update_pricing(
        self, course_id: UUID, user_id: UUID, payload: PricingRequest
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(
            course.institution_id, user_id, permission_code="payment.manage"
        )

        updated = await self.repo.update_course(
            course,
            {
                "access_type": CourseAccessType(payload.access_type),
                "price": float(payload.price),
                "discount_price": float(payload.discount_price) if payload.discount_price is not None else None,
                "currency": payload.currency,
            },
        )
        return await self._to_course_detail_response(updated)

    async def update_visibility(
        self, course_id: UUID, user_id: UUID, visibility: str
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)

        updated = await self.repo.update_course(
            course, {"visibility": CourseVisibility(visibility)}
        )
        return await self._to_course_detail_response(updated)

    # Categories & Tags
    async def create_category(
        self,
        payload: CategoryRequest,
        institution_id: Optional[UUID] = None,
        user_id: Optional[UUID] = None,
    ) -> CategoryResponse:
        target_inst_id = institution_id or payload.institution_id
        if target_inst_id and user_id:
            await self._check_institution_access(target_inst_id, user_id)

        slug = slugify(payload.name)
        existing = await self.repo.get_category_by_slug(slug, institution_id=target_inst_id)
        if existing:
            return CategoryResponse(
                id=existing.id,
                name=existing.name,
                slug=existing.slug,
                parent_id=existing.parent_id,
                institution_id=existing.institution_id,
                description=existing.description,
                icon_name=existing.icon_name,
                color_token=existing.color_token,
            )

        cat = await self.repo.create_category(
            name=payload.name,
            slug=slug,
            parent_id=payload.parent_id,
            institution_id=target_inst_id,
            description=payload.description,
            icon_name=payload.icon_name,
            color_token=payload.color_token,
        )
        return CategoryResponse(
            id=cat.id,
            name=cat.name,
            slug=cat.slug,
            parent_id=cat.parent_id,
            institution_id=cat.institution_id,
            description=cat.description,
            icon_name=cat.icon_name,
            color_token=cat.color_token,
        )

    async def list_categories(
        self, institution_id: Optional[UUID] = None, include_global: bool = True
    ) -> List[CategoryResponse]:
        cats = await self.repo.list_categories(
            institution_id=institution_id, include_global=include_global
        )
        return [
            CategoryResponse(
                id=c.id,
                name=c.name,
                slug=c.slug,
                parent_id=c.parent_id,
                institution_id=c.institution_id,
                description=c.description,
                icon_name=c.icon_name,
                color_token=c.color_token,
            )
            for c in cats
        ]

    async def update_category(
        self,
        category_id: UUID,
        payload: CategoryRequest,
        user_id: Optional[UUID] = None,
    ) -> CategoryResponse:
        cat = await self.repo.get_category_by_id(category_id)
        if not cat:
            raise NotFoundException(message="Category not found", error_code="CATEGORY_NOT_FOUND")

        if cat.institution_id and user_id:
            await self._check_institution_access(cat.institution_id, user_id)

        slug = slugify(payload.name)
        updated = await self.repo.update_category(
            cat,
            {
                "name": payload.name,
                "slug": slug,
                "parent_id": payload.parent_id,
                "description": payload.description,
                "icon_name": payload.icon_name,
                "color_token": payload.color_token,
            },
        )
        return CategoryResponse(
            id=updated.id,
            name=updated.name,
            slug=updated.slug,
            parent_id=updated.parent_id,
            institution_id=updated.institution_id,
            description=updated.description,
            icon_name=updated.icon_name,
            color_token=updated.color_token,
        )

    async def delete_category(
        self, category_id: UUID, user_id: Optional[UUID] = None
    ) -> None:
        cat = await self.repo.get_category_by_id(category_id)
        if not cat:
            raise NotFoundException(message="Category not found", error_code="CATEGORY_NOT_FOUND")

        if cat.institution_id and user_id:
            await self._check_institution_access(cat.institution_id, user_id)

        success = await self.repo.delete_category(category_id)
        if not success:
            raise NotFoundException(message="Category not found", error_code="CATEGORY_NOT_FOUND")

    async def create_tag(self, payload: TagCreateRequest) -> TagResponse:
        tag = await self.repo.create_tag(name=payload.name)
        return TagResponse(id=tag.id, name=tag.name)

    async def list_tags(self) -> List[TagResponse]:
        tags = await self.repo.list_tags()
        return [TagResponse(id=t.id, name=t.name) for t in tags]

    async def update_tag(self, tag_id: UUID, payload: TagCreateRequest) -> TagResponse:
        tag = await self.repo.get_tag_by_id(tag_id)
        if not tag:
            raise NotFoundException(message="Tag not found", error_code="TAG_NOT_FOUND")
        updated = await self.repo.update_tag(tag, payload.name)
        return TagResponse(id=updated.id, name=updated.name)

    async def delete_tag(self, tag_id: UUID) -> None:
        success = await self.repo.delete_tag(tag_id)
        if not success:
            raise NotFoundException(message="Tag not found", error_code="TAG_NOT_FOUND")

    async def assign_course_tags(
        self, course_id: UUID, tag_ids: List[UUID], user_id: UUID
    ) -> CourseDetailResponse:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)

        updated = await self.repo.assign_course_tags(course, tag_ids)
        return await self._to_course_detail_response(updated)

    async def remove_course_tag(
        self, course_id: UUID, tag_id: UUID, user_id: UUID
    ) -> None:
        course = await self.repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        await self._check_institution_access(course.institution_id, user_id)
        await self.repo.remove_course_tag(course_id, tag_id)

    # Discovery Feeds
    async def get_public_courses(
        self,
        page: int = 1,
        limit: int = 20,
        access_type: Optional[str] = None,
        sort: str = "desc",
    ) -> CourseListResponse:
        return await self.list_courses(
            page=page,
            limit=limit,
            status="PUBLISHED",
            visibility="PUBLIC",
            access_type=access_type,
            sort=sort,
        )

    async def get_course_statistics(self, course_id: UUID) -> CourseStatisticsResponse:
        stats = await self.repo.get_course_statistics(course_id)
        return CourseStatisticsResponse(**stats)
