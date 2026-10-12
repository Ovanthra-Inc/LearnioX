from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, get_optional_user, require_course_admin, require_permission
from app.cache.redis_client import get_redis
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.analytics import (
    AnalyticsBatchEventsRequest,
    AnalyticsBatchEventsResponse,
    CohortRetentionResponse,
    CourseAnalyticsResponse,
    FunnelAnalysisResponse,
    InstitutionAnalyticsResponse,
    LearningOutcomesScorecardResponse,
)
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["Analytics & Reporting"])


def get_analytics_service(
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> AnalyticsService:
    return AnalyticsService(db, redis=redis)


# ─── Event Ingestion Endpoint ───────────────────────────────────────────────
@router.post(
    "/events",
    response_model=APIResponse[AnalyticsBatchEventsResponse],
    summary="Batch Ingest Product Analytics Events",
)
async def ingest_analytics_events(
    payload: AnalyticsBatchEventsRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Ingests a batch of client or server telemetry events with idempotency deduplication.
    Links authenticated actor if JWT bearer token is present.
    """
    events_data = [evt.model_dump() for evt in payload.events]
    result = await service.ingest_batch_events(
        events=events_data,
        authenticated_user_id=current_user.id if current_user else None,
    )
    return APIResponse.ok(data=result, message="Batch events processed successfully")


# ─── High-Level Summary Analytics ───────────────────────────────────────────
@router.get(
    "/institutions/{institution_id}",
    response_model=APIResponse[InstitutionAnalyticsResponse],
    summary="Get Institution High-Level Analytics (RBAC Protected)",
)
async def get_institution_analytics(
    institution_id: UUID,
    _: bool = Depends(require_permission("analytics.view")),
    service: AnalyticsService = Depends(get_analytics_service),
):
    result = await service.get_institution_analytics(institution_id=institution_id)
    return APIResponse.ok(data=result, message="Institution analytics retrieved")


@router.get(
    "/courses/{course_id}",
    response_model=APIResponse[CourseAnalyticsResponse],
    summary="Get Deep Course Analytics (Admin)",
)
async def get_course_analytics(
    course_id: UUID,
    _: bool = Depends(require_course_admin("course.analytics")),
    service: AnalyticsService = Depends(get_analytics_service),
):
    result = await service.get_course_analytics(course_id=course_id)
    return APIResponse.ok(data=result, message="Course analytics retrieved")


# ─── Conversion Funnel Analysis ─────────────────────────────────────────────
@router.get(
    "/institutions/{institution_id}/funnels",
    response_model=APIResponse[FunnelAnalysisResponse],
    summary="Get Conversion Funnel Metrics (RBAC Protected)",
)
async def get_institution_funnel(
    institution_id: UUID,
    funnel: str = Query("learner_acquisition", description="learner_acquisition, learning_activation, creator_activation"),
    timeframe_days: int = Query(30, ge=1, le=365),
    _: bool = Depends(require_permission("analytics.view")),
    service: AnalyticsService = Depends(get_analytics_service),
):
    result = await service.get_institution_funnel(
        institution_id=institution_id,
        funnel_key=funnel,
        timeframe_days=timeframe_days,
    )
    return APIResponse.ok(data=result, message="Funnel metrics computed successfully")


# ─── Cohort Retention Analysis ──────────────────────────────────────────────
@router.get(
    "/institutions/{institution_id}/retention",
    response_model=APIResponse[CohortRetentionResponse],
    summary="Get Cohort Retention Analysis (RBAC Protected)",
)
async def get_institution_retention(
    institution_id: UUID,
    period_unit: str = Query("week", description="week or day"),
    lookback_periods: int = Query(6, ge=1, le=12),
    _: bool = Depends(require_permission("analytics.view")),
    service: AnalyticsService = Depends(get_analytics_service),
):
    result = await service.get_institution_retention(
        institution_id=institution_id,
        period_unit=period_unit,
        lookback_periods=lookback_periods,
    )
    return APIResponse.ok(data=result, message="Cohort retention computed successfully")


# ─── Educational Learning Outcomes Scorecard ────────────────────────────────
@router.get(
    "/institutions/{institution_id}/learning-outcomes",
    response_model=APIResponse[LearningOutcomesScorecardResponse],
    summary="Get Learning Outcomes Scorecard (RBAC Protected)",
)
async def get_institution_learning_outcomes(
    institution_id: UUID,
    _: bool = Depends(require_permission("analytics.view")),
    service: AnalyticsService = Depends(get_analytics_service),
):
    result = await service.get_learning_outcomes_scorecard(
        institution_id=institution_id,
    )
    return APIResponse.ok(data=result, message="Educational scorecard computed successfully")
