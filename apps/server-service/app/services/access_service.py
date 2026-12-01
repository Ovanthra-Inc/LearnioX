from typing import Optional
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundException
from app.models.course import CourseAccessType, CourseStatus, CourseVisibility
from app.models.curriculum import LessonVisibility
from app.models.enrollment import EnrollmentStatus
from app.repositories.course_repository import CourseRepository
from app.repositories.curriculum_repository import CurriculumRepository
from app.repositories.enrollment_repository import EnrollmentRepository
from app.repositories.payment_repository import PaymentRepository
from app.schemas.payment import CourseAccessResponse, LessonAccessResponse


class AccessService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.payment_repo = PaymentRepository(db)
        self.course_repo = CourseRepository(db)
        self.curriculum_repo = CurriculumRepository(db)
        self.enrollment_repo = EnrollmentRepository(db)

    async def can_access_course(
        self, course_id: UUID, user_id: Optional[UUID] = None
    ) -> CourseAccessResponse:
        course = await self.course_repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

        status = course.status.value if hasattr(course.status, "value") else str(course.status)
        visibility = course.visibility.value if hasattr(course.visibility, "value") else str(course.visibility)
        if status != CourseStatus.PUBLISHED.value:
            return CourseAccessResponse(
                allowed=False, reason="Course is not published", access_type=str(course.access_type)
            )

        access_type_str = course.access_type.value if hasattr(course.access_type, "value") else str(course.access_type)

        # Private courses require explicit membership/enrollment/purchase even
        # when their configured price is zero.
        if visibility == CourseVisibility.PRIVATE.value and not user_id:
            return CourseAccessResponse(
                allowed=False, reason="Authentication Required", access_type=access_type_str
            )

        if user_id:
            is_member = await self.payment_repo.is_user_institution_member(user_id, course.institution_id)
            if is_member:
                return CourseAccessResponse(allowed=True, reason="Institution Team Member", access_type="TEAM_MEMBER")

            has_purchased = await self.payment_repo.has_user_purchased_course(user_id, course_id)
            if has_purchased:
                return CourseAccessResponse(allowed=True, reason="Course Purchased", access_type="PURCHASED")

            has_sub = await self.payment_repo.has_user_active_plan_for_course(user_id, course_id)
            if has_sub:
                return CourseAccessResponse(allowed=True, reason="Active Membership Subscription", access_type="MEMBERSHIP")

            enr = await self.enrollment_repo.find_enrollment(user_id, course_id)
            enrollment_status = (
                enr.status.value
                if enr and hasattr(enr.status, "value")
                else str(enr.status) if enr else ""
            )
            if enr and enrollment_status == EnrollmentStatus.ACTIVE.value:
                return CourseAccessResponse(allowed=True, reason="Active Enrollment", access_type=access_type_str)

        if access_type_str == CourseAccessType.FREE.value and visibility != CourseVisibility.PRIVATE.value:
            return CourseAccessResponse(allowed=True, reason="Free Course", access_type=access_type_str)

        if not user_id:
            return CourseAccessResponse(allowed=False, reason="Authentication Required", access_type=access_type_str)

        return CourseAccessResponse(allowed=False, reason="Enrollment / Purchase Required", access_type=access_type_str)

    async def can_access_lesson(
        self, lesson_id: UUID, user_id: Optional[UUID] = None
    ) -> LessonAccessResponse:
        lesson = await self.curriculum_repo.get_lesson_by_id(lesson_id)
        if not lesson:
            raise NotFoundException(message="Lesson not found", error_code="LESSON_NOT_FOUND")

        module = await self.curriculum_repo.get_module_by_id(lesson.module_id)
        if not module:
            raise NotFoundException(message="Module not found", error_code="MODULE_NOT_FOUND")
        course = await self.course_repo.get_course_by_id(module.course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

        course_status = course.status.value if hasattr(course.status, "value") else str(course.status)
        course_visibility = course.visibility.value if hasattr(course.visibility, "value") else str(course.visibility)
        if course_status != CourseStatus.PUBLISHED.value:
            return LessonAccessResponse(allowed=False, reason="Course is not published")

        lesson_status = lesson.status.value if hasattr(lesson.status, "value") else str(lesson.status)
        if lesson_status != "PUBLISHED":
            return LessonAccessResponse(allowed=False, reason="Lesson is not published")

        public_course = course_visibility in {
            CourseVisibility.PUBLIC.value,
            CourseVisibility.UNLISTED.value,
        }
        visibility_str = lesson.visibility.value if hasattr(lesson.visibility, "value") else str(lesson.visibility)
        if public_course and (lesson.is_preview or visibility_str == LessonVisibility.PUBLIC.value):
            return LessonAccessResponse(
                allowed=True,
                reason="Free Preview Lesson" if lesson.is_preview else "Public Lesson",
            )

        course_access = await self.can_access_course(module.course_id, user_id=user_id)
        if not course_access.allowed:
            return LessonAccessResponse(allowed=False, reason=course_access.reason)

        if lesson.is_preview:
            return LessonAccessResponse(allowed=True, reason="Free Preview Lesson")

        if visibility_str == LessonVisibility.PUBLIC.value:
            return LessonAccessResponse(allowed=True, reason="Public Lesson")

        if course_access.allowed:
            return LessonAccessResponse(allowed=True, reason=f"Allowed via {course_access.reason}")

        return LessonAccessResponse(allowed=False, reason="Course Enrollment or Purchase Required")
