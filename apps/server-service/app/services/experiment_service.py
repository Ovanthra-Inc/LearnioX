import hashlib
import logging
from typing import Any, Dict, Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundException
from app.repositories.analytics_repository import AnalyticsRepository
from app.schemas.analytics import ExperimentAssignmentResponse

logger = logging.getLogger("learniox.server-service.experiment_service")

# Default Production Pilot Experiments
DEFAULT_EXPERIMENTS = [
    {
        "key": "exp_creator_onboarding_stepper_v2",
        "name": "Contextual Academy Setup Stepper vs Classic Modal",
        "description": "Evaluates time-to-first-published-course for contextual checklist vs modal dialog.",
        "target_metric": "course_published",
        "traffic_percentage": 100,
        "variants": [
            {"id": "control", "name": "Classic Modal Wizard", "weight": 50, "payload": {"stepper_style": "modal"}},
            {"id": "contextual_checklist", "name": "Contextual Checklist", "weight": 50, "payload": {"stepper_style": "embedded_checklist"}},
        ],
    },
    {
        "key": "exp_learner_first_lesson_nudge",
        "name": "Immediate Lesson 1 Autoplay vs Syllabus Directory",
        "description": "Tests post-enrollment conversion to first_lesson_completed within 24 hours.",
        "target_metric": "first_lesson_completed",
        "traffic_percentage": 100,
        "variants": [
            {"id": "control", "name": "Syllabus Directory View", "weight": 50, "payload": {"auto_start": False}},
            {"id": "direct_playback", "name": "Direct Playback Launcher", "weight": 50, "payload": {"auto_start": True}},
        ],
    },
    {
        "key": "exp_checkout_upi_single_click",
        "name": "Streamlined Single-Click Checkout vs Tabbed Form",
        "description": "Tests reduction in checkout abandonment via direct UPI / Card quick-checkout.",
        "target_metric": "payment_succeeded",
        "traffic_percentage": 100,
        "variants": [
            {"id": "control", "name": "Standard Tabbed Checkout", "weight": 50, "payload": {"layout": "tabbed"}},
            {"id": "streamlined_express", "name": "Streamlined Express Sheet", "weight": 50, "payload": {"layout": "express"}},
        ],
    },
]


class ExperimentService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = AnalyticsRepository(db)

    @staticmethod
    def compute_deterministic_bucket(identifier: str, experiment_key: str) -> int:
        """
        Computes a deterministic hash bucket in the range [0, 99].
        Zero-database-read variant evaluation: identical identifier + experiment always
        yields the exact same variant across all nodes and server restarts.
        """
        seed = f"{experiment_key}:{identifier}".encode("utf-8")
        hash_val = int(hashlib.sha256(seed).hexdigest(), 16)
        return hash_val % 100

    async def initialize_default_experiments_if_needed(self):
        """
        Ensures foundational product optimization experiments are registered in the database.
        """
        for exp_def in DEFAULT_EXPERIMENTS:
            existing = await self.repo.get_experiment_by_key(exp_def["key"])
            if not existing:
                await self.repo.create_experiment(
                    key=exp_def["key"],
                    name=exp_def["name"],
                    description=exp_def["description"],
                    target_metric=exp_def["target_metric"],
                    variants=exp_def["variants"],
                    traffic_percentage=exp_def["traffic_percentage"],
                )
                logger.info("Initialized default experiment", extra={"key": exp_def["key"]})

    async def get_variant_assignment(
        self,
        experiment_key: str,
        user_id: Optional[UUID] = None,
        anonymous_id: Optional[str] = None,
    ) -> ExperimentAssignmentResponse:
        """
        Assigns user or anonymous visitor to a variant based on deterministic Murmur3/SHA256 bucketing.
        """
        identifier = str(user_id) if user_id else (anonymous_id or "anonymous_default")

        exp = await self.repo.get_experiment_by_key(experiment_key)
        if not exp or exp.status != "ACTIVE":
            # If experiment does not exist or paused, default to control
            return ExperimentAssignmentResponse(
                experiment_key=experiment_key,
                variant_id="control",
                payload={},
                in_experiment=False,
            )

        bucket = self.compute_deterministic_bucket(identifier, experiment_key)

        # Traffic percentage filtering (e.g. 100% means all buckets 0-99 included)
        if bucket >= exp.traffic_percentage:
            control_payload = {}
            if exp.variants and isinstance(exp.variants, list):
                control_payload = exp.variants[0].get("payload", {})
            return ExperimentAssignmentResponse(
                experiment_key=experiment_key,
                variant_id="control",
                payload=control_payload,
                in_experiment=False,
            )

        # Partition variant weights
        variants = exp.variants or []
        total_weight = sum(v.get("weight", 50) for v in variants) or 100
        normalized_bucket = (bucket * total_weight) // 100

        current_cumulative = 0
        assigned_variant = variants[0] if variants else {"id": "control", "payload": {}}

        for v in variants:
            current_cumulative += v.get("weight", 50)
            if normalized_bucket < current_cumulative:
                assigned_variant = v
                break

        return ExperimentAssignmentResponse(
            experiment_key=experiment_key,
            variant_id=assigned_variant.get("id", "control"),
            payload=assigned_variant.get("payload", {}),
            in_experiment=True,
        )

    async def record_exposure(
        self,
        experiment_key: str,
        variant_id: str,
        user_id: Optional[UUID] = None,
        anonymous_id: Optional[str] = None,
        tenant_id: Optional[UUID] = None,
    ) -> bool:
        exp = await self.repo.get_experiment_by_key(experiment_key)
        if not exp:
            raise NotFoundException(message="Experiment not found", error_code="EXPERIMENT_NOT_FOUND")

        return await self.repo.record_exposure(
            experiment_id=exp.id,
            variant_id=variant_id,
            user_id=user_id,
            anonymous_id=anonymous_id,
            tenant_id=tenant_id,
        )
