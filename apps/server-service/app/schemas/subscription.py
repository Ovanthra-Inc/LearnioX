from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


class PlanEntitlementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    feature_key: str
    value_type: str
    numeric_quota: Decimal
    boolean_flag: bool


class PlatformPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    description: Optional[str] = None
    monthly_price: Decimal
    yearly_price: Decimal
    currency: str = "USD"
    transaction_fee_percent: Decimal
    is_active: bool
    sort_order: int
    entitlements: List[PlanEntitlementResponse] = []


class PlatformSubscriptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    institution_id: UUID
    plan_id: UUID
    status: str
    billing_cycle: str
    current_period_start: Optional[datetime] = None
    current_period_end: Optional[datetime] = None
    cancel_at_period_end: bool = False
    cancelled_at: Optional[datetime] = None
    provider: str = "MOCK"
    plan: Optional[PlatformPlanResponse] = None


class TenantUsageMetric(BaseModel):
    metric_key: str
    name: str
    used: Decimal
    quota: Decimal  # -1 for unlimited, 0 for none, >0 for cap
    remaining: Decimal
    percentage: float
    unit: str


class TenantSubscriptionOverviewResponse(BaseModel):
    subscription: Optional[PlatformSubscriptionResponse] = None
    plan: PlatformPlanResponse
    metrics: List[TenantUsageMetric] = []
    features: Dict[str, bool] = {}


class SubscriptionCheckoutRequest(BaseModel):
    plan_code: str = Field(..., description="Target plan code: STARTER, PRO, SCALE, ENTERPRISE")
    billing_cycle: str = Field("MONTHLY", description="MONTHLY or YEARLY")
    provider: Optional[str] = Field(None, description="Optional provider override; must match server configuration")
    success_url: Optional[str] = None
    cancel_url: Optional[str] = None


class SubscriptionPaymentVerificationRequest(BaseModel):
    provider_payment_id: str = Field(..., min_length=1)
    provider_order_id: Optional[str] = None
    signature: Optional[str] = None


class SubscriptionCheckoutResponse(BaseModel):
    subscription: Optional[PlatformSubscriptionResponse] = None
    checkout_url: Optional[str] = None
    session_id: Optional[str] = None
    payment_id: Optional[UUID] = None
    order_id: Optional[str] = None
    provider: Optional[str] = None
    key_id: Optional[str] = None
    client_secret: Optional[str] = None
    amount: Optional[Decimal] = None
    currency: Optional[str] = None
    status: str
    message: str


class SubscriptionCancelRequest(BaseModel):
    immediate: bool = Field(False, description="Whether to cancel immediately or at period end")
    reason: Optional[str] = None


class RecordUsageRequest(BaseModel):
    metric_key: str
    quantity: Decimal
    idempotency_key: Optional[str] = None
    metadata_json: Optional[str] = None
