import hashlib
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from sqlalchemy import and_, case, cast, distinct, func, or_, select, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.analytics_event import AnalyticsEvent, Experiment, ExperimentExposure
from app.models.assessment import AttemptStatus, Quiz, QuizAttempt
from app.models.course import Course
from app.models.curriculum import CourseModule, Lesson
from app.models.discussion import Discussion
from app.models.enrollment import CourseProgress, Enrollment, EnrollmentStatus
from app.schemas.analytics import (
    CohortBucket,
    CohortRetentionResponse,
    FunnelAnalysisResponse,
    FunnelStepMetric,
    LearningOutcomesScorecardResponse,
    ObjectiveMasteryMetric,
)

logger = logging.getLogger("learniox.server-service.analytics_repo")


class AnalyticsRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def record_events_batch(
        self,
        events_data: List[Dict[str, Any]],
        authenticated_user_id: Optional[UUID] = None,
    ) -> Tuple[int, int, int]:
        """
        Idempotent batch insertion of client or server analytics events.
        Returns: (accepted_count, deduplicated_count, error_count)
        """
        accepted = 0
        deduplicated = 0
        errors = 0

        for item in events_data:
            try:
                idempotency_key = item.get("idempotency_key")
                if idempotency_key:
                    existing = await self.db.execute(
                        select(AnalyticsEvent.id).where(
                            AnalyticsEvent.idempotency_key == idempotency_key
                        )
                    )
                    if existing.scalars().first():
                        deduplicated += 1
                        continue

                user_id = authenticated_user_id or item.get("user_id")
                event = AnalyticsEvent(
                    tenant_id=item.get("tenant_id"),
                    user_id=user_id,
                    anonymous_id=item.get("anonymous_id"),
                    session_id=item.get("session_id"),
                    event_name=item["event_name"],
                    event_type=item.get("event_type", "TRACK"),
                    properties=item.get("properties") or {},
                    context=item.get("context") or {},
                    idempotency_key=idempotency_key,
                    created_at=item.get("timestamp") or datetime.now(timezone.utc),
                )
                self.db.add(event)
                accepted += 1
            except Exception as e:
                logger.warning("Failed to prepare analytics event for commit", extra={"error": str(e)})
                errors += 1

        if accepted > 0:
            await self.db.flush()

        return accepted, deduplicated, errors

    async def get_funnel_progression(
        self,
        funnel_name: str,
        step_definitions: List[Dict[str, str]],
        tenant_id: Optional[UUID] = None,
        timeframe_days: int = 30,
    ) -> FunnelAnalysisResponse:
        """
        Computes stage-by-stage conversion and drop-off metrics for a sequenced event funnel.
        """
        since_time = datetime.now(timezone.utc) - timedelta(days=timeframe_days)
        actor_column = func.coalesce(cast(AnalyticsEvent.user_id, String), AnalyticsEvent.anonymous_id)


        step_counts: List[int] = []
        step_metrics: List[FunnelStepMetric] = []

        for idx, step_def in enumerate(step_definitions):
            evt_name = step_def["event_name"]
            display_name = step_def.get("display_name", evt_name)

            query = select(func.count(distinct(actor_column))).where(
                AnalyticsEvent.event_name == evt_name,
                AnalyticsEvent.created_at >= since_time,
            )
            if tenant_id:
                query = query.where(AnalyticsEvent.tenant_id == tenant_id)

            res = await self.db.execute(query)
            count = res.scalar_one() or 0
            step_counts.append(count)

        first_count = step_counts[0] if step_counts else 0

        for idx, count in enumerate(step_counts):
            evt_name = step_definitions[idx]["event_name"]
            display_name = step_definitions[idx].get("display_name", evt_name)
            prev_count = step_counts[idx - 1] if idx > 0 else count

            from_prev_pct = (count / prev_count * 100.0) if prev_count > 0 else (100.0 if idx == 0 and count > 0 else 0.0)
            from_first_pct = (count / first_count * 100.0) if first_count > 0 else 0.0
            drop_off_count = max(0, prev_count - count) if idx > 0 else 0
            drop_off_pct = (drop_off_count / prev_count * 100.0) if prev_count > 0 and idx > 0 else 0.0

            step_metrics.append(
                FunnelStepMetric(
                    step_number=idx + 1,
                    event_name=evt_name,
                    display_name=display_name,
                    unique_users=count,
                    conversion_from_previous_pct=round(from_prev_pct, 1),
                    conversion_from_first_pct=round(from_first_pct, 1),
                    drop_off_count=drop_off_count,
                    drop_off_pct=round(drop_off_pct, 1),
                )
            )

        overall_conv = (step_counts[-1] / first_count * 100.0) if first_count > 0 and step_counts else 0.0

        return FunnelAnalysisResponse(
            funnel_name=funnel_name,
            tenant_id=tenant_id,
            timeframe_days=timeframe_days,
            steps=step_metrics,
            overall_conversion_pct=round(overall_conv, 1),
        )

    async def get_cohort_retention(
        self,
        tenant_id: Optional[UUID] = None,
        period_unit: str = "week",
        lookback_periods: int = 6,
    ) -> CohortRetentionResponse:
        """
        Calculates cohort-based retention for learners and creators based on Meaningful Activity.
        """
        now = datetime.now(timezone.utc)
        window_start = now - timedelta(days=lookback_periods * 7)

        # 1. Single batched enrollment fetch for the entire lookback window
        enr_query = select(Enrollment.user_id, Enrollment.enrolled_at).where(
            Enrollment.enrolled_at >= window_start,
            Enrollment.enrolled_at < now,
        )
        if tenant_id:
            enr_query = enr_query.where(Enrollment.institution_id == tenant_id)
        enr_rows = (await self.db.execute(enr_query)).fetchall()

        # 2. Single batched activity fetch for all acquired users
        all_user_ids = list({row[0] for row in enr_rows})
        events_by_user: Dict[UUID, List[datetime]] = {}
        if all_user_ids:
            ev_query = select(AnalyticsEvent.user_id, AnalyticsEvent.created_at).where(
                AnalyticsEvent.user_id.in_(all_user_ids),
                AnalyticsEvent.created_at >= window_start,
                AnalyticsEvent.created_at < now,
            )
            if tenant_id:
                ev_query = ev_query.where(AnalyticsEvent.tenant_id == tenant_id)
            for uid, created_at in (await self.db.execute(ev_query)).fetchall():
                events_by_user.setdefault(uid, []).append(created_at)

        cohort_buckets: List[CohortBucket] = []
        for period_idx in range(lookback_periods - 1, -1, -1):
            cohort_start = now - timedelta(days=(period_idx + 1) * 7)
            cohort_end = now - timedelta(days=period_idx * 7)
            cohort_label = cohort_start.strftime("%Y-W%W")

            cohort_user_ids = {
                uid for uid, enrolled_at in enr_rows if cohort_start <= enrolled_at < cohort_end
            }
            cohort_size = len(cohort_user_ids)

            retention_by_period: Dict[str, float] = {}
            if cohort_size > 0:
                retention_by_period["0"] = 100.0
                for future_offset in range(1, lookback_periods - period_idx):
                    ret_start = cohort_start + timedelta(days=future_offset * 7)
                    ret_end = ret_start + timedelta(days=7)
                    if ret_start > now:
                        break
                    retained_count = sum(
                        1
                        for uid in cohort_user_ids
                        if any(ret_start <= ts < ret_end for ts in events_by_user.get(uid, ()))
                    )
                    retention_by_period[str(future_offset)] = round(retained_count / cohort_size * 100.0, 1)
            else:
                retention_by_period["0"] = 0.0

            cohort_buckets.append(
                CohortBucket(
                    cohort_date=cohort_label,
                    cohort_size=cohort_size,
                    retention_by_period=retention_by_period,
                )
            )

        return CohortRetentionResponse(
            tenant_id=tenant_id,
            period_unit=period_unit,
            cohorts=cohort_buckets,
            benchmark_d30_retention_pct=18.5,
        )

    async def get_learning_outcomes_scorecard(
        self,
        institution_id: UUID,
    ) -> LearningOutcomesScorecardResponse:
        """
        Computes responsible educational effectiveness metrics:
        - Objective Mastery Rate (attempts with score >= 80%)
        - Formative Learning Gain (first attempt vs best attempt improvement)
        - Course Completion Velocity
        - Doubt Resolution Efficiency
        """
        # 1. Quizzes associated with this institution
        quiz_query = (
            select(Quiz, Course.id.label("course_id"), Course.title.label("course_title"))
            .join(Lesson, Quiz.lesson_id == Lesson.id)
            .join(CourseModule, Lesson.module_id == CourseModule.id)
            .join(Course, CourseModule.course_id == Course.id)
            .where(Course.institution_id == institution_id)
        )
        quiz_res = await self.db.execute(quiz_query)
        quizzes = quiz_res.all()

        mastery_metrics: List[ObjectiveMasteryMetric] = []
        total_eval_learners = set()
        all_mastered = 0
        all_attempts_count = 0
        total_formative_gains: List[float] = []

        for row in quizzes:
            quiz = row.Quiz
            course_id = row.course_id
            course_title = row.course_title

            # Fetch attempts
            att_query = select(QuizAttempt).where(
                QuizAttempt.quiz_id == quiz.id,
                QuizAttempt.status.in_([AttemptStatus.SUBMITTED, AttemptStatus.EVALUATED]),
            ).order_by(QuizAttempt.user_id, QuizAttempt.started_at)
            att_res = await self.db.execute(att_query)
            attempts = att_res.scalars().all()

            if not attempts:
                mastery_metrics.append(
                    ObjectiveMasteryMetric(
                        quiz_id=quiz.id,
                        quiz_title=quiz.title,
                        course_id=course_id,
                        course_title=course_title,
                        total_attempts=0,
                        mastery_rate_pct=0.0,
                        average_score_pct=0.0,
                        formative_gain_pct=0.0,
                    )
                )
                continue

            # Group attempts by user
            user_attempts: Dict[UUID, List[QuizAttempt]] = {}
            scores: List[float] = []
            mastered_attempts = 0

            for att in attempts:
                total_eval_learners.add(att.user_id)
                user_attempts.setdefault(att.user_id, []).append(att)
                score_pct = (att.score / att.total_marks * 100.0) if att.total_marks > 0 else att.percentage
                scores.append(score_pct)
                if score_pct >= 80.0:
                    mastered_attempts += 1

            all_mastered += mastered_attempts
            all_attempts_count += len(attempts)
            avg_score = sum(scores) / len(scores) if scores else 0.0
            mastery_rate = (mastered_attempts / len(attempts) * 100.0) if attempts else 0.0

            # Formative gain: compare first attempt to best attempt for repeat takers
            gains: List[float] = []
            for uid, u_atts in user_attempts.items():
                if len(u_atts) > 1:
                    first_pct = (u_atts[0].score / u_atts[0].total_marks * 100.0) if u_atts[0].total_marks > 0 else u_atts[0].percentage
                    best_pct = max(
                        ((a.score / a.total_marks * 100.0) if a.total_marks > 0 else a.percentage)
                        for a in u_atts
                    )
                    gain = max(0.0, best_pct - first_pct)
                    gains.append(gain)
                    total_formative_gains.append(gain)

            avg_gain = sum(gains) / len(gains) if gains else 0.0

            mastery_metrics.append(
                ObjectiveMasteryMetric(
                    quiz_id=quiz.id,
                    quiz_title=quiz.title,
                    course_id=course_id,
                    course_title=course_title,
                    total_attempts=len(attempts),
                    mastery_rate_pct=round(mastery_rate, 1),
                    average_score_pct=round(avg_score, 1),
                    formative_gain_pct=round(avg_gain, 1),
                )
            )

        overall_mastery = (all_mastered / all_attempts_count * 100.0) if all_attempts_count > 0 else 0.0
        overall_gain = sum(total_formative_gains) / len(total_formative_gains) if total_formative_gains else 0.0

        # 2. Completion velocity (days between enrollment and completion)
        completed_enr_query = select(Enrollment).where(
            Enrollment.institution_id == institution_id,
            Enrollment.status == EnrollmentStatus.COMPLETED,
            Enrollment.completed_at.isnot(None),
        )
        comp_res = await self.db.execute(completed_enr_query)
        completed_enrs = comp_res.scalars().all()
        velocities = [
            max(0.1, (enr.completed_at - enr.enrolled_at).total_seconds() / 86400.0)
            for enr in completed_enrs
            if enr.completed_at and enr.enrolled_at
        ]
        velocities.sort()
        median_velocity = velocities[len(velocities) // 2] if velocities else 0.0

        # 3. Doubt resolution efficiency
        disc_query = (
            select(
                func.count(Discussion.id),
                func.count(Discussion.id).filter(Discussion.is_resolved.is_(True)),
            )
            .join(Course, Discussion.course_id == Course.id)
            .where(Course.institution_id == institution_id)
        )
        disc_res = await self.db.execute(disc_query)
        total_disc, resolved_disc = disc_res.first() or (0, 0)
        resolution_eff = (resolved_disc / total_disc * 100.0) if total_disc > 0 else 100.0

        return LearningOutcomesScorecardResponse(
            institution_id=institution_id,
            total_learners_evaluated=len(total_eval_learners),
            overall_objective_mastery_pct=round(overall_mastery, 1),
            average_formative_gain_pct=round(overall_gain, 1),
            median_course_completion_velocity_days=round(median_velocity, 1),
            doubt_resolution_efficiency_pct=round(resolution_eff, 1),
            mastery_by_assessment=mastery_metrics,
        )

    # ─── Experiments ────────────────────────────────────────────────────────
    async def get_experiment_by_key(self, key: str) -> Optional[Experiment]:
        res = await self.db.execute(select(Experiment).where(Experiment.key == key))
        return res.scalars().first()

    async def list_active_experiments(self) -> List[Experiment]:
        res = await self.db.execute(
            select(Experiment).where(Experiment.status == "ACTIVE")
        )
        return list(res.scalars().all())

    async def create_experiment(
        self,
        key: str,
        name: str,
        target_metric: str,
        variants: List[Dict[str, Any]],
        description: Optional[str] = None,
        traffic_percentage: int = 100,
    ) -> Experiment:
        exp = Experiment(
            key=key,
            name=name,
            description=description,
            target_metric=target_metric,
            variants=variants,
            traffic_percentage=traffic_percentage,
            status="ACTIVE",
        )
        self.db.add(exp)
        await self.db.flush()
        await self.db.refresh(exp)
        return exp

    async def record_exposure(
        self,
        experiment_id: UUID,
        variant_id: str,
        user_id: Optional[UUID] = None,
        anonymous_id: Optional[str] = None,
        tenant_id: Optional[UUID] = None,
    ) -> bool:
        """
        Logs experiment impression. Returns True if newly recorded, False if deduplicated.
        """
        query = select(ExperimentExposure.id).where(
            ExperimentExposure.experiment_id == experiment_id
        )
        if user_id:
            query = query.where(ExperimentExposure.user_id == user_id)
        elif anonymous_id:
            query = query.where(ExperimentExposure.anonymous_id == anonymous_id)
        else:
            return False

        existing = await self.db.execute(query)
        if existing.scalars().first():
            return False

        exposure = ExperimentExposure(
            experiment_id=experiment_id,
            user_id=user_id,
            anonymous_id=anonymous_id,
            tenant_id=tenant_id,
            variant_id=variant_id,
            exposed_at=datetime.now(timezone.utc),
        )
        self.db.add(exposure)
        await self.db.flush()
        return True
