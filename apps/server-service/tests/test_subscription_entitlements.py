import uuid
from decimal import Decimal
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.core.exceptions import (
    EntitlementLimitExceededException,
    FeatureNotEntitledException,
    NotFoundException,
)
from app.models.subscription import (
    EntitlementType,
    PlanEntitlement,
    PlatformPlan,
    PlatformPlanCode,
    PlatformSubscription,
    PlatformSubscriptionStatus,
)
from app.schemas.subscription import SubscriptionCheckoutRequest
from app.services.subscription_service import SubscriptionService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()
    session.add = MagicMock()
    return session


def _create_mock_plan(code: str, name: str, monthly_price: Decimal, entitlements_data: dict) -> PlatformPlan:
    plan = PlatformPlan(
        id=uuid.uuid4(),
        code=code,
        name=name,
        monthly_price=monthly_price,
        yearly_price=monthly_price * Decimal("10"),
        transaction_fee_percent=Decimal("0.00"),
        is_active=True,
        sort_order=1,
    )
    ents = []
    for f_key, (v_type, num_quota, b_flag) in entitlements_data.items():
        ent = PlanEntitlement(
            id=uuid.uuid4(),
            plan_id=plan.id,
            feature_key=f_key,
            value_type=v_type,
            numeric_quota=num_quota,
            boolean_flag=b_flag,
        )
        ents.append(ent)
    plan.entitlements = ents
    return plan


@pytest.mark.asyncio
async def test_check_entitlement_boolean_gate(mock_db):
    service = SubscriptionService(db=mock_db)
    inst_id = uuid.uuid4()

    # Starter plan: automations.enabled is False
    starter_plan = _create_mock_plan(
        PlatformPlanCode.STARTER.value,
        "Free Starter",
        Decimal("0.00"),
        {"automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), False)},
    )
    sub = PlatformSubscription(
        id=uuid.uuid4(),
        institution_id=inst_id,
        plan_id=starter_plan.id,
        status=PlatformSubscriptionStatus.ACTIVE,
        billing_cycle="MONTHLY",
        plan=starter_plan,
    )

    service.repo.get_subscription_by_institution = AsyncMock(return_value=sub)

    # Boolean gate check should raise FeatureNotEntitledException on STARTER
    with pytest.raises(FeatureNotEntitledException) as exc_info:
        await service.check_entitlement(inst_id, "automations.enabled", raise_exception=True)
    assert exc_info.value.error_code == "FEATURE_NOT_ENTITLED"

    # Now upgrade institution to PRO plan with automations.enabled = True
    pro_plan = _create_mock_plan(
        PlatformPlanCode.PRO.value,
        "Creator Pro",
        Decimal("49.00"),
        {"automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True)},
    )
    sub.plan = pro_plan

    is_allowed = await service.check_entitlement(inst_id, "automations.enabled", raise_exception=True)
    assert is_allowed is True


@pytest.mark.asyncio
async def test_check_entitlement_numeric_quota_exceeded(mock_db):
    service = SubscriptionService(db=mock_db)
    inst_id = uuid.uuid4()

    # Starter plan: max 1 published course
    starter_plan = _create_mock_plan(
        PlatformPlanCode.STARTER.value,
        "Free Starter",
        Decimal("0.00"),
        {"courses.max_published": (EntitlementType.NUMERIC, Decimal("1.00"), False)},
    )
    sub = PlatformSubscription(
        id=uuid.uuid4(),
        institution_id=inst_id,
        plan_id=starter_plan.id,
        status=PlatformSubscriptionStatus.ACTIVE,
        billing_cycle="MONTHLY",
        plan=starter_plan,
    )

    service.repo.get_subscription_by_institution = AsyncMock(return_value=sub)

    # Mock DB count for courses returning 1 (already published 1 course)
    mock_db.scalar = AsyncMock(return_value=1)

    # Trying to publish a 2nd course (1 used + 1 requested = 2 > quota 1)
    with pytest.raises(EntitlementLimitExceededException) as exc_info:
        await service.check_entitlement(
            inst_id, "courses.max_published", requested_quantity=Decimal("1.00"), raise_exception=True
        )
    assert exc_info.value.error_code == "ENTITLEMENT_LIMIT_EXCEEDED"


@pytest.mark.asyncio
async def test_check_entitlement_unlimited_on_scale_plan(mock_db):
    service = SubscriptionService(db=mock_db)
    inst_id = uuid.uuid4()

    # Scale plan: unlimited (-1.00) courses
    scale_plan = _create_mock_plan(
        PlatformPlanCode.SCALE.value,
        "Academy Scale",
        Decimal("199.00"),
        {"courses.max_published": (EntitlementType.NUMERIC, Decimal("-1.00"), False)},
    )
    sub = PlatformSubscription(
        id=uuid.uuid4(),
        institution_id=inst_id,
        plan_id=scale_plan.id,
        status=PlatformSubscriptionStatus.ACTIVE,
        billing_cycle="YEARLY",
        plan=scale_plan,
    )

    service.repo.get_subscription_by_institution = AsyncMock(return_value=sub)

    # 15 courses already created, requesting 1 more -> should pass cleanly because quota == -1
    is_allowed = await service.check_entitlement(
        inst_id, "courses.max_published", requested_quantity=Decimal("1.00"), raise_exception=True
    )
    assert is_allowed is True


@pytest.mark.asyncio
async def test_checkout_subscription_upgrade(mock_db):
    service = SubscriptionService(db=mock_db)
    inst_id = uuid.uuid4()
    user_id = uuid.uuid4()

    pro_plan = _create_mock_plan(
        PlatformPlanCode.PRO.value,
        "Creator Pro",
        Decimal("49.00"),
        {"automations.enabled": (EntitlementType.BOOLEAN, Decimal("0.00"), True)},
    )

    service.repo.get_plan_by_code = AsyncMock(return_value=pro_plan)

    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    new_sub = PlatformSubscription(
        id=uuid.uuid4(),
        institution_id=inst_id,
        plan_id=pro_plan.id,
        status=PlatformSubscriptionStatus.ACTIVE,
        billing_cycle="MONTHLY",
        current_period_start=now,
        cancel_at_period_end=False,
        provider="MOCK",
        plan=pro_plan,
    )
    service.repo.create_or_update_subscription = AsyncMock(return_value=new_sub)
    service.repo.get_subscription_by_institution = AsyncMock(return_value=new_sub)

    req = SubscriptionCheckoutRequest(
        plan_code="PRO",
        billing_cycle="MONTHLY",
        provider="MOCK",
    )

    res = await service.checkout_subscription(inst_id, user_id, req)
    assert res.status == "ACTIVE"
    assert "Creator Pro" in res.message
    assert res.subscription.plan.code == "PRO"
