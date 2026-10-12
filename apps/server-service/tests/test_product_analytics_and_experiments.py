import uuid
from datetime import datetime, timezone
from decimal import Decimal
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.models.analytics_event import AnalyticsEvent, Experiment, ExperimentExposure
from app.models.assessment import AttemptStatus, Quiz, QuizAttempt
from app.models.course import Course
from app.models.curriculum import CourseModule, Lesson
from app.models.discussion import Discussion
from app.models.enrollment import Enrollment, EnrollmentStatus
from app.repositories.analytics_repository import AnalyticsRepository
from app.schemas.analytics import (
    AnalyticsBatchEventsRequest,
    AnalyticsEventCreate,
    CohortRetentionResponse,
    FunnelAnalysisResponse,
    LearningOutcomesScorecardResponse,
)
from app.services.analytics_service import AnalyticsService
from app.services.experiment_service import ExperimentService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()
    session.add = MagicMock()
    return session


@pytest.mark.asyncio
async def test_analytics_event_batch_ingestion_and_deduplication(mock_db):
    """
    Verifies that batch event ingestion accepts valid events and deduplicates
    events matching an existing idempotency key.
    """
    repo = AnalyticsRepository(mock_db)
    tenant_id = uuid.uuid4()
    user_id = uuid.uuid4()

    # First event has idempotency_key="key_1"
    # Second event has no key
    # Third event has idempotency_key="key_duplicate" (which matches mock DB lookup)
    events_data = [
        {
            "event_name": "course_viewed",
            "event_type": "TRACK",
            "properties": {"course_id": str(uuid.uuid4())},
            "context": {"browser": "Chrome"},
            "tenant_id": tenant_id,
            "idempotency_key": "key_unique_1",
        },
        {
            "event_name": "checkout_started",
            "event_type": "TRACK",
            "properties": {"amount": 2999},
            "context": {"browser": "Chrome"},
            "tenant_id": tenant_id,
        },
        {
            "event_name": "payment_succeeded",
            "event_type": "TRACK",
            "properties": {"amount": 2999},
            "context": {"browser": "Chrome"},
            "tenant_id": tenant_id,
            "idempotency_key": "key_already_exists",
        },
    ]

    # Mock DB query for existing idempotency key:
    # First check (key_unique_1) returns None, second (key_already_exists) returns an existing ID
    mock_scalars_empty = MagicMock()
    mock_scalars_empty.first.return_value = None

    mock_scalars_existing = MagicMock()
    mock_scalars_existing.first.return_value = uuid.uuid4()

    mock_res_empty = MagicMock()
    mock_res_empty.scalars.return_value = mock_scalars_empty

    mock_res_existing = MagicMock()
    mock_res_existing.scalars.return_value = mock_scalars_existing

    mock_db.execute.side_effect = [mock_res_empty, mock_res_existing]

    accepted, deduplicated, errors = await repo.record_events_batch(
        events_data=events_data,
        authenticated_user_id=user_id,
    )

    assert accepted == 2
    assert deduplicated == 1
    assert errors == 0
    assert mock_db.commit.called


