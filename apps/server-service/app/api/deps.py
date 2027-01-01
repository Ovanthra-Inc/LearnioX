from datetime import datetime
from typing import Callable, Optional
from uuid import UUID
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_

from app.cache.redis_client import (
    get_redis,
    cache_get,
    cache_set,
    cache_delete,
    user_key,
    tenant_key,
)
from app.core.config import settings
from app.core.exceptions import ForbiddenException, NotFoundException, UnauthorizedException
from app.core.security import decode_token
from app.database.session import get_db
from app.models.member import MemberStatus
from app.models.user import User
from app.repositories.institution_repository import InstitutionRepository
from app.repositories.member_repository import MemberRepository
from app.repositories.role_repository import RoleRepository
from app.repositories.user_repository import UserRepository

security_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> User:
    token: Optional[str] = credentials.credentials if (credentials and credentials.credentials) else request.cookies.get("access_token")

    if not token:
        raise UnauthorizedException(
            message="Authorization token missing",
            error_code="MISSING_BEARER_TOKEN",
        )

    payload = decode_token(token)

    if payload.get("type") != "access":
        raise UnauthorizedException(
            message="Invalid token type for authorization",
            error_code="INVALID_TOKEN_TYPE",
        )

    user_id_str = payload.get("sub")
    if not user_id_str:
        raise UnauthorizedException(
            message="Token subject missing",
            error_code="INVALID_TOKEN_PAYLOAD",
        )

    # ── Cache-Aside: check Redis before hitting DB ────────────────────────────
    cache_key = user_key(user_id_str, "profile")
    cached = await cache_get(redis, cache_key)
    if cached:
        # The cache is only a profile optimization; account revocation and
        # privilege changes must always be read from the database.
        user = await UserRepository(db).get_by_id(UUID(user_id_str))
        if not user or not user.is_active:
            await cache_delete(redis, cache_key)
            raise UnauthorizedException(
                message="User account is deactivated" if user else "User account not found",
                error_code="USER_DEACTIVATED" if user else "USER_NOT_FOUND",
            )
        return user

    # ── Cache miss: load from DB and populate cache ───────────────────────────
    user_repo = UserRepository(db)
    user = await user_repo.get_by_id(UUID(user_id_str))

    if not user:
        raise UnauthorizedException(
            message="User account not found",
            error_code="USER_NOT_FOUND",
        )

    if not user.is_active:
        raise UnauthorizedException(
            message="User account is deactivated",
            error_code="USER_DEACTIVATED",
        )

    # Populate cache with safe non-sensitive user fields
    created_at_str = user.created_at.isoformat() if getattr(user, "created_at", None) else None
    await cache_set(redis, cache_key, {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "is_active": user.is_active,
        "is_verified": getattr(user, "is_verified", True),
        "is_superuser": getattr(user, "is_superuser", False),
        "picture": getattr(user, "picture", None),
        "avatar_url": getattr(user, "avatar_url", None) or getattr(user, "picture", None),
        "avatar_file_id": str(user.avatar_file_id) if getattr(user, "avatar_file_id", None) else None,
        "provider": getattr(user, "provider", "email") or "email",
        "signup_method": getattr(user, "signup_method", "email_password") or "email_password",
        "last_login_method": getattr(user, "last_login_method", None),
        "language": getattr(user, "language", "en") or "en",
        "theme": getattr(user, "theme", "light") or "light",
        "created_at": created_at_str,
    }, ttl=settings.CACHE_TTL_USER_PROFILE)

    return user


async def get_current_active_user(
    current_user: User = Depends(get_current_user),
) -> User:
    if not current_user.is_active:
        raise UnauthorizedException(
            message="Inactive user account",
            error_code="USER_INACTIVE",
        )
    return current_user


async def get_optional_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> Optional[User]:
    """Extracts authenticated user if token present and valid, otherwise returns None gracefully."""
    token: Optional[str] = credentials.credentials if (credentials and credentials.credentials) else request.cookies.get("access_token")
    if not token:
        return None
    try:
        return await get_current_user(request, credentials, db, redis)
    except Exception:
        return None


