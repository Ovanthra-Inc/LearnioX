from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


# ─── Existing Responses (Preserved for backwards compatibility) ─────────────
class InstitutionAnalyticsResponse(BaseModel):
    institution_id: UUID
    total_courses: int
    total_published_courses: int
    total_students: int
    total_enrollments: int
    active_enrollments: int
    completed_enrollments: int
    total_revenue: Decimal
    currency: str
    recent_enrollments_count_7d: int
    recent_revenue_7d: Decimal


class CourseAnalyticsResponse(BaseModel):
    course_id: UUID
    course_title: str
    total_enrollments: int
    active_students: int
    completion_rate_percent: float
    avg_rating: Decimal
    review_count: int
    total_revenue: Decimal


# ─── Event Ingestion Schemas ────────────────────────────────────────────────
class AnalyticsEventCreate(BaseModel):
    event_name: str = Field(..., max_length=100, description="Master taxonomy event name")
    event_type: str = Field(default="TRACK", max_length=50, description="TRACK, PAGE, SCREEN, IDENTIFY")
    properties: Dict[str, Any] = Field(default_factory=dict, description="Custom event attributes")
    context: Dict[str, Any] = Field(default_factory=dict, description="Client platform, browser, session context")
    anonymous_id: Optional[str] = Field(default=None, max_length=100)
    session_id: Optional[str] = Field(default=None, max_length=100)
    tenant_id: Optional[UUID] = Field(default=None, description="Academy / Institution UUID")
    idempotency_key: Optional[str] = Field(default=None, max_length=128)
    timestamp: Optional[datetime] = Field(default=None, description="Client creation timestamp")


class AnalyticsBatchEventsRequest(BaseModel):
    events: List[AnalyticsEventCreate] = Field(..., min_length=1, max_length=100)


class AnalyticsBatchEventsResponse(BaseModel):
    accepted: int
    deduplicated: int
    errors: int


# ─── Conversion Funnel Schemas ──────────────────────────────────────────────
class FunnelStepMetric(BaseModel):
    step_number: int
    event_name: str
    display_name: str
    unique_users: int
    conversion_from_previous_pct: float
    conversion_from_first_pct: float
    drop_off_count: int
    drop_off_pct: float


class FunnelAnalysisResponse(BaseModel):
    funnel_name: str
    tenant_id: Optional[UUID] = None
    timeframe_days: int
    steps: List[FunnelStepMetric]
    overall_conversion_pct: float


# ─── Cohort Retention Schemas ───────────────────────────────────────────────
class CohortBucket(BaseModel):
    cohort_date: str
    cohort_size: int
    retention_by_period: Dict[str, float]  # e.g. {"0": 100.0, "1": 45.2, "7": 28.4, "14": 18.0, "30": 12.5}


class CohortRetentionResponse(BaseModel):
    tenant_id: Optional[UUID] = None
    period_unit: str  # "day" or "week"
    cohorts: List[CohortBucket]
    benchmark_d30_retention_pct: float


# ─── Learning Outcomes Scorecard Schemas ────────────────────────────────────
class ObjectiveMasteryMetric(BaseModel):
    quiz_id: UUID
    quiz_title: str
    course_id: Optional[UUID] = None
    course_title: Optional[str] = None
    total_attempts: int
    mastery_rate_pct: float  # >= 80% passing
    average_score_pct: float
    formative_gain_pct: float  # delta between 1st attempt and best attempt


class LearningOutcomesScorecardResponse(BaseModel):
    institution_id: UUID
    total_learners_evaluated: int
    overall_objective_mastery_pct: float
    average_formative_gain_pct: float
    median_course_completion_velocity_days: float
    doubt_resolution_efficiency_pct: float
    mastery_by_assessment: List[ObjectiveMasteryMetric]


# ─── Experimentation Schemas ────────────────────────────────────────────────
class ExperimentVariant(BaseModel):
    id: str
    name: str
    weight: int = 50
    payload: Dict[str, Any] = Field(default_factory=dict)


class ExperimentResponse(BaseModel):
    id: UUID
    key: str
    name: str
    description: Optional[str] = None
    status: str
    traffic_percentage: int
    target_metric: str
    variants: List[Dict[str, Any]]
    created_at: datetime


class ExperimentAssignmentResponse(BaseModel):
    experiment_key: str
    variant_id: str
    payload: Dict[str, Any]
    in_experiment: bool


class RecordExposureRequest(BaseModel):
    variant_id: str
    anonymous_id: Optional[str] = None
    tenant_id: Optional[UUID] = None
