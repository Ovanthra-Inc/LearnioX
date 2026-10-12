from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional
from uuid import UUID
from sqlalchemy import func, select, update
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.subscription import (
    PlatformPlan,
    PlanEntitlement,
    PlatformSubscription,
    TenantUsageLedger,
    PlatformSubscriptionStatus,
    EntitlementType,
)


class SubscriptionRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def list_plans(self, include_inactive: bool = False) -> List[PlatformPlan]:
        query = select(PlatformPlan).options(selectinload(PlatformPlan.entitlements))
        if not include_inactive:
            query = query.where(PlatformPlan.is_active == True)
        query = query.order_by(PlatformPlan.sort_order.asc())
        result = await self.db.execute(query)
        return list(result.scalars().all())

    async def get_plan_by_code(self, code: str) -> Optional[PlatformPlan]:
        query = (
            select(PlatformPlan)
            .options(selectinload(PlatformPlan.entitlements))
            .where(PlatformPlan.code == code.upper())
        )
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def get_plan_by_id(self, plan_id: UUID) -> Optional[PlatformPlan]:
        query = (
            select(PlatformPlan)
            .options(selectinload(PlatformPlan.entitlements))
            .where(PlatformPlan.id == plan_id)
        )
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def upsert_plan(
        self,
        code: str,
        name: str,
        description: Optional[str],
        monthly_price: Decimal,
        yearly_price: Decimal,
        transaction_fee_percent: Decimal,
        sort_order: int,
        is_active: bool = True,
    ) -> PlatformPlan:
        plan = await self.get_plan_by_code(code)
        if plan:
            plan.name = name
            plan.description = description
            plan.monthly_price = monthly_price
            plan.yearly_price = yearly_price
            plan.transaction_fee_percent = transaction_fee_percent
            plan.sort_order = sort_order
            plan.is_active = is_active
        else:
            plan = PlatformPlan(
                code=code.upper(),
                name=name,
                description=description,
                monthly_price=monthly_price,
                yearly_price=yearly_price,
                transaction_fee_percent=transaction_fee_percent,
                sort_order=sort_order,
                is_active=is_active,
            )
            self.db.add(plan)
        await self.db.flush()
        await self.db.refresh(plan)
        return plan

    async def upsert_plan_entitlement(
        self,
        plan_id: UUID,
        feature_key: str,
        value_type: EntitlementType,
        numeric_quota: Decimal,
        boolean_flag: bool,
    ) -> PlanEntitlement:
        query = select(PlanEntitlement).where(
            PlanEntitlement.plan_id == plan_id,
            PlanEntitlement.feature_key == feature_key,
        )
        result = await self.db.execute(query)
        ent = result.scalar_one_or_none()
        if ent:
            ent.value_type = value_type
            ent.numeric_quota = numeric_quota
            ent.boolean_flag = boolean_flag
        else:
            ent = PlanEntitlement(
                plan_id=plan_id,
                feature_key=feature_key,
                value_type=value_type,
                numeric_quota=numeric_quota,
                boolean_flag=boolean_flag,
            )
            self.db.add(ent)
        await self.db.flush()
        await self.db.refresh(ent)
        return ent

    async def get_subscription_by_institution(self, institution_id: UUID) -> Optional[PlatformSubscription]:
        query = (
            select(PlatformSubscription)
            .options(
                selectinload(PlatformSubscription.plan).selectinload(PlatformPlan.entitlements)
            )
            .where(PlatformSubscription.institution_id == institution_id)
        )
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def create_or_update_subscription(
        self,
        institution_id: UUID,
        plan_id: UUID,
        status: PlatformSubscriptionStatus = PlatformSubscriptionStatus.ACTIVE,
        billing_cycle: str = "MONTHLY",
        current_period_start: Optional[datetime] = None,
        current_period_end: Optional[datetime] = None,
        provider: str = "MOCK",
        provider_subscription_id: Optional[str] = None,
        provider_customer_id: Optional[str] = None,
    ) -> PlatformSubscription:
        sub = await self.get_subscription_by_institution(institution_id)
        now = datetime.now(timezone.utc)
        start = current_period_start or now
        if sub:
            sub.plan_id = plan_id
            sub.status = status
            sub.billing_cycle = billing_cycle
            sub.current_period_start = start
            sub.current_period_end = current_period_end
            sub.cancel_at_period_end = False
            sub.cancelled_at = None
            sub.provider = provider
            if provider_subscription_id:
                sub.provider_subscription_id = provider_subscription_id
            if provider_customer_id:
                sub.provider_customer_id = provider_customer_id
        else:
            sub = PlatformSubscription(
                institution_id=institution_id,
                plan_id=plan_id,
                status=status,
                billing_cycle=billing_cycle,
                current_period_start=start,
                current_period_end=current_period_end,
                provider=provider,
                provider_subscription_id=provider_subscription_id,
                provider_customer_id=provider_customer_id,
            )
            self.db.add(sub)
        await self.db.flush()
        await self.db.refresh(sub)
        return sub

    async def cancel_subscription(
        self, institution_id: UUID, immediate: bool = False
    ) -> Optional[PlatformSubscription]:
        sub = await self.get_subscription_by_institution(institution_id)
        if not sub:
            return None
        now = datetime.now(timezone.utc)
        if immediate:
            sub.status = PlatformSubscriptionStatus.CANCELLED
            sub.cancelled_at = now
        else:
            sub.cancel_at_period_end = True
            sub.cancelled_at = now
        await self.db.flush()
        await self.db.refresh(sub)
        return sub

    async def record_usage(
        self,
        institution_id: UUID,
        metric_key: str,
        quantity: Decimal,
        billing_period: str,
        idempotency_key: Optional[str] = None,
        metadata_json: Optional[str] = None,
    ) -> TenantUsageLedger:
        if idempotency_key:
            query = select(TenantUsageLedger).where(
                TenantUsageLedger.institution_id == institution_id,
                TenantUsageLedger.idempotency_key == idempotency_key,
            )
            existing = (await self.db.execute(query)).scalar_one_or_none()
            if existing:
                return existing

        entry = TenantUsageLedger(
            institution_id=institution_id,
            metric_key=metric_key,
            quantity=quantity,
            billing_period=billing_period,
            idempotency_key=idempotency_key,
            metadata_json=metadata_json,
        )
        self.db.add(entry)
        await self.db.flush()
        await self.db.refresh(entry)
        return entry

    async def get_usage_sum(
        self, institution_id: UUID, metric_key: str, billing_period: str
    ) -> Decimal:
        query = select(func.coalesce(func.sum(TenantUsageLedger.quantity), Decimal("0.00"))).where(
            TenantUsageLedger.institution_id == institution_id,
            TenantUsageLedger.metric_key == metric_key,
            TenantUsageLedger.billing_period == billing_period,
        )
        result = await self.db.execute(query)
        val = result.scalar()
        return Decimal(str(val)) if val is not None else Decimal("0.00")