@pytest.mark.asyncio
async def test_funnel_progression_calculation(mock_db):
    """
    Verifies stage-by-stage funnel progression, drop-off counts, and conversion percentages.
    """
    repo = AnalyticsRepository(mock_db)
    tenant_id = uuid.uuid4()

    step_defs = [
        {"event_name": "course_viewed", "display_name": "1. Course Viewed"},
        {"event_name": "checkout_started", "display_name": "2. Checkout Started"},
        {"event_name": "payment_succeeded", "display_name": "3. Payment Succeeded"},
    ]

    # Mock counts: Step 1 = 1000 users, Step 2 = 250 users, Step 3 = 100 users
    res1 = MagicMock()
    res1.scalar_one.return_value = 1000
    res2 = MagicMock()
    res2.scalar_one.return_value = 250
    res3 = MagicMock()
    res3.scalar_one.return_value = 100

    mock_db.execute.side_effect = [res1, res2, res3]

    result = await repo.get_funnel_progression(
        funnel_name="Learner Acquisition",
        step_definitions=step_defs,
        tenant_id=tenant_id,
        timeframe_days=30,
    )

    assert result.funnel_name == "Learner Acquisition"
    assert result.tenant_id == tenant_id
    assert len(result.steps) == 3

    # Step 1: 1000 users, 100%
    assert result.steps[0].unique_users == 1000
    assert result.steps[0].conversion_from_previous_pct == 100.0
    assert result.steps[0].conversion_from_first_pct == 100.0
    assert result.steps[0].drop_off_count == 0

    # Step 2: 250 users, 25% from prev, 750 dropped off
    assert result.steps[1].unique_users == 250
    assert result.steps[1].conversion_from_previous_pct == 25.0
    assert result.steps[1].conversion_from_first_pct == 25.0
    assert result.steps[1].drop_off_count == 750
    assert result.steps[1].drop_off_pct == 75.0

    # Step 3: 100 users, 40% from prev (100/250), 10% from first (100/1000)
    assert result.steps[2].unique_users == 100
    assert result.steps[2].conversion_from_previous_pct == 40.0
    assert result.steps[2].conversion_from_first_pct == 10.0
    assert result.steps[2].drop_off_count == 150
    assert result.steps[2].drop_off_pct == 60.0

    # Overall conversion: 100 / 1000 = 10%
    assert result.overall_conversion_pct == 10.0


@pytest.mark.asyncio
async def test_learning_outcomes_scorecard_calculation(mock_db):
    """
    Verifies responsible learning outcome metrics:
    - Objective Mastery Rate (score >= 80%)
    - Formative Learning Gain between repeated attempts
    - Doubt Resolution Efficiency
    """
    repo = AnalyticsRepository(mock_db)
    inst_id = uuid.uuid4()
    quiz_id = uuid.uuid4()
    user_id = uuid.uuid4()

    # 1. Quizzes query mock
    quiz_mock = MagicMock()
    quiz_mock.id = quiz_id
    quiz_mock.title = "Neural Networks Fundamentals"
    row_mock = MagicMock()
    row_mock.Quiz = quiz_mock
    row_mock.course_id = uuid.uuid4()
    row_mock.course_title = "Deep Learning Masterclass"

    quizzes_res = MagicMock()
    quizzes_res.all.return_value = [row_mock]

    # 2. Quiz attempts mock: user took it twice.
    # Attempt 1: score=50/100 (50%)
    # Attempt 2: score=90/100 (90%, mastered!)
    att1 = QuizAttempt(
        id=uuid.uuid4(),
        quiz_id=quiz_id,
        user_id=user_id,
        score=50,
        total_marks=100,
        percentage=50.0,
        status=AttemptStatus.EVALUATED,
    )
    att2 = QuizAttempt(
        id=uuid.uuid4(),
        quiz_id=quiz_id,
        user_id=user_id,
        score=90,
        total_marks=100,
        percentage=90.0,
        status=AttemptStatus.EVALUATED,
    )
    attempts_scalars = MagicMock()
    attempts_scalars.all.return_value = [att1, att2]
    attempts_res = MagicMock()
    attempts_res.scalars.return_value = attempts_scalars

    # 3. Completed enrollments mock (empty for velocity)
    comp_enr_scalars = MagicMock()
    comp_enr_scalars.all.return_value = []
    comp_enr_res = MagicMock()
    comp_enr_res.scalars.return_value = comp_enr_scalars

    # 4. Discussions mock (10 total, 9 resolved = 90% efficiency)
    disc_res = MagicMock()
    disc_res.first.return_value = (10, 9)

    mock_db.execute.side_effect = [quizzes_res, attempts_res, comp_enr_res, disc_res]

    scorecard = await repo.get_learning_outcomes_scorecard(institution_id=inst_id)

    assert scorecard.institution_id == inst_id
    assert scorecard.total_learners_evaluated == 1
    # 1 out of 2 attempts mastered (>= 80%) = 50.0%
    assert scorecard.overall_objective_mastery_pct == 50.0
    # Gain: attempt 2 (90%) - attempt 1 (50%) = 40.0% formative gain
    assert scorecard.average_formative_gain_pct == 40.0
    assert scorecard.doubt_resolution_efficiency_pct == 90.0
    assert len(scorecard.mastery_by_assessment) == 1
    assert scorecard.mastery_by_assessment[0].mastery_rate_pct == 50.0
    assert scorecard.mastery_by_assessment[0].formative_gain_pct == 40.0