async def require_platform_admin(
    current_user: User = Depends(get_current_active_user),
) -> User:
    """Only platform superusers (LearnioX staff) can manage global categories and tags."""
    if not current_user.is_superuser:
        raise ForbiddenException(
            message="Platform admin access required",
            error_code="PLATFORM_ADMIN_REQUIRED",
        )
    return current_user




def require_permission(permission_code: str) -> Callable:
    async def permission_checker(
        institution_id: UUID,
        current_user: User = Depends(get_current_active_user),
        db: AsyncSession = Depends(get_db),
        redis=Depends(get_redis),
    ) -> bool:
        # ── Short-circuit for institution owner (no DB needed) ────────────────
        # We still need institution for owner check — but use cache first
        inst_cache_key = tenant_key(institution_id, "profile")
        inst_cached = await cache_get(redis, inst_cache_key)
        if inst_cached:
            owner_id = inst_cached.get("owner_id")
            if owner_id and str(current_user.id) == owner_id:
                return True
        else:
            inst_repo = InstitutionRepository(db)
            inst = await inst_repo.get_by_id(institution_id)
            if not inst:
                raise NotFoundException(message="Institution not found", error_code="INSTITUTION_NOT_FOUND")
            # Cache the institution profile
            await cache_set(redis, inst_cache_key, {
                "id": str(inst.id),
                "owner_id": str(inst.owner_id),
                "name": inst.name,
                "slug": inst.slug,
            }, ttl=settings.CACHE_TTL_INSTITUTION)
            if inst.owner_id == current_user.id:
                return True

        # ── Cache-Aside for RBAC permissions ─────────────────────────────────
        perms_cache_key = tenant_key(institution_id, "member", str(current_user.id), "perms")
        cached_perms = await cache_get(redis, perms_cache_key)
        if cached_perms is not None:
            if permission_code not in cached_perms:
                raise ForbiddenException(
                    message=f"Missing required permission: {permission_code}",
                    error_code="PERMISSION_DENIED",
                )
            return True

        # ── Cache miss: full DB RBAC resolution ───────────────────────────────
        member_repo = MemberRepository(db)
        member = await member_repo.get_member_by_user_and_inst(current_user.id, institution_id)
        if not member or member.status != MemberStatus.ACTIVE:
            raise ForbiddenException(message="Active membership required", error_code="FORBIDDEN")

        role_repo = RoleRepository(db)
        effective = await role_repo.get_member_effective_permissions(member.id, current_user.id, institution_id)

        # Cache the resolved permissions set
        await cache_set(redis, perms_cache_key, list(effective), ttl=settings.CACHE_TTL_RBAC_PERMS)

        if permission_code not in effective:
            raise ForbiddenException(
                message=f"Missing required permission: {permission_code}",
                error_code="PERMISSION_DENIED",
            )
        return True

    return permission_checker


def require_module_enabled(module_id: str) -> Callable:
    """Gate a tenant feature using the tenant that owns the requested resource."""
    async def module_checker(
        request: Request,
        db: AsyncSession = Depends(get_db),
    ) -> bool:
        institution_id = await _resolve_request_institution_id(request, db)
        if institution_id is not None:
            from app.services.module_installation_service import ensure_module_enabled

            await ensure_module_enabled(db, institution_id, module_id)
        return True

    return module_checker


