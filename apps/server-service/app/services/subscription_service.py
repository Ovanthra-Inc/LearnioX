import json
import logging
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    BadRequestException,
    EntitlementLimitExceededException,
    FeatureNotEntitledException,
    NotFoundException,
)
from app.models.community import CommunityChannel
from app.models.course import Course, CourseStatus
from app.models.institution import Institution
from app.models.member import InstitutionMember, MemberStatus
from app.models.payment import PaymentStatus
from app.models.subscription import (
    EntitlementType,
    PlanEntitlement,
    PlatformPlan,
    PlatformPlanCode,
    PlatformSubscription,
    PlatformSubscriptionStatus,
    TenantUsageLedger,
)
from app.repositories.subscription_repository import SubscriptionRepository
from app.repositories.payment_repository import PaymentRepository
from app.services.payment_provider import get_payment_provider
from app.schemas.subscription import (
    PlanEntitlementResponse,
    PlatformPlanResponse,
    PlatformSubscriptionResponse,
    SubscriptionCancelRequest,
    SubscriptionCheckoutRequest,
    SubscriptionCheckoutResponse,
    SubscriptionPaymentVerificationRequest,
    TenantSubscriptionOverviewResponse,
    TenantUsageMetric,
)

logger = logging.getLogger("learniox.server-service.subscription_service")

# Master Entitlement Catalog & Plan Configuration
PLATFORM_PLANS_SEED_DATA = {
    PlatformPlanCode.STARTER.value: {
        "name": "Free Starter",
        "description": "Zero upfront cost. Perfect for launching your first course or testing the waters.",
        "monthly_price": Decimal("0.00"),
        "yearly_price": Decimal("0.00"),
        "transaction_fee_percent": Decimal("10.00"),
        "sort_order": 1,
        "entitlements": {
            "courses.max_published": (EntitlementType.NUMERIC, Decimal("1.00"), False),
            "storage.max_bytes": (EntitlementType.NUMERIC, Decimal("5368709120"), False),  # 5 GB
            "ai.assessment_credits_per_month": (EntitlementType.NUMERIC, Decimal("50.00"), False),
            "ai.whisper_transcription_minutes_per_month": (EntitlementType.NUMERIC, Decimal("15.00"), False),
            "ai.institution_setup_agent": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "community.max_channels": (EntitlementType.NUMERIC, Decimal("1.00"), False),
            "team.max_seats": (EntitlementType.NUMERIC, Decimal("1.00"), False),
            "live.room_seat_cap": (EntitlementType.NUMERIC, Decimal("0.00"), False),
            "certificates.custom_templates": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "branding.white_label": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "custom_domain.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
        },
    },
    PlatformPlanCode.PRO.value: {
        "name": "Creator Pro",
        "description": "For independent creators scaling their course catalog with live classes, automated workflows, and AI assessments.",
        "monthly_price": Decimal("49.00"),
        "yearly_price": Decimal("468.00"),  # $39/mo billed annually
        "transaction_fee_percent": Decimal("2.50"),
        "sort_order": 2,
        "entitlements": {
            "courses.max_published": (EntitlementType.NUMERIC, Decimal("10.00"), False),
            "storage.max_bytes": (EntitlementType.NUMERIC, Decimal("53687091200"), False),  # 50 GB
            "ai.assessment_credits_per_month": (EntitlementType.NUMERIC, Decimal("500.00"), False),
            "ai.whisper_transcription_minutes_per_month": (EntitlementType.NUMERIC, Decimal("120.00"), False),
            "ai.institution_setup_agent": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "community.max_channels": (EntitlementType.NUMERIC, Decimal("5.00"), False),
            "team.max_seats": (EntitlementType.NUMERIC, Decimal("2.00"), False),
            "live.room_seat_cap": (EntitlementType.NUMERIC, Decimal("25.00"), False),
            "certificates.custom_templates": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "branding.white_label": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "custom_domain.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), False),
            "automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
        },
    },
    PlatformPlanCode.SCALE.value: {
        "name": "Academy Scale",
        "description": "Full-featured institution operating system with 0% transaction fees, custom domain, white-label branding, and unlimited courses.",
        "monthly_price": Decimal("199.00"),
        "yearly_price": Decimal("1908.00"),  # $159/mo billed annually
        "transaction_fee_percent": Decimal("0.00"),
        "sort_order": 3,
        "entitlements": {
            "courses.max_published": (EntitlementType.NUMERIC, Decimal("-1.00"), False),  # Unlimited
            "storage.max_bytes": (EntitlementType.NUMERIC, Decimal("536870912000"), False),  # 500 GB
            "ai.assessment_credits_per_month": (EntitlementType.NUMERIC, Decimal("3000.00"), False),
            "ai.whisper_transcription_minutes_per_month": (EntitlementType.NUMERIC, Decimal("600.00"), False),
            "ai.institution_setup_agent": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "community.max_channels": (EntitlementType.NUMERIC, Decimal("-1.00"), False),  # Unlimited
            "team.max_seats": (EntitlementType.NUMERIC, Decimal("10.00"), False),
            "live.room_seat_cap": (EntitlementType.NUMERIC, Decimal("100.00"), False),
            "certificates.custom_templates": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "branding.white_label": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "custom_domain.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
        },
    },
    PlatformPlanCode.ENTERPRISE.value: {
        "name": "Enterprise Custom",
        "description": "Bespoke scale for universities, large academies, and edtech publishers with custom SLA and dedicated infrastructure.",
        "monthly_price": Decimal("599.00"),
        "yearly_price": Decimal("5988.00"),  # $499/mo billed annually
        "transaction_fee_percent": Decimal("0.00"),
        "sort_order": 4,
        "entitlements": {
            "courses.max_published": (EntitlementType.NUMERIC, Decimal("-1.00"), False),
            "storage.max_bytes": (EntitlementType.NUMERIC, Decimal("2199023255552"), False),  # 2 TB
            "ai.assessment_credits_per_month": (EntitlementType.NUMERIC, Decimal("15000.00"), False),
            "ai.whisper_transcription_minutes_per_month": (EntitlementType.NUMERIC, Decimal("2500.00"), False),
            "ai.institution_setup_agent": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "community.max_channels": (EntitlementType.NUMERIC, Decimal("-1.00"), False),
            "team.max_seats": (EntitlementType.NUMERIC, Decimal("-1.00"), False),
            "live.room_seat_cap": (EntitlementType.NUMERIC, Decimal("500.00"), False),
            "certificates.custom_templates": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "branding.white_label": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "custom_domain.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
            "automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True),
        },
    },
}


