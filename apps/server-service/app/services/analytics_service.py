import logging
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache.redis_client import cache_get, cache_set, tenant_key
from app.core.config import settings
from app.core.exceptions import NotFoundException
from app.models.course import Course, CourseStatus
from app.models.enrollment import Enrollment, EnrollmentStatus
from app.models.institution import Institution
from app.models.payment import CoursePurchase, PaymentStatus
from app.repositories.analytics_repository import AnalyticsRepository
from app.schemas.analytics import (
    AnalyticsBatchEventsResponse,
    CohortRetentionResponse,
    CourseAnalyticsResponse,
    FunnelAnalysisResponse,
    InstitutionAnalyticsResponse,
    LearningOutcomesScorecardResponse,
)

logger = logging.getLogger("learniox.server-service.analytics_service")

# Master Standard Funnel Configurations
STANDARD_FUNNELS = {
    "learner_acquisition": {
        "name": "Learner Acquisition & First Purchase",
        "steps": [
            {"event_name": "course_viewed", "display_name": "1. Course Viewed"},
            {"event_name": "checkout_started", "display_name": "2. Checkout Started"},
            {"event_name": "payment_succeeded", "display_name": "3. Payment Succeeded"},
            {"event_name": "lesson_started", "display_name": "4. Lesson 1 Started"},
        ],
    },
    "learning_activation": {
        "name": "Learning Activation & First Lesson Completion",
        "steps": [
            {"event_name": "enrollment_completed", "display_name": "1. Enrolled"},
            {"event_name": "lesson_started", "display_name": "2. Lesson Started"},
            {"event_name": "lesson_completed", "display_name": "3. Lesson Completed"},
            {"event_name": "assessment_submitted", "display_name": "4. Assessment Submitted"},
        ],
    },
    "creator_activation": {
        "name": "Creator Academy Activation",
        "steps": [
            {"event_name": "academy_created", "display_name": "1. Academy Created"},
            {"event_name": "course_created", "display_name": "2. Course Created"},
            {"event_name": "content_upload_completed", "display_name": "3. Content Uploaded"},
            {"event_name": "course_published", "display_name": "4. Course Published"},
        ],
    },
}