async def _resolve_request_institution_id(request: Request, db: AsyncSession) -> Optional[UUID]:
    """Resolve tenant context from route resources before considering client context headers."""
    from app.models.assessment import (
        Assignment,
        AssignmentSubmission,
        Quiz,
        QuizAttempt,
        QuizOption,
        QuizQuestion,
    )
    from app.models.certificate import Certificate
    from app.models.community import CommunityChannel, CommunityMessage
    from app.models.course import Course
    from app.models.curriculum import CourseModule, Lesson, LessonContent, LessonResource
    from app.models.discussion import Discussion
    from app.models.enrollment import Enrollment, LessonBookmark
    from app.models.payment import Coupon, CoursePurchase, MembershipPlan, Payment, Subscription

    body: dict = {}
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        try:
            parsed_body = await request.json()
            if isinstance(parsed_body, dict):
                body = parsed_body
        except Exception:
            body = {}

    # These lookups deliberately follow the stored foreign-key path back to the
    # owning institution before considering caller-provided tenant context, so a
    # caller cannot select a different enabled tenant to bypass a module gate.
    resource_values = {
        **body,
        **request.query_params,
        **request.path_params,
    }
    for key in (
        "course_id", "course", "module_id", "lesson_id", "enrollment_id",
        "quiz_id", "question_id", "option_id", "attempt_id", "assignment_id",
        "submission_id", "bookmark_id", "certificate_id", "certificate_number",
        "channel_id", "message_id", "discussion_id", "purchase_id", "payment_id",
        "plan_id", "subscription_id", "coupon_id", "resource_id", "content_id",
    ):
        value = resource_values.get(key)
        try:
            resource_id = UUID(str(value)) if value else None
        except (TypeError, ValueError):
            resource_id = None
        if resource_id is None:
            if key == "certificate_number" and value:
                resolved = await db.scalar(
                    select(Certificate.institution_id).where(
                        Certificate.certificate_number == str(value)
                    )
                )
                if resolved is not None:
                    return resolved
            continue

        if key in {"course_id", "course"}:
            statement = select(Course.institution_id).where(Course.id == resource_id)
        elif key == "module_id":
            statement = select(Course.institution_id).join(
                CourseModule, CourseModule.course_id == Course.id
            ).where(CourseModule.id == resource_id)
        elif key in {"lesson_id", "resource_id", "content_id"}:
            lesson_filter = (
                Lesson.id == resource_id if key == "lesson_id"
                else LessonResource.id == resource_id if key == "resource_id"
                else LessonContent.id == resource_id
            )
            statement = (
                select(Course.institution_id)
                .join(CourseModule, CourseModule.course_id == Course.id)
                .join(Lesson, Lesson.module_id == CourseModule.id)
            )
            if key == "resource_id":
                statement = statement.join(LessonResource, LessonResource.lesson_id == Lesson.id)
            elif key == "content_id":
                statement = statement.join(LessonContent, LessonContent.lesson_id == Lesson.id)
            statement = statement.where(lesson_filter)
        elif key == "enrollment_id":
            statement = select(Enrollment.institution_id).where(Enrollment.id == resource_id)
        elif key in {"quiz_id", "question_id", "option_id", "attempt_id"}:
            statement = (
                select(Course.institution_id)
                .join(CourseModule, CourseModule.course_id == Course.id)
                .join(Lesson, Lesson.module_id == CourseModule.id)
                .join(Quiz, Quiz.lesson_id == Lesson.id)
            )
            if key == "question_id":
                statement = statement.join(QuizQuestion, QuizQuestion.quiz_id == Quiz.id)
                statement = statement.where(QuizQuestion.id == resource_id)
            elif key == "option_id":
                statement = statement.join(QuizQuestion, QuizQuestion.quiz_id == Quiz.id)
                statement = statement.join(QuizOption, QuizOption.question_id == QuizQuestion.id)
                statement = statement.where(QuizOption.id == resource_id)
            elif key == "attempt_id":
                statement = statement.join(QuizAttempt, QuizAttempt.quiz_id == Quiz.id)
                statement = statement.where(QuizAttempt.id == resource_id)
            else:
                statement = statement.where(Quiz.id == resource_id)
        elif key in {"assignment_id", "submission_id"}:
            statement = (
                select(Course.institution_id)
                .join(CourseModule, CourseModule.course_id == Course.id)
                .join(Lesson, Lesson.module_id == CourseModule.id)
                .join(Assignment, Assignment.lesson_id == Lesson.id)
            )
            if key == "submission_id":
                statement = statement.join(
                    AssignmentSubmission,
                    AssignmentSubmission.assignment_id == Assignment.id,
                ).where(AssignmentSubmission.id == resource_id)
            else:
                statement = statement.where(Assignment.id == resource_id)
        elif key == "bookmark_id":
            statement = (
                select(Course.institution_id)
                .join(CourseModule, CourseModule.course_id == Course.id)
                .join(Lesson, Lesson.module_id == CourseModule.id)
                .join(LessonBookmark, LessonBookmark.lesson_id == Lesson.id)
                .where(LessonBookmark.id == resource_id)
            )
        elif key == "certificate_id":
            statement = select(Certificate.institution_id).where(Certificate.id == resource_id)
        elif key == "channel_id":
            from sqlalchemy import func

            statement = (
                select(func.coalesce(CommunityChannel.institution_id, Course.institution_id))
                .select_from(CommunityChannel)
                .outerjoin(Course, Course.id == CommunityChannel.course_id)
                .where(CommunityChannel.id == resource_id)
            )
        elif key == "message_id":
            from sqlalchemy import func

            statement = (
                select(func.coalesce(CommunityChannel.institution_id, Course.institution_id))
                .select_from(CommunityMessage)
                .join(CommunityChannel, CommunityChannel.id == CommunityMessage.channel_id)
                .outerjoin(Course, Course.id == CommunityChannel.course_id)
                .where(CommunityMessage.id == resource_id)
            )
        elif key == "discussion_id":
            statement = (
                select(Course.institution_id)
                .join(Discussion, Discussion.course_id == Course.id)
                .where(Discussion.id == resource_id)
            )
        elif key == "purchase_id":
            statement = (
                select(Course.institution_id)
                .join(CoursePurchase, CoursePurchase.course_id == Course.id)
                .where(CoursePurchase.id == resource_id)
            )
        elif key == "payment_id":
            metadata = await db.scalar(
                select(Payment.metadata_json).where(Payment.id == resource_id)
            )
            try:
                import json

                tenant_id = (json.loads(metadata or "{}") or {}).get("institution_id")
                if tenant_id:
                    return UUID(str(tenant_id))
            except (TypeError, ValueError, json.JSONDecodeError):
                continue
            continue
        elif key in {"plan_id", "subscription_id"}:
            statement = select(MembershipPlan.institution_id)
            if key == "subscription_id":
                statement = statement.join(Subscription, Subscription.plan_id == MembershipPlan.id)
                statement = statement.where(Subscription.id == resource_id)
            else:
                statement = statement.where(MembershipPlan.id == resource_id)
        elif key == "coupon_id":
            statement = select(Coupon.institution_id).where(Coupon.id == resource_id)
        else:
            continue

        resolved = await db.scalar(statement)
        if resolved is not None:
            return resolved

    # Resource ownership wins over caller-supplied tenant context. For create
    # operations there may be no resource yet, so use explicit request context.
    direct_values = [
        request.path_params.get("institution_id"),
        request.query_params.get("institution_id"),
        request.query_params.get("institution"),
        body.get("institution_id"),
    ]
    for value in direct_values:
        try:
            if value:
                return UUID(str(value))
        except (TypeError, ValueError):
            continue

    try:
        return UUID(request.headers.get("x-institution-id", ""))
    except (TypeError, ValueError):
        return None


