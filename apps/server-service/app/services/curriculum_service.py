from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    ConflictException,
    ForbiddenException,
    NotFoundException,
    ValidationException,
)
from app.models.curriculum import (
    ContentType,
    CourseModule,
    Lesson,
    LessonContent,
    LessonResource,
    LessonStatus,
    LessonType,
    LessonVisibility,
)
from app.models.course import CourseStatus, CourseVisibility
from app.models.assessment import Quiz, QuizQuestion, QuizStatus
from app.models.file import FileRecord
from app.models.member import MemberStatus
from app.repositories.course_repository import CourseRepository
from app.repositories.curriculum_repository import CurriculumRepository
from app.repositories.institution_repository import InstitutionRepository
from app.repositories.member_repository import MemberRepository
from app.repositories.role_repository import RoleRepository
from app.schemas.curriculum import (
    AttachContentRequest,
    ContentStatisticsResponse,
    CourseStructureModuleResponse,
    CourseStructureResponse,
    CreateLessonRequest,
    CreateModuleRequest,
    LessonContentResponse,
    LessonResponse,
    ModuleResponse,
    ReorderLessonsRequest,
    ReorderModulesRequest,
    ResourceRequest,
    ResourceResponse,
    ScheduleLessonRequest,
    UpdateLessonRequest,
    UpdateModuleRequest,
)
from app.utils.curriculum_validation import has_usable_lesson_content