class SubscriptionService:
    def _plan_prices(self, plan: PlatformPlan) -> dict:
        currency = settings.PLATFORM_BILLING_CURRENCY.strip().upper()
        if currency == "USD":
            return {"monthly_price": plan.monthly_price, "yearly_price": plan.yearly_price, "currency": currency}
        if currency != "INR":
            raise BadRequestException("Platform billing currency must be USD or INR.")
        if plan.code == PlatformPlanCode.STARTER.value and plan.monthly_price == 0 and plan.yearly_price == 0:
            return {"monthly_price": Decimal("0"), "yearly_price": Decimal("0"), "currency": currency}
        try:
            prices = settings.PLATFORM_INR_PLAN_PRICES[plan.code]
            monthly, yearly = Decimal(prices["monthly"]), Decimal(prices["yearly"])
            if not monthly.is_finite() or not yearly.is_finite() or monthly <= 0 or yearly <= 0:
                raise ValueError("Prices must be positive and finite")
            if monthly != monthly.quantize(Decimal("0.01")) or yearly != yearly.quantize(Decimal("0.01")):
                raise ValueError("Prices must use at most two decimal places")
        except (KeyError, ValueError, ArithmeticError) as exc:
            raise BadRequestException(f"Explicit INR prices are required for plan {plan.code}.") from exc
        return {"monthly_price": monthly, "yearly_price": yearly, "currency": currency}

    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = SubscriptionRepository(db)
        self.payment_repo = PaymentRepository(db)

    @classmethod
    def get_current_billing_period(cls) -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m")

    async def seed_default_platform_plans(self) -> None:
        """Seeds the 4 standard platform tiers, entitlements, and grandfathered subscriptions."""
        logger.info("Seeding platform subscription plans and entitlements...")
        created_plans = {}
        for code, data in PLATFORM_PLANS_SEED_DATA.items():
            plan = await self.repo.upsert_plan(
                code=code,
                name=data["name"],
                description=data["description"],
                monthly_price=data["monthly_price"],
                yearly_price=data["yearly_price"],
                transaction_fee_percent=data["transaction_fee_percent"],
                sort_order=data["sort_order"],
                is_active=True,
            )
            created_plans[code] = plan

            for feature_key, (val_type, num_quota, bool_flag) in data["entitlements"].items():
                await self.repo.upsert_plan_entitlement(
                    plan_id=plan.id,
                    feature_key=feature_key,
                    value_type=val_type,
                    numeric_quota=num_quota,
                    boolean_flag=bool_flag,
                )

        # Check existing institutions and grandfather to SCALE if they have no active subscription
        scale_plan = created_plans.get(PlatformPlanCode.SCALE.value)
        if scale_plan:
            query = select(Institution.id)
            result = await self.db.execute(query)
            institution_ids = result.scalars().all()

            for inst_id in institution_ids:
                existing_sub = await self.repo.get_subscription_by_institution(inst_id)
                if not existing_sub:
                    now = datetime.now(timezone.utc)
                    end = now + timedelta(days=365)
                    await self.repo.create_or_update_subscription(
                        institution_id=inst_id,
                        plan_id=scale_plan.id,
                        status=PlatformSubscriptionStatus.ACTIVE,
                        billing_cycle="YEARLY",
                        current_period_start=now,
                        current_period_end=end,
                        provider="GRANDFATHERED",
                    )
                    logger.info(f"Grandfathered institution {inst_id} into SCALE plan.")

        await self.db.commit()
        logger.info("Platform subscription plans and entitlements successfully initialized.")

    async def list_public_plans(self) -> List[PlatformPlanResponse]:
        """Returns all active platform plans with their full entitlement definitions."""
        plans = await self.repo.list_plans(include_inactive=False)
        return [
            PlatformPlanResponse.model_validate(plan).model_copy(update=self._plan_prices(plan))
            for plan in plans
        ]

    async def get_institution_subscription(self, institution_id: UUID) -> PlatformSubscription:
        """Retrieves active subscription. If missing, auto-provisions the Free STARTER plan."""
        sub = await self.repo.get_subscription_by_institution(institution_id)
        if sub:
            return sub

        starter_plan = await self.repo.get_plan_by_code(PlatformPlanCode.STARTER.value)
        if not starter_plan:
            await self.seed_default_platform_plans()
            starter_plan = await self.repo.get_plan_by_code(PlatformPlanCode.STARTER.value)

        now = datetime.now(timezone.utc)
        sub = await self.repo.create_or_update_subscription(
            institution_id=institution_id,
            plan_id=starter_plan.id,
            status=PlatformSubscriptionStatus.ACTIVE,
            billing_cycle="MONTHLY",
            current_period_start=now,
            current_period_end=None,
            provider="MOCK",
        )
        await self.db.commit()
        # Re-fetch with eager loaded relationships
        return await self.repo.get_subscription_by_institution(institution_id)

    async def get_subscription_overview(
        self, institution_id: UUID
    ) -> TenantSubscriptionOverviewResponse:
        """Calculates current usage, active quotas, and boolean gates for an institution."""
        sub = await self.get_institution_subscription(institution_id)
        plan = sub.plan
        billing_period = self.get_current_billing_period()

        # Build entitlement map
        ent_map: Dict[str, PlanEntitlement] = {e.feature_key: e for e in plan.entitlements}

        # 1. Courses Published Count
        courses_quota = ent_map.get("courses.max_published")
        cq_val = courses_quota.numeric_quota if courses_quota else Decimal("1.00")
        courses_used_query = select(func.count(Course.id)).where(
            Course.institution_id == institution_id,
            Course.status == CourseStatus.PUBLISHED,
            Course.is_deleted == False,
        )
        courses_used = Decimal(str(await self.db.scalar(courses_used_query) or 0))

        # 2. Storage Bytes Used
        storage_quota = ent_map.get("storage.max_bytes")
        sq_val = storage_quota.numeric_quota if storage_quota else Decimal("5368709120")
        # Query ledger or sum from storage
        storage_ledger_val = await self.repo.get_usage_sum(institution_id, "storage.bytes", billing_period)
        storage_used = storage_ledger_val

        # 3. AI Assessment Credits
        ai_quota = ent_map.get("ai.assessment_credits_per_month")
        ai_val = ai_quota.numeric_quota if ai_quota else Decimal("50.00")
        ai_used = await self.repo.get_usage_sum(
            institution_id, "ai.assessment_credits_per_month", billing_period
        )

        # 4. Whisper Transcription Minutes
        whisper_quota = ent_map.get("ai.whisper_transcription_minutes_per_month")
        wq_val = whisper_quota.numeric_quota if whisper_quota else Decimal("15.00")
        whisper_used = await self.repo.get_usage_sum(
            institution_id, "ai.whisper_transcription_minutes_per_month", billing_period
        )

        # 5. Community Channels
        comm_quota = ent_map.get("community.max_channels")
        com_val = comm_quota.numeric_quota if comm_quota else Decimal("1.00")
        com_used_query = select(func.count(CommunityChannel.id)).where(
            CommunityChannel.institution_id == institution_id
        )
        comm_used = Decimal(str(await self.db.scalar(com_used_query) or 0))

        # 6. Team Seats
        team_quota = ent_map.get("team.max_seats")
        team_val = team_quota.numeric_quota if team_quota else Decimal("1.00")
        team_used_query = select(func.count(InstitutionMember.id)).where(
            InstitutionMember.institution_id == institution_id,
            InstitutionMember.status == MemberStatus.ACTIVE,
        )
        team_used = Decimal(str(await self.db.scalar(team_used_query) or 1))

        # Helper for calculating progress metrics
        def _build_metric(key: str, name: str, used: Decimal, quota: Decimal, unit: str) -> TenantUsageMetric:
            if quota < Decimal("0"):  # Unlimited
                remaining = Decimal("-1.00")
                pct = 0.0
            else:
                remaining = max(Decimal("0.00"), quota - used)
                pct = round(float((used / quota) * 100), 1) if quota > 0 else 100.0
            return TenantUsageMetric(
                metric_key=key,
                name=name,
                used=used,
                quota=quota,
                remaining=remaining,
                percentage=min(100.0, pct),
                unit=unit,
            )

        metrics = [
            _build_metric("courses.max_published", "Published Courses", courses_used, cq_val, "courses"),
            _build_metric("storage.max_bytes", "Storage Consumption", storage_used, sq_val, "bytes"),
            _build_metric("ai.assessment_credits_per_month", "AI Assessment Generations", ai_used, ai_val, "credits"),
            _build_metric("ai.whisper_transcription_minutes_per_month", "Whisper Audio Transcription", whisper_used, wq_val, "minutes"),
            _build_metric("community.max_channels", "Community Channels", comm_used, com_val, "channels"),
            _build_metric("team.max_seats", "Team Faculty Seats", team_used, team_val, "seats"),
        ]

        # Boolean features
        features = {
            "ai.institution_setup_agent": ent_map.get("ai.institution_setup_agent", PlanEntitlement(boolean_flag=False)).boolean_flag,
            "certificates.custom_templates": ent_map.get("certificates.custom_templates", PlanEntitlement(boolean_flag=False)).boolean_flag,
            "branding.white_label": ent_map.get("branding.white_label", PlanEntitlement(boolean_flag=False)).boolean_flag,
            "custom_domain.enabled": ent_map.get("custom_domain.enabled", PlanEntitlement(boolean_flag=False)).boolean_flag,
            "automations.enabled": ent_map.get("automations.enabled", PlanEntitlement(boolean_flag=False)).boolean_flag,
        }

        return TenantSubscriptionOverviewResponse(
            subscription=PlatformSubscriptionResponse.model_validate(sub),
            plan=PlatformPlanResponse.model_validate(plan).model_copy(update=self._plan_prices(plan)),
            metrics=metrics,
            features=features,
        )

    async def check_entitlement(
        self,
        institution_id: UUID,
        feature_key: str,
        requested_quantity: Decimal = Decimal("1.00"),
        raise_exception: bool = True,
    ) -> bool:
        """
        Enforces subscription plan limits and boolean capability gates.
        Raises domain exception if limit is exceeded or feature is not entitled.
        """
        sub = await self.get_institution_subscription(institution_id)
        if sub.status not in (PlatformSubscriptionStatus.ACTIVE, PlatformSubscriptionStatus.TRIALING):
            if raise_exception:
                raise FeatureNotEntitledException(
                    message=f"Subscription is {sub.status.value}. Please renew to use this feature.",
                    error_code="SUBSCRIPTION_INACTIVE",
                )
            return False

        ent_map = {e.feature_key: e for e in sub.plan.entitlements}
        entitlement = ent_map.get(feature_key)

        if not entitlement:
            if raise_exception:
                raise FeatureNotEntitledException(
                    message=f"Feature '{feature_key}' is not available in plan '{sub.plan.name}'.",
                    error_code="FEATURE_NOT_IN_PLAN",
                )
            return False

        # Boolean Feature Check
        if entitlement.value_type == EntitlementType.BOOLEAN:
            if not entitlement.boolean_flag:
                if raise_exception:
                    raise FeatureNotEntitledException(
                        message=f"Feature '{feature_key}' is not permitted under your current '{sub.plan.name}' tier.",
                        error_code="FEATURE_NOT_ENTITLED",
                    )
                return False
            return True

        # Numeric Quota Check
        quota = entitlement.numeric_quota
        if quota < Decimal("0"):  # -1 represents unlimited
            return True

        # Calculate current consumed quantity
        billing_period = self.get_current_billing_period()
        if feature_key == "courses.max_published":
            query = select(func.count(Course.id)).where(
                Course.institution_id == institution_id,
                Course.status == CourseStatus.PUBLISHED,
                Course.is_deleted == False,
            )
            current_used = Decimal(str(await self.db.scalar(query) or 0))
        elif feature_key == "community.max_channels":
            query = select(func.count(CommunityChannel.id)).where(
                CommunityChannel.institution_id == institution_id
            )
            current_used = Decimal(str(await self.db.scalar(query) or 0))
        elif feature_key == "team.max_seats":
            query = select(func.count(InstitutionMember.id)).where(
                InstitutionMember.institution_id == institution_id,
                InstitutionMember.status == MemberStatus.ACTIVE,
            )
            current_used = Decimal(str(await self.db.scalar(query) or 1))
        else:
            # Metered consumption in ledger
            current_used = await self.repo.get_usage_sum(institution_id, feature_key, billing_period)

        if (current_used + requested_quantity) > quota:
            if raise_exception:
                raise EntitlementLimitExceededException(
                    message=f"Quota exceeded for '{feature_key}'. Plan limit: {quota}, current: {current_used}, requested: {requested_quantity}. Please upgrade your plan.",
                    error_code="ENTITLEMENT_LIMIT_EXCEEDED",
                    details=[{"feature_key": feature_key, "quota": float(quota), "current_used": float(current_used)}],
                )
            return False

        return True

    async def record_usage(
        self,
        institution_id: UUID,
        metric_key: str,
        quantity: Decimal,
        idempotency_key: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> TenantUsageLedger:
        """Records an auditable usage event to the tenant usage ledger."""
        billing_period = self.get_current_billing_period()
        meta_json = json.dumps(metadata) if metadata else None
        entry = await self.repo.record_usage(
            institution_id=institution_id,
            metric_key=metric_key,
            quantity=quantity,
            billing_period=billing_period,
            idempotency_key=idempotency_key,
            metadata_json=meta_json,
        )
        await self.db.commit()
        return entry

    async def checkout_subscription(
        self,
        institution_id: UUID,
        user_id: UUID,
        request: SubscriptionCheckoutRequest,
    ) -> SubscriptionCheckoutResponse:
        """Processes subscription checkout / upgrade."""
        plan = await self.repo.get_plan_by_code(request.plan_code)
        if not plan:
            raise NotFoundException(f"Platform plan '{request.plan_code}' not found.")

        billing_cycle = request.billing_cycle.upper()
        if billing_cycle not in ("MONTHLY", "YEARLY"):
            raise BadRequestException("Invalid billing cycle. Must be MONTHLY or YEARLY.")

        prices = self._plan_prices(plan)
        amount = prices["yearly_price"] if billing_cycle == "YEARLY" else prices["monthly_price"]
        now = datetime.now(timezone.utc)
        period_days = 365 if billing_cycle == "YEARLY" else 30
        end_date = now + timedelta(days=period_days)
        currency = prices["currency"]

        if amount <= Decimal("0.00"):
            sub = await self.repo.create_or_update_subscription(
                institution_id=institution_id,
                plan_id=plan.id,
                status=PlatformSubscriptionStatus.ACTIVE,
                billing_cycle=billing_cycle,
                current_period_start=now,
                current_period_end=end_date,
                provider="FREE",
                provider_subscription_id=None,
            )
            await self.db.commit()
            sub_refreshed = await self.repo.get_subscription_by_institution(institution_id)
            return SubscriptionCheckoutResponse(
                subscription=PlatformSubscriptionResponse.model_validate(sub_refreshed),
                provider="FREE",
                amount=amount,
                currency=currency,
                status="ACTIVE",
                message=f"Successfully activated the free {plan.name} plan.",
            )

        configured_provider = settings.PAYMENT_PROVIDER.strip().upper()
        requested_provider = request.provider.strip().upper() if request.provider else None
        if requested_provider and requested_provider != configured_provider:
            raise BadRequestException("Payment provider must match the server's configured provider.")

        if configured_provider == "MOCK":
            if settings.is_production or settings.ENVIRONMENT.lower() not in {"test", "development", "local"}:
                raise BadRequestException("Mock payment activation is disabled outside non-production environments.")
            sub = await self.repo.create_or_update_subscription(
                institution_id=institution_id,
                plan_id=plan.id,
                status=PlatformSubscriptionStatus.ACTIVE,
                billing_cycle=billing_cycle,
                current_period_start=now,
                current_period_end=end_date,
                provider="MOCK",
                provider_subscription_id=f"sub_mock_{institution_id}_{int(now.timestamp())}",
            )
            await self.db.commit()
            sub_refreshed = await self.repo.get_subscription_by_institution(institution_id)
            return SubscriptionCheckoutResponse(
                subscription=PlatformSubscriptionResponse.model_validate(sub_refreshed),
                provider="MOCK",
                status="ACTIVE",
                message=f"Mock activation for {plan.name} completed in {settings.ENVIRONMENT}.",
            )

        if configured_provider not in {"STRIPE", "RAZORPAY"}:
            raise BadRequestException("Configured payment provider is not supported for institution billing.")
        if configured_provider == "RAZORPAY" and currency != "INR":
            raise BadRequestException(
                "Razorpay institution billing requires PLATFORM_BILLING_CURRENCY=INR and plan prices configured in INR."
            )

        nonce = uuid4().hex
        try:
            provider = get_payment_provider(configured_provider)
            checkout = await provider.create_order(
                amount=amount,
                currency=currency,
                receipt=f"sub_{nonce[:20]}",
                notes={
                    "kind": "PLATFORM_SUBSCRIPTION",
                    "institution_id": str(institution_id),
                    "user_id": str(user_id),
                    "plan_id": str(plan.id),
                    "billing_cycle": billing_cycle,
                },
                idempotency_key=f"platform-subscription:{institution_id}:{nonce}",
            )
        except (ValueError, RuntimeError) as exc:
            raise BadRequestException("The configured payment provider is not ready for checkout.") from exc

        provider_order_id = checkout.get("provider_order_id")
        if not provider_order_id:
            raise BadRequestException("The payment provider did not return a checkout order.")
        if configured_provider == "STRIPE" and not (checkout.get("client_secret") and checkout.get("key_id")):
            raise BadRequestException("Stripe checkout is missing its client secret or publishable key.")
        if configured_provider == "RAZORPAY" and not checkout.get("key_id"):
            raise BadRequestException("Razorpay checkout is missing its public key ID.")

        payment = await self.payment_repo.create_payment(
            amount=amount,
            currency=currency,
            provider=configured_provider,
            provider_order_id=provider_order_id,
            idempotency_key=f"platform-subscription:{institution_id}:{nonce}",
            metadata_json=json.dumps({
                "kind": "PLATFORM_SUBSCRIPTION",
                "institution_id": str(institution_id),
                "user_id": str(user_id),
                "plan_id": str(plan.id),
                "billing_cycle": billing_cycle,
            }),
            status=PaymentStatus.PENDING,
        )
        await self.db.commit()
        return SubscriptionCheckoutResponse(
            checkout_url=checkout.get("checkout_url"),
            payment_id=payment.id,
            order_id=provider_order_id,
            provider=configured_provider,
            key_id=checkout.get("key_id"),
            client_secret=checkout.get("client_secret"),
            amount=amount,
            currency=currency,
            status="PENDING",
            message=f"Complete payment to activate {plan.name}.",
        )

    async def verify_subscription_payment(
        self,
        institution_id: UUID,
        user_id: UUID,
        payment_id: UUID,
        payload: SubscriptionPaymentVerificationRequest,
    ) -> SubscriptionCheckoutResponse:
        payment = await self.payment_repo.get_payment_by_id(payment_id)
        if not payment:
            raise NotFoundException("Subscription payment not found.")

        try:
            metadata = json.loads(payment.metadata_json or "{}")
        except (TypeError, json.JSONDecodeError):
            metadata = {}
        if (
            metadata.get("kind") != "PLATFORM_SUBSCRIPTION"
            or metadata.get("institution_id") != str(institution_id)
            or metadata.get("user_id") != str(user_id)
        ):
            raise BadRequestException("Subscription payment does not match this institution and user.")

        if payment.status == PaymentStatus.SUCCESS:
            if payment.provider_payment_id != payload.provider_payment_id:
                raise BadRequestException("Verified payment does not match this subscription checkout.")
            subscription = await self.repo.get_subscription_by_institution(institution_id)
            if not subscription:
                raise NotFoundException("Verified payment has no institution subscription record.")
            return SubscriptionCheckoutResponse(
                subscription=PlatformSubscriptionResponse.model_validate(subscription),
                payment_id=payment.id,
                order_id=payment.provider_order_id,
                provider=payment.provider,
                amount=payment.amount,
                currency=payment.currency,
                status=subscription.status.value,
                message="This payment was already verified.",
            )

        if payment.status != PaymentStatus.PENDING:
            raise BadRequestException("Only pending subscription payments can be verified.")
        if payment.provider not in {"STRIPE", "RAZORPAY"}:
            raise BadRequestException("This payment provider cannot verify a live subscription payment.")

        provider = get_payment_provider(payment.provider)
        if payment.provider == "RAZORPAY":
            if payload.provider_order_id != payment.provider_order_id:
                raise BadRequestException("Payment order does not match the pending subscription checkout.")
            if not provider.verify_payment_signature(
                payment.provider_order_id or "",
                payload.provider_payment_id,
                payload.signature or "",
            ):
                raise BadRequestException("Invalid Razorpay payment signature.")
        elif payload.provider_payment_id != payment.provider_order_id:
            raise BadRequestException("Stripe payment does not match the pending subscription checkout.")

        provider_payment = await provider.retrieve_payment(payload.provider_payment_id)
        if (
            provider_payment.get("status") not in {"captured", "succeeded"}
            or Decimal(str(provider_payment.get("amount", "-1"))).quantize(Decimal("0.01"))
            != Decimal(str(payment.amount)).quantize(Decimal("0.01"))
            or str(provider_payment.get("currency", "")).upper() != str(payment.currency).upper()
        ):
            raise BadRequestException("Provider payment is incomplete or does not match the subscription amount.")
        if payment.provider == "RAZORPAY" and provider_payment.get("order_id") != payment.provider_order_id:
            raise BadRequestException("Provider payment belongs to a different Razorpay order.")

        plan = await self.repo.get_plan_by_id(UUID(metadata["plan_id"]))
        if not plan:
            raise NotFoundException("The plan for this payment no longer exists.")
        billing_cycle = metadata.get("billing_cycle", "MONTHLY")
        now = datetime.now(timezone.utc)
        period_days = 365 if billing_cycle == "YEARLY" else 30

        await self.payment_repo.confirm_payment(
            payment.id,
            provider_payment_id=payload.provider_payment_id,
        )
        await self.repo.create_or_update_subscription(
            institution_id=institution_id,
            plan_id=plan.id,
            status=PlatformSubscriptionStatus.ACTIVE,
            billing_cycle=billing_cycle,
            current_period_start=now,
            current_period_end=now + timedelta(days=period_days),
            provider=payment.provider,
            provider_subscription_id=None,
        )
        await self.db.commit()
        subscription = await self.repo.get_subscription_by_institution(institution_id)
        return SubscriptionCheckoutResponse(
            subscription=PlatformSubscriptionResponse.model_validate(subscription),
            payment_id=payment.id,
            order_id=payment.provider_order_id,
            provider=payment.provider,
            amount=payment.amount,
            currency=payment.currency,
            status="ACTIVE",
            message=f"Payment verified. {plan.name} is now active.",
        )

    async def cancel_subscription(
        self,
        institution_id: UUID,
        request: SubscriptionCancelRequest,
    ) -> PlatformSubscriptionResponse:
        """Cancels an active subscription either at period end or immediately."""
        sub = await self.repo.cancel_subscription(institution_id, immediate=request.immediate)
        if not sub:
            raise NotFoundException("Active subscription not found for this institution.")
        await self.db.commit()
        return PlatformSubscriptionResponse.model_validate(sub)