def require_course_admin(permission_code: str) -> Callable:
    """
    CRIT-04: Dependency factory that checks whether the current user has admin
    rights over the institution that owns a given course.

    Usage in router:
        @router.get("/courses/{course_id}/students")
        async def list_students(
            course_id: UUID,
            _: bool = Depends(require_course_admin("student.view")),
            ...
        ):
    """
    async def course_admin_checker(
        course_id: UUID,
        current_user: User = Depends(get_current_active_user),
        db: AsyncSession = Depends(get_db),
    ) -> bool:
        from app.repositories.course_repository import CourseRepository
        course_repo = CourseRepository(db)
        course = await course_repo.get_course_by_id(course_id)
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

        institution_id = course.institution_id
        inst_repo = InstitutionRepository(db)
        inst = await inst_repo.get_by_id(institution_id)
        if inst and inst.owner_id == current_user.id:
            return True

        member_repo = MemberRepository(db)
        member = await member_repo.get_member_by_user_and_inst(current_user.id, institution_id)
        if not member or member.status != MemberStatus.ACTIVE:
            raise ForbiddenException(
                message="You must be an institution admin or owner to access this resource.",
                error_code="FORBIDDEN",
            )

        role_repo = RoleRepository(db)
        effective = await role_repo.get_member_effective_permissions(
            member.id, current_user.id, institution_id
        )
        if permission_code not in effective:
            raise ForbiddenException(
                message=f"Missing required permission: {permission_code}",
                error_code="PERMISSION_DENIED",
            )
        return True

    return course_admin_checker