class AnalyticsService:
    def __init__(self, db: AsyncSession, redis=None):
        self.db = db
        self.redis = redis
        self.repo = AnalyticsRepository(db)

    # ─── Event Ingestion ────────────────────────────────────────────────────
    async def ingest_batch_events(
        self,
        events: List[Dict[str, Any]],
        authenticated_user_id: Optional[UUID] = None,
    ) -> AnalyticsBatchEventsResponse:
        accepted, deduplicated, errors = await self.repo.record_events_batch(
            events_data=events,
            authenticated_user_id=authenticated_user_id,
        )
        return AnalyticsBatchEventsResponse(
            accepted=accepted,
            deduplicated=deduplicated,
            errors=errors,
        )

    # ─── High-Level Summary Analytics ───────────────────────────────────────
    async def get_institution_analytics(
        self,
        institution_id: UUID,
    ) -> InstitutionAnalyticsResponse:
        # Check cache
        cache_key = tenant_key(institution_id, "analytics", "summary")
        cached = await cache_get(self.redis, cache_key)
        if cached:
            return InstitutionAnalyticsResponse(**cached)

        inst_res = await self.db.execute(select(Institution).where(Institution.id == institution_id))
        inst = inst_res.scalars().first()
        if not inst:
            raise NotFoundException(message="Institution not found", error_code="INSTITUTION_NOT_FOUND")

        # Courses count
        courses_res = await self.db.execute(
            select(
                func.count(Course.id),
                func.count(Course.id).filter(Course.status == CourseStatus.PUBLISHED),
            ).where(Course.institution_id == institution_id)
        )
        total_courses, total_published = courses_res.first() or (0, 0)

        # Enrollments stats
        enr_res = await self.db.execute(
            select(
                func.count(func.distinct(Enrollment.user_id)),
                func.count(Enrollment.id),
                func.count(Enrollment.id).filter(Enrollment.status == EnrollmentStatus.ACTIVE),
                func.count(Enrollment.id).filter(Enrollment.status == EnrollmentStatus.COMPLETED),
            ).where(Enrollment.institution_id == institution_id)
        )
        total_students, total_enrollments, active_enr, completed_enr = enr_res.first() or (0, 0, 0, 0)

        # 7-day window
        seven_days_ago = datetime.now(timezone.utc) - timedelta(days=7)
        recent_enr_res = await self.db.execute(
            select(func.count(Enrollment.id)).where(
                Enrollment.institution_id == institution_id,
                Enrollment.enrolled_at >= seven_days_ago,
            )
        )
        recent_enr_7d = recent_enr_res.scalar_one() or 0

        # Revenue
        rev_res = await self.db.execute(
            select(func.coalesce(func.sum(CoursePurchase.amount), Decimal("0.00")))
            .join(Course, CoursePurchase.course_id == Course.id)
            .where(
                Course.institution_id == institution_id,
                CoursePurchase.status == PaymentStatus.SUCCESS,
            )
        )
        total_revenue = rev_res.scalar_one() or Decimal("0.00")

        recent_rev_res = await self.db.execute(
            select(func.coalesce(func.sum(CoursePurchase.amount), Decimal("0.00")))
            .join(Course, CoursePurchase.course_id == Course.id)
            .where(
                Course.institution_id == institution_id,
                CoursePurchase.status == PaymentStatus.SUCCESS,
                CoursePurchase.created_at >= seven_days_ago,
            )
        )
        recent_revenue_7d = recent_rev_res.scalar_one() or Decimal("0.00")

        data = InstitutionAnalyticsResponse(
            institution_id=institution_id,
            total_courses=total_courses,
            total_published_courses=total_published,
            total_students=total_students,
            total_enrollments=total_enrollments,
            active_enrollments=active_enr,
            completed_enrollments=completed_enr,
            total_revenue=round(total_revenue, 2),
            currency=inst.currency or "INR",
            recent_enrollments_count_7d=recent_enr_7d,
            recent_revenue_7d=round(recent_revenue_7d, 2),
        )

        await cache_set(self.redis, cache_key, data.model_dump(), ttl=settings.CACHE_TTL_ANALYTICS)
        return data

    async def get_course_analytics(self, course_id: UUID) -> CourseAnalyticsResponse:
        course_res = await self.db.execute(select(Course).where(Course.id == course_id))
        course = course_res.scalars().first()
        if not course:
            raise NotFoundException(message="Course not found", error_code="COURSE_NOT_FOUND")

        enr_res = await self.db.execute(
            select(
                func.count(Enrollment.id),
                func.count(Enrollment.id).filter(Enrollment.status == EnrollmentStatus.ACTIVE),
                func.count(Enrollment.id).filter(Enrollment.status == EnrollmentStatus.COMPLETED),
            ).where(Enrollment.course_id == course_id)
        )
        total_enr, active_students, completed = enr_res.first() or (0, 0, 0)
        completion_rate = (completed / total_enr * 100.0) if total_enr > 0 else 0.0

        rev_res = await self.db.execute(
            select(func.coalesce(func.sum(CoursePurchase.amount), Decimal("0.00"))).where(
                CoursePurchase.course_id == course_id,
                CoursePurchase.status == PaymentStatus.SUCCESS,
            )
        )
        total_rev = rev_res.scalar_one() or Decimal("0.00")

        return CourseAnalyticsResponse(
            course_id=course_id,
            course_title=course.title,
            total_enrollments=total_enr,
            active_students=active_students,
            completion_rate_percent=round(completion_rate, 1),
            avg_rating=course.avg_rating or Decimal("0.00"),
            review_count=course.review_count or 0,
            total_revenue=round(total_rev, 2),
        )

    # ─── Funnel Progression ─────────────────────────────────────────────────
    async def get_institution_funnel(
        self,
        institution_id: UUID,
        funnel_key: str = "learner_acquisition",
        timeframe_days: int = 30,
    ) -> FunnelAnalysisResponse:
        funnel_def = STANDARD_FUNNELS.get(funnel_key, STANDARD_FUNNELS["learner_acquisition"])
        return await self.repo.get_funnel_progression(
            funnel_name=funnel_def["name"],
            step_definitions=funnel_def["steps"],
            tenant_id=institution_id,
            timeframe_days=timeframe_days,
        )

    # ─── Cohort Retention ───────────────────────────────────────────────────
    async def get_institution_retention(
        self,
        institution_id: UUID,
        period_unit: str = "week",
        lookback_periods: int = 6,
    ) -> CohortRetentionResponse:
        return await self.repo.get_cohort_retention(
            tenant_id=institution_id,
            period_unit=period_unit,
            lookback_periods=lookback_periods,
        )

    # ─── Learning Outcomes Scorecard ────────────────────────────────────────
    async def get_learning_outcomes_scorecard(
        self,
        institution_id: UUID,
    ) -> LearningOutcomesScorecardResponse:
        return await self.repo.get_learning_outcomes_scorecard(
            institution_id=institution_id,
        )
