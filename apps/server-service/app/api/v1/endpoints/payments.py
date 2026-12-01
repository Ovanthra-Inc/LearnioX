import hashlib
import hmac
import json
from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Header, Query, Request, status
from pydantic import BaseModel

from app.api.deps import (
    get_current_active_user,
    get_payment_service,
    require_module_enabled,
    require_permission,
)
from app.core.config import settings
from app.core.exceptions import ForbiddenException, NotFoundException
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.payment import (
    PaymentOrderResponse,
    PaymentRequest,
    PaymentResponse,
    PaymentStatisticsResponse,
    PurchaseCourseRequest,
)
from app.services.payment_service import PaymentService

class DirectCoursePurchaseRequest(BaseModel):
    course_id: UUID
    provider: Optional[str] = "MOCK"
    currency: Optional[str] = "USD"
    coupon_code: Optional[str] = None

router = APIRouter(tags=["Payment Provider & History"])


@router.post(
    "/payments/create",
    summary="Create Mock Payment Session",
    response_model=APIResponse[PaymentResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_payment_session(
    body: PaymentRequest,
    _module_enabled: bool = Depends(require_module_enabled("commerce.education")),
    current_user: User = Depends(get_current_active_user),
    service: PaymentService = Depends(get_payment_service),
):
    result = await service.create_payment_session(payload=body, user_id=current_user.id)
    return APIResponse.ok(data=result, message="Payment session created successfully")


@router.post(
    "/payments/webhook",
    summary="Payment Provider Webhook Callback",
    response_model=APIResponse[dict],
)
async def payment_webhook(
    request: Request,
    x_webhook_signature: str = Header(
        default="",
        alias="X-Webhook-Signature",
        description="HMAC-SHA256 hex signature of the raw request body using WEBHOOK_SECRET",
    ),
    service: PaymentService = Depends(get_payment_service),
):
    """
    Processes payment provider webhook callbacks.

    Security: All incoming webhook requests must include a valid HMAC-SHA256
    signature in the `X-Webhook-Signature` header. The signature is computed
    over the raw request body using the `WEBHOOK_SECRET` shared secret.

    In development mode, signature verification is skipped for local testing.
    """
    raw_body = await request.body()

    # CRIT-05: Verify signature in production (skip in dev for ease of testing)
    if settings.is_production:
        if not x_webhook_signature:
            raise ForbiddenException(
                message="Missing webhook signature header X-Webhook-Signature",
                error_code="MISSING_WEBHOOK_SIGNATURE",
            )
        if not settings.verify_webhook_signature(raw_body, x_webhook_signature):
            raise ForbiddenException(
                message="Invalid webhook signature — request rejected",
                error_code="INVALID_WEBHOOK_SIGNATURE",
            )

    # CRIT-05: Actually process the webhook event (was previously a no-op)
    try:
        event = json.loads(raw_body)
    except (json.JSONDecodeError, ValueError):
        raise ForbiddenException(
            message="Invalid webhook payload — must be valid JSON",
            error_code="INVALID_WEBHOOK_PAYLOAD",
        )

    event_type = event.get("type", "")
    payment_id = event.get("payment_id")

    if event_type == "payment.success" and payment_id:
        await service.repo.confirm_payment(UUID(payment_id))

    elif event_type == "payment.failed" and payment_id:
        await service.repo.fail_payment(UUID(payment_id))

    mode = "production" if settings.is_production else "dev"
    return APIResponse.ok(
        data={"received": True, "event_type": event_type},
        message=f"Webhook processed successfully ({mode})",
    )


@router.get(
    "/payments/history",
    summary="List Payment History (Institution Scoped)",
    response_model=APIResponse[List[PaymentResponse]],
)
async def list_payment_history(
    institution_id: UUID = Query(..., description="Institution ID to scope payment history"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    _: User = Depends(require_permission("payment.view")),
    service: PaymentService = Depends(get_payment_service),
):
    payments, _ = await service.repo.list_all_payments(
        page=page, limit=limit, institution_id=institution_id
    )
    items = [PaymentResponse.model_validate(p) for p in payments]
    return APIResponse.ok(data=items, message="Payment history retrieved")


@router.get(
    "/payments/statistics",
    summary="Get Payment Gateway Statistics (Institution Scoped)",
    response_model=APIResponse[PaymentStatisticsResponse],
)
async def get_payment_statistics(
    institution_id: UUID = Query(..., description="Institution ID to scope payment statistics"),
    _: User = Depends(require_permission("payment.view")),
    service: PaymentService = Depends(get_payment_service),
):
    result = await service.get_payment_statistics(institution_id=institution_id)
    return APIResponse.ok(data=result, message="Payment statistics retrieved")


@router.post(
    "/payments/purchase",
    summary="Initialize Course Purchase / Checkout Order",
    response_model=APIResponse[dict],
    status_code=status.HTTP_200_OK,
)
async def purchase_course_direct(
    body: DirectCoursePurchaseRequest,
    _: bool = Depends(require_module_enabled("commerce.education")),
    current_user: User = Depends(get_current_active_user),
    service: PaymentService = Depends(get_payment_service),
):
    try:
        result = await service.initiate_course_purchase(
            course_id=body.course_id,
            user_id=current_user.id,
            payload=PurchaseCourseRequest(coupon_code=body.coupon_code),
        )
        return APIResponse.ok(data=result.model_dump(), message="Order initiated successfully")
    except NotFoundException:
        raise NotFoundException(
            message=f"Course {body.course_id} not found",
            error_code="COURSE_NOT_FOUND",
        )


@router.get(
    "/payments/{payment_id}",
    summary="Get Payment Record Details",
    response_model=APIResponse[PaymentResponse],
)
async def get_payment_by_id(
    payment_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: PaymentService = Depends(get_payment_service),
):
    payment = await service.repo.get_payment_by_id(payment_id)
    if not payment:
        raise NotFoundException(
            message="Payment record not found",
            error_code="PAYMENT_NOT_FOUND",
        )
    owner_user_id = getattr(payment, "user_id", None)
    if owner_user_id is None:
        try:
            meta = json.loads(getattr(payment, "metadata_json", None) or "{}")
            owner_user_id = meta.get("user_id")
        except (ValueError, TypeError):
            owner_user_id = None

    is_super_admin = getattr(current_user, "role", None) == "SUPER_ADMIN"
    if not is_super_admin and (owner_user_id is None or str(owner_user_id) != str(current_user.id)):
        raise ForbiddenException(
            message="Access denied to this payment record",
            error_code="FORBIDDEN",
        )
    return APIResponse.ok(data=PaymentResponse.model_validate(payment), message="Payment details retrieved")