class CurriculumService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = CurriculumRepository(db)
        self.course_repo = CourseRepository(db)
        self.inst_repo = InstitutionRepository(db)
        self.member_repo = MemberRepository(db)
        self.role_repo = RoleRepository(db)

    async def _verify_course_ownership(self, course_id: UUID, user_id: UUID) -> None:
        course = await self.course_repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")
        inst = await self.inst_repo.get_by_id(course.institution_id)
        if not inst:
            raise NotFoundException(message="Institution not found", error_code="INSTITUTION_NOT_FOUND")
        if inst.owner_id == user_id:
            return
        member = await self.member_repo.get_member_by_user_and_inst(user_id, course.institution_id)
        if not member or member.status != MemberStatus.ACTIVE:
            raise ForbiddenException(message="Access denied to course resources", error_code="FORBIDDEN")
        permissions = await self.role_repo.get_member_effective_permissions(
            member.id, user_id, course.institution_id
        )
        if "course.update" not in permissions:
            raise ForbiddenException(
                message="You do not have permission to manage course curriculum",
                error_code="FORBIDDEN",
            )

    async def _verify_module_ownership(self, module_id: UUID, user_id: UUID) -> CourseModule:
        module = await self.repo.get_module_by_id(module_id)
        if not module:
            raise NotFoundException(message="Module not found", error_code="MODULE_NOT_FOUND")
        await self._verify_course_ownership(module.course_id, user_id)
        return module

    async def _verify_lesson_ownership(self, lesson_id: UUID, user_id: UUID) -> Lesson:
        lesson = await self.repo.get_lesson_by_id(lesson_id)
        if not lesson:
            raise NotFoundException(message="Lesson not found", error_code="LESSON_NOT_FOUND")
        await self._verify_module_ownership(lesson.module_id, user_id)
        return lesson

    def _resolve_file_url(self, file_id: Optional[UUID]) -> Optional[str]:
        if not file_id:
            return None
        return f"/api/v1/storage/files/{file_id}/preview"

    async def _to_module_response(self, module: CourseModule) -> ModuleResponse:
        return ModuleResponse(
            id=module.id,
            course_id=module.course_id,
            title=module.title,
            description=module.description,
            position=module.position,
            is_free=module.is_free,
            is_published=module.is_published,
            created_at=module.created_at,
        )

    async def _to_lesson_content_response(
        self, content: Optional[LessonContent]
    ) -> Optional[LessonContentResponse]:
        if not content:
            return None
        return LessonContentResponse(
            id=content.id,
            lesson_id=content.lesson_id,
            file_id=content.file_id,
            file_url=self._resolve_file_url(content.file_id),
            external_url=content.external_url,
            text_content=content.text_content,
            content_type=content.content_type.value if hasattr(content.content_type, "value") else str(content.content_type),
            created_at=content.created_at,
        )

    async def _to_resource_response(self, resource: LessonResource) -> ResourceResponse:
        return ResourceResponse(
            id=resource.id,
            lesson_id=resource.lesson_id,
            file_id=resource.file_id,
            file_url=self._resolve_file_url(resource.file_id),
            title=resource.title,
            created_at=resource.created_at,
        )

    async def _to_lesson_response(
        self, lesson: Lesson, include_content: bool = True
    ) -> LessonResponse:
        content = await self.repo.get_lesson_content(lesson.id) if include_content else None
        resources = await self.repo.list_resources(lesson.id) if include_content else []

        content_resp = await self._to_lesson_content_response(content)
        resources_resp = [await self._to_resource_response(r) for r in resources]

        return LessonResponse(
            id=lesson.id,
            module_id=lesson.module_id,
            title=lesson.title,
            description=lesson.description,
            lesson_type=lesson.lesson_type.value if hasattr(lesson.lesson_type, "value") else str(lesson.lesson_type),
            duration=lesson.duration,
            visibility=lesson.visibility.value if hasattr(lesson.visibility, "value") else str(lesson.visibility),
            status=lesson.status.value if hasattr(lesson.status, "value") else str(lesson.status),
            scheduled_at=lesson.scheduled_at,
            is_preview=lesson.is_preview,
            position=lesson.position,
            content=content_resp,
            resources=resources_resp,
            created_at=lesson.created_at,
        )

    # Module Services
    async def create_module(
        self, course_id: UUID, user_id: UUID, payload: CreateModuleRequest
    ) -> ModuleResponse:
        await self._verify_course_ownership(course_id, user_id)

        module = await self.repo.create_module(
            course_id=course_id,
            title=payload.title,
            description=payload.description,
            is_free=payload.is_free,
            created_by=user_id,
        )
        return await self._to_module_response(module)

    async def get_module(self, module_id: UUID) -> ModuleResponse:
        module = await self.repo.get_module_by_id(module_id)
        if not module:
            raise NotFoundException(message="Module not found", error_code="MODULE_NOT_FOUND")
        return await self._to_module_response(module)

    async def list_modules(self, course_id: UUID) -> List[ModuleResponse]:
        modules = await self.repo.list_modules(course_id)
        return [await self._to_module_response(m) for m in modules]

    async def update_module(
        self, module_id: UUID, user_id: UUID, payload: UpdateModuleRequest
    ) -> ModuleResponse:
        module = await self._verify_module_ownership(module_id, user_id)

        update_dict = payload.model_dump(exclude_unset=True)
        updated = await self.repo.update_module(module, update_dict)
        return await self._to_module_response(updated)

    async def delete_module(self, module_id: UUID, user_id: UUID) -> None:
        await self._verify_module_ownership(module_id, user_id)
        success = await self.repo.delete_module(module_id)
        if not success:
            raise NotFoundException(message="Module not found", error_code="MODULE_NOT_FOUND")

    async def reorder_modules(
        self, course_id: UUID, user_id: UUID, payload: ReorderModulesRequest
    ) -> None:
        await self._verify_course_ownership(course_id, user_id)
        await self.repo.reorder_modules(course_id, payload.module_ids)

    # Lesson Services
    async def create_lesson(
        self, module_id: UUID, user_id: UUID, payload: CreateLessonRequest
    ) -> LessonResponse:
        await self._verify_module_ownership(module_id, user_id)

        lesson = await self.repo.create_lesson(
            module_id=module_id,
            title=payload.title,
            description=payload.description,
            lesson_type=LessonType(payload.lesson_type),
            visibility=LessonVisibility(payload.visibility),
            is_preview=payload.is_preview,
            created_by=user_id,
        )
        return await self._to_lesson_response(lesson)

    async def get_lesson(self, lesson_id: UUID) -> LessonResponse:
        lesson = await self.repo.get_lesson_by_id(lesson_id)
        if not lesson:
            raise NotFoundException(message="Lesson not found", error_code="LESSON_NOT_FOUND")
        return await self._to_lesson_response(lesson)

    async def list_lessons(self, module_id: UUID, preview_only: bool = False) -> List[LessonResponse]:
        lessons = await self.repo.list_lessons(module_id, preview_only=preview_only)
        return [await self._to_lesson_response(l) for l in lessons]

    async def search_lessons(
        self,
        keyword: Optional[str] = None,
        course_id: Optional[UUID] = None,
        module_id: Optional[UUID] = None,
        lesson_type: Optional[str] = None,
        status: Optional[str] = None,
    ) -> List[LessonResponse]:
        lessons = await self.repo.search_lessons(
            keyword=keyword,
            course_id=course_id,
            module_id=module_id,
            lesson_type=lesson_type,
            status=status,
        )
        return [await self._to_lesson_response(l) for l in lessons]

    async def update_lesson(
        self, lesson_id: UUID, user_id: UUID, payload: UpdateLessonRequest
    ) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        update_dict = payload.model_dump(exclude_unset=True)
        if "visibility" in update_dict and update_dict["visibility"]:
            update_dict["visibility"] = LessonVisibility(update_dict["visibility"])

        updated = await self.repo.update_lesson(lesson, update_dict)
        return await self._to_lesson_response(updated)

    async def delete_lesson(self, lesson_id: UUID, user_id: UUID) -> None:
        await self._verify_lesson_ownership(lesson_id, user_id)
        success = await self.repo.delete_lesson(lesson_id)
        if not success:
            raise NotFoundException(message="Lesson not found", error_code="LESSON_NOT_FOUND")

    async def reorder_lessons(
        self, module_id: UUID, user_id: UUID, payload: ReorderLessonsRequest
    ) -> None:
        await self._verify_module_ownership(module_id, user_id)
        await self.repo.reorder_lessons(module_id, payload.lesson_ids)

    async def publish_lesson(self, lesson_id: UUID, user_id: UUID) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        content = await self.repo.get_lesson_content(lesson_id)
        if not content:
            raise ValidationException(
                message="Cannot publish lesson without content attached",
                error_code="PUBLISH_VALIDATION_FAILED",
            )

        has_published_quiz_questions = False
        if lesson.lesson_type == LessonType.QUIZ:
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
                has_published_quiz_questions = question_count > 0
        file_mime_type = None
        if lesson.lesson_type in {LessonType.VIDEO, LessonType.PDF} and content.file_id:
            file_record = await self.db.get(FileRecord, content.file_id)
            if file_record and not file_record.is_deleted:
                file_mime_type = file_record.mime_type
        content_is_usable = has_usable_lesson_content(
            lesson.lesson_type,
            content,
            has_published_quiz_questions=has_published_quiz_questions,
            file_mime_type=file_mime_type,
        )

        if not content_is_usable:
            expected_content = {
                LessonType.VIDEO: "a video file",
                LessonType.PDF: "a PDF file",
                LessonType.LINK: "a valid external link",
                LessonType.QUIZ: "a published quiz with at least one question",
                LessonType.ASSIGNMENT: "assignment instructions, a file, or a link",
                LessonType.LIVE: "a meeting link or live-session instructions",
            }.get(lesson.lesson_type, "usable lesson content")
            raise ValidationException(
                message=f"Cannot publish this {lesson.lesson_type.value.lower()} lesson without {expected_content}.",
                error_code="PUBLISH_VALIDATION_FAILED",
            )

        updated = await self.repo.update_lesson(lesson, {"status": LessonStatus.PUBLISHED})
        return await self._to_lesson_response(updated)

    async def draft_lesson(self, lesson_id: UUID, user_id: UUID) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        updated = await self.repo.update_lesson(lesson, {"status": LessonStatus.DRAFT})
        return await self._to_lesson_response(updated)

    async def schedule_lesson(
        self, lesson_id: UUID, user_id: UUID, payload: ScheduleLessonRequest
    ) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        updated = await self.repo.update_lesson(
            lesson,
            {"status": LessonStatus.SCHEDULED, "scheduled_at": payload.publish_at},
        )
        return await self._to_lesson_response(updated)

    async def update_visibility(
        self, lesson_id: UUID, user_id: UUID, visibility: str
    ) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        updated = await self.repo.update_lesson(
            lesson, {"visibility": LessonVisibility(visibility)}
        )
        return await self._to_lesson_response(updated)

    async def update_preview(
        self, lesson_id: UUID, user_id: UUID, is_preview: bool
    ) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        updated = await self.repo.update_lesson(lesson, {"is_preview": is_preview})
        return await self._to_lesson_response(updated)

    async def update_duration(
        self, lesson_id: UUID, user_id: UUID, duration: int
    ) -> LessonResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        updated = await self.repo.update_lesson(lesson, {"duration": duration})
        return await self._to_lesson_response(updated)

    # Content & Resource Services
    async def attach_content(
        self, lesson_id: UUID, user_id: UUID, payload: AttachContentRequest
    ) -> LessonContentResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        ctype = ContentType(payload.content_type)
        if ctype in [ContentType.VIDEO, ContentType.PDF, ContentType.FILE] and not payload.file_id:
            raise ValidationException(
                message=f"file_id required for {payload.content_type} content",
                error_code="MISSING_FILE_ID",
            )
        if payload.file_id:
            file_record = await self.db.get(FileRecord, payload.file_id)
            if not file_record or file_record.is_deleted or not (
                file_record.uploaded_by == user_id or file_record.is_public
            ):
                raise ValidationException(message="File is unavailable for this lesson", error_code="INVALID_FILE")
            mime_type = (file_record.mime_type or "").lower()
            if (ctype == ContentType.VIDEO and not mime_type.startswith("video/")) or (
                ctype == ContentType.PDF and mime_type != "application/pdf"
            ):
                raise ValidationException(message="File type does not match lesson content", error_code="INVALID_FILE_TYPE")
        if ctype == ContentType.LINK and not payload.external_url:
            raise ValidationException(
                message="external_url required for LINK content", error_code="MISSING_EXTERNAL_URL"
            )
        if ctype == ContentType.TEXT and not payload.text_content:
            raise ValidationException(
                message="text_content required for TEXT content", error_code="MISSING_TEXT_CONTENT"
            )

        content = await self.repo.save_lesson_content(
            lesson_id=lesson_id,
            file_id=payload.file_id,
            external_url=payload.external_url,
            text_content=payload.text_content,
            content_type=ctype,
        )
        return await self._to_lesson_content_response(content)

    async def update_lesson_material(
        self, lesson_id: UUID, user_id: UUID, text_content: Optional[str]
    ) -> LessonContentResponse:
        await self._verify_lesson_ownership(lesson_id, user_id)
        content = await self.repo.get_lesson_content(lesson_id)
        if not content:
            raise NotFoundException(message="Content not found", error_code="CONTENT_NOT_FOUND")
        if content.content_type == ContentType.TEXT and not (text_content or "").strip():
            raise ValidationException(message="Text content cannot be empty", error_code="MISSING_TEXT_CONTENT")
        content.text_content = text_content
        await self.db.flush()
        return await self._to_lesson_content_response(content)

    async def get_content(self, lesson_id: UUID) -> LessonContentResponse:
        content = await self.repo.get_lesson_content(lesson_id)
        if not content:
            raise NotFoundException(message="Content not found", error_code="CONTENT_NOT_FOUND")
        return await self._to_lesson_content_response(content)

    async def remove_content(self, lesson_id: UUID, user_id: UUID) -> None:
        await self._verify_lesson_ownership(lesson_id, user_id)
        success = await self.repo.delete_lesson_content(lesson_id)
        if not success:
            raise NotFoundException(message="Content not found", error_code="CONTENT_NOT_FOUND")

    async def add_resource(
        self, lesson_id: UUID, user_id: UUID, payload: ResourceRequest
    ) -> ResourceResponse:
        lesson = await self._verify_lesson_ownership(lesson_id, user_id)

        resource = await self.repo.add_resource(
            lesson_id=lesson_id, file_id=payload.file_id, title=payload.title
        )
        return await self._to_resource_response(resource)

    async def list_resources(self, lesson_id: UUID) -> List[ResourceResponse]:
        resources = await self.repo.list_resources(lesson_id)
        return [await self._to_resource_response(r) for r in resources]

    async def remove_resource(self, resource_id: UUID, lesson_id: UUID, user_id: UUID) -> None:
        await self._verify_lesson_ownership(lesson_id, user_id)
        success = await self.repo.delete_resource(resource_id=resource_id, lesson_id=lesson_id)
        if not success:
            raise NotFoundException(message="Resource not found", error_code="RESOURCE_NOT_FOUND")

    # Structure & Statistics Services
    async def get_course_structure(
        self, course_id: UUID, user_id: Optional[UUID] = None
    ) -> CourseStructureResponse:
        course = await self.course_repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

        status = course.status.value if hasattr(course.status, "value") else str(course.status)
        visibility = course.visibility.value if hasattr(course.visibility, "value") else str(course.visibility)
        is_manager = False
        if user_id:
            inst = await self.inst_repo.get_by_id(course.institution_id)
            if inst and inst.owner_id == user_id:
                is_manager = True
            else:
                member = await self.member_repo.get_member_by_user_and_inst(
                    user_id, course.institution_id
                )
                if member and member.status == MemberStatus.ACTIVE:
                    permissions = await self.role_repo.get_member_effective_permissions(
                        member.id, user_id, course.institution_id
                    )
                    is_manager = bool(
                        permissions.intersection(
                            {"course.create", "course.update", "course.publish"}
                        )
                    )

        is_public_toc = (
            status == CourseStatus.PUBLISHED.value
            and visibility in {CourseVisibility.PUBLIC.value, CourseVisibility.UNLISTED.value}
        )
        has_course_access = False
        if user_id and status == CourseStatus.PUBLISHED.value and not is_manager:
            from app.services.access_service import AccessService

            has_course_access = (
                await AccessService(self.db).can_access_course(course_id, user_id)
            ).allowed
        if not is_manager and not is_public_toc and not has_course_access:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

        modules = await self.repo.list_modules(course_id)
        module_responses = []

        for m in modules:
            if not is_manager and not m.is_published:
                continue
            m_resp = await self._to_module_response(m)
            lessons = await self.repo.list_lessons(m.id)
            lesson_responses = []
            for lesson in lessons:
                lesson_status = lesson.status.value if hasattr(lesson.status, "value") else str(lesson.status)
                if not is_manager and lesson_status != "PUBLISHED":
                    continue
                include_content = is_manager or has_course_access
                if not include_content and user_id:
                    from app.services.access_service import AccessService

                    include_content = (
                        await AccessService(self.db).can_access_lesson(lesson.id, user_id)
                    ).allowed
                lesson_responses.append(
                    await self._to_lesson_response(lesson, include_content=include_content)
                )

            module_responses.append(
                CourseStructureModuleResponse(
                    **m_resp.model_dump(), lessons=lesson_responses
                )
            )

        return CourseStructureResponse(course_id=course_id, modules=module_responses)

    async def get_content_statistics(self, course_id: UUID) -> ContentStatisticsResponse:
        stats = await self.repo.get_content_statistics(course_id)
        return ContentStatisticsResponse(**stats)
