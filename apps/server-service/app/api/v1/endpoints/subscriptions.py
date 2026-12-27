from typing import Annotated, List
from uuid import UUID
from fastapi import APIRouter, Depends, Path, status

from app.api.deps import (
    get_current_active_user,
    get_subscription_service,
    require_permission,
)
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.subscription import (
    PlatformPlanResponse,
    PlatformSubscriptionResponse,
    RecordUsageRequest,
    SubscriptionCancelRequest,
    SubscriptionCheckoutRequest,
    SubscriptionCheckoutResponse,
    SubscriptionPaymentVerificationRequest,
    TenantSubscriptionOverviewResponse,
)
from app.services.subscription_service import SubscriptionService

router = APIRouter(tags=["Platform Subscriptions & Entitlements"])

CurrentUserDep = Annotated[User, Depends(get_current_active_user)]
SubscriptionServiceDep = Annotated[SubscriptionService, Depends(get_subscription_service)]
InstitutionSettingsPermissionDep = Annotated[bool, Depends(require_permission("institution.settings"))]


@router.get(
    "/plans",
    summary="List Public Platform Subscription Plans",
    response_model=APIResponse[List[PlatformPlanResponse]],
)
async def list_platform_plans(
    service: SubscriptionService = Depends(get_subscription_service),
):
    """
    Returns public catalog of available platform subscription tiers
    (Starter, Creator Pro, Academy Scale, Enterprise Custom) along with
    their full entitlement specs, quotas, and pricing.
    """
    plans = await service.list_public_plans()
    return APIResponse.ok(data=plans, message="Platform plans retrieved successfully")


@router.get(
    "/institutions/{institution_id}/subscription",
    summary="Get Institution Subscription & Usage Overview",
    response_model=APIResponse[TenantSubscriptionOverviewResponse],
)
async def get_institution_subscription(
    institution_id: UUID,
    service: SubscriptionService = Depends(get_subscription_service),
    _: bool = Depends(require_permission("institution.settings")),
):
    """
    Retrieves the current active platform subscription, tier quotas,
    consumed resources, remaining allowances, and boolean feature flags
    for the specified institution.
    """
    overview = await service.get_subscription_overview(institution_id)
    return APIResponse.ok(data=overview, message="Institution subscription overview retrieved")


@router.post(
    "/institutions/{institution_id}/subscription/checkout",
    summary="Upgrade or Change Platform Subscription Plan",
    response_model=APIResponse[SubscriptionCheckoutResponse],
)
async def checkout_subscription(
    institution_id: UUID,
    payload: SubscriptionCheckoutRequest,
    current_user: User = Depends(get_current_active_user),
    service: SubscriptionService = Depends(get_subscription_service),
    _: bool = Depends(require_permission("institution.settings")),
):
    """
    Initiates plan upgrade or renewal. Supports immediate activation
    in MOCK mode, or checkout session creation for payment gateways.
    """
    result = await service.checkout_subscription(
        institution_id=institution_id,
        user_id=current_user.id,
        request=payload,
    )
    return APIResponse.ok(data=result, message=result.message)


@router.post(
    "/institutions/{institution_id}/subscription/payments/{payment_id}/verifications",
    summary="Verify Subscription Payment and Activate Plan",
    response_model=APIResponse[SubscriptionCheckoutResponse],
)
async def verify_subscription_payment(
    institution_id: Annotated[UUID, Path()],
    payment_id: Annotated[UUID, Path()],
    payload: SubscriptionPaymentVerificationRequest,
    current_user: CurrentUserDep,
    service: SubscriptionServiceDep,
    _: InstitutionSettingsPermissionDep,
):
    result = await service.verify_subscription_payment(
        institution_id=institution_id,
        user_id=current_user.id,
        payment_id=payment_id,
        payload=payload,
    )
    return APIResponse.ok(data=result, message=result.message)


@router.post(
    "/institutions/{institution_id}/subscription/cancel",
    summary="Cancel Institution Platform Subscription",
    response_model=APIResponse[PlatformSubscriptionResponse],
)
async def cancel_subscription(
    institution_id: UUID,
    payload: SubscriptionCancelRequest,
    service: SubscriptionService = Depends(get_subscription_service),
    _: bool = Depends(require_permission("institution.settings")),
):
    """
    Schedules cancellation at the end of the current billing period or cancels immediately.
    """
    result = await service.cancel_subscription(institution_id, payload)
    return APIResponse.ok(data=result, message="Subscription cancellation requested")


@router.post(
    "/institutions/{institution_id}/subscription/usage",
    summary="Record Metered Usage Event in Ledger",
    response_model=APIResponse[dict],
)
async def record_usage(
    institution_id: UUID,
    payload: RecordUsageRequest,
    service: SubscriptionService = Depends(get_subscription_service),
    _: bool = Depends(require_permission("institution.settings")),
):
    """
    Records consumption of a metered capability (e.g. AI assessment generations,
    Whisper audio transcription minutes) into the auditable tenant usage ledger.
    """
    entry = await service.record_usage(
        institution_id=institution_id,
        metric_key=payload.metric_key,
        quantity=payload.quantity,
        idempotency_key=payload.idempotency_key,
    )
    return APIResponse.ok(
        data={"id": str(entry.id), "metric_key": entry.metric_key, "quantity": float(entry.quantity)},
        message="Usage recorded successfully",
    )