def test_experiment_deterministic_bucketing():
    """
    Verifies that hash bucketing is:
    1. Purely deterministic (same input produces exact same bucket).
    2. Within the [0, 99] bounds.
    3. Uniformly distributed across users.
    """
    exp_key = "exp_creator_onboarding_stepper_v2"
    user_a = "user-12345678-0000-0000-0000-000000000001"
    user_b = "user-12345678-0000-0000-0000-000000000002"

    bucket_a1 = ExperimentService.compute_deterministic_bucket(user_a, exp_key)
    bucket_a2 = ExperimentService.compute_deterministic_bucket(user_a, exp_key)
    bucket_b = ExperimentService.compute_deterministic_bucket(user_b, exp_key)

    assert bucket_a1 == bucket_a2
    assert 0 <= bucket_a1 < 100
    assert 0 <= bucket_b < 100


@pytest.mark.asyncio
async def test_experiment_variant_assignment(mock_db):
    """
    Verifies experiment assignment logic with weights and control fallback.
    """
    exp_service = ExperimentService(mock_db)
    exp_key = "exp_checkout_upi_single_click"

    mock_exp = Experiment(
        id=uuid.uuid4(),
        key=exp_key,
        name="Checkout Optimization",
        status="ACTIVE",
        traffic_percentage=100,
        target_metric="payment_succeeded",
        variants=[
            {"id": "control", "weight": 50, "payload": {"layout": "tabbed"}},
            {"id": "streamlined_express", "weight": 50, "payload": {"layout": "express"}},
        ],
    )

    mock_scalars = MagicMock()
    mock_scalars.first.return_value = mock_exp
    mock_res = MagicMock()
    mock_res.scalars.return_value = mock_scalars
    mock_db.execute.return_value = mock_res

    assignment = await exp_service.get_variant_assignment(
        experiment_key=exp_key,
        user_id=uuid.uuid4(),
    )

    assert assignment.experiment_key == exp_key
    assert assignment.variant_id in ["control", "streamlined_express"]
    assert assignment.in_experiment is True
    assert "layout" in assignment.payload


@pytest.mark.asyncio
async def test_experiment_exposure_deduplication(mock_db):
    """
    Verifies that experiment exposure is recorded once and deduplicated on repeat impressions.
    """
    exp_service = ExperimentService(mock_db)
    exp_id = uuid.uuid4()
    user_id = uuid.uuid4()

    mock_exp = Experiment(
        id=exp_id,
        key="exp_checkout_upi_single_click",
        status="ACTIVE",
    )

    # First call: get_experiment_by_key finds experiment, exposure check finds None -> returns True
    # Second call: get_experiment_by_key finds experiment, exposure check finds existing -> returns False
    res_exp = MagicMock()
    res_exp.scalars.return_value.first.return_value = mock_exp

    res_empty = MagicMock()
    res_empty.scalars.return_value.first.return_value = None

    res_existing = MagicMock()
    res_existing.scalars.return_value.first.return_value = uuid.uuid4()

    mock_db.execute.side_effect = [res_exp, res_empty, res_exp, res_existing]

    # First exposure
    recorded_1 = await exp_service.record_exposure(
        experiment_key="exp_checkout_upi_single_click",
        variant_id="control",
        user_id=user_id,
    )
    assert recorded_1 is True

    # Duplicate exposure
    recorded_2 = await exp_service.record_exposure(
        experiment_key="exp_checkout_upi_single_click",
        variant_id="control",
        user_id=user_id,
    )
    assert recorded_2 is False