def require_institution_owner() -> Callable:
    """
    CRIT-04: Ensures the current user is the owner of at least one institution
    (used for global-scope admin endpoints like payment history).
    """
    async def owner_checker(
        current_user: User = Depends(get_current_active_user),
        db: AsyncSession = Depends(get_db),
    ) -> bool:
        inst_repo = InstitutionRepository(db)
        owned = await inst_repo.list_by_owner(current_user.id)
        if not owned:
            raise ForbiddenException(
                message="Only institution owners can access this resource.",
                error_code="FORBIDDEN_OWNER_ONLY",
            )
        return True

    return owner_checker




# ─── Service DI Factories ─────────────────────────────────────────────────────
# Use these as FastAPI Depends() instead of instantiating services inline.
# Benefit: in tests, override with app.dependency_overrides[get_xxx_service].

def get_auth_service(db: AsyncSession = Depends(get_db)):
    from app.services.auth_service import AuthService
    return AuthService(db)


def get_user_service(
    db: AsyncSession = Depends(get_db),
    redis: Optional[Redis] = Depends(get_redis),
):
    from app.services.user_service import UserService
    return UserService(db, redis=redis)


def get_course_service(
    db: AsyncSession = Depends(get_db),
    redis: Optional[Redis] = Depends(get_redis),
):
    from app.services.course_service import CourseService
    from app.services.subscription_service import SubscriptionService
    return CourseService(db, redis=redis, subscription_service=SubscriptionService(db))


def get_curriculum_service(db: AsyncSession = Depends(get_db)):
    from app.services.curriculum_service import CurriculumService
    return CurriculumService(db)


def get_enrollment_service(db: AsyncSession = Depends(get_db)):
    from app.services.enrollment_service import EnrollmentService
    return EnrollmentService(db)


def get_institution_service(db: AsyncSession = Depends(get_db), redis=Depends(get_redis)):
    from app.services.institution_service import InstitutionService
    return InstitutionService(db, redis=redis)


def get_member_service(db: AsyncSession = Depends(get_db)):
    from app.services.member_service import MemberService
    return MemberService(db)


def get_role_service(db: AsyncSession = Depends(get_db)):
    from app.services.role_service import RoleService
    return RoleService(db)


def get_storage_service(db: AsyncSession = Depends(get_db)):
    from app.services.storage_service import StorageService
    return StorageService(db)


def get_assessment_service(db: AsyncSession = Depends(get_db)):
    from app.services.assessment_service import AssessmentService
    return AssessmentService(db)


def get_payment_service(db: AsyncSession = Depends(get_db), redis=Depends(get_redis)):
    from app.services.payment_service import PaymentService
    return PaymentService(db, redis=redis)


def get_search_service(db: AsyncSession = Depends(get_db), redis=Depends(get_redis)):
    from app.services.search_service import SearchService
    return SearchService(db, redis=redis)


def get_access_service(db: AsyncSession = Depends(get_db)):
    from app.services.access_service import AccessService
    return AccessService(db)


def get_notification_service(db: AsyncSession = Depends(get_db)):
    from app.services.notification_service import NotificationService
    return NotificationService(db)


def get_review_service(db: AsyncSession = Depends(get_db), redis=Depends(get_redis)):
    from app.services.review_service import ReviewService
    return ReviewService(db, redis=redis)


def get_certificate_service(db: AsyncSession = Depends(get_db)):
    from app.services.certificate_service import CertificateService
    return CertificateService(db)


def get_discussion_service(db: AsyncSession = Depends(get_db)):
    from app.services.discussion_service import DiscussionService
    return DiscussionService(db)


def get_analytics_service(db: AsyncSession = Depends(get_db), redis=Depends(get_redis)):
    from app.services.analytics_service import AnalyticsService
    return AnalyticsService(db, redis=redis)


def get_automation_service(db: AsyncSession = Depends(get_db)):
    from app.services.automation_service import AutomationService
    from app.services.subscription_service import SubscriptionService
    return AutomationService(db, subscription_service=SubscriptionService(db))


def get_subscription_service(db: AsyncSession = Depends(get_db)):
    from app.services.subscription_service import SubscriptionService
    return SubscriptionService(db)

