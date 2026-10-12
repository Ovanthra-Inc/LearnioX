import enum
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database.base import Base, TimestampMixin


class PlatformPlanCode(str, enum.Enum):
    STARTER = "STARTER"
    PRO = "PRO"
    SCALE = "SCALE"
    ENTERPRISE = "ENTERPRISE"


class EntitlementType(str, enum.Enum):
    BOOLEAN = "BOOLEAN"
    NUMERIC = "NUMERIC"


class PlatformSubscriptionStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    TRIALING = "TRIALING"
    PAST_DUE = "PAST_DUE"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class PlatformPlan(Base, TimestampMixin):
    """Platform-level subscription plans available to Creators & Institutions."""
    __tablename__ = "platform_plans"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    monthly_price = Column(Numeric(10, 2), default=Decimal("0.00"), nullable=False)
    yearly_price = Column(Numeric(10, 2), default=Decimal("0.00"), nullable=False)
    transaction_fee_percent = Column(Numeric(5, 2), default=Decimal("0.00"), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)

    entitlements = relationship("PlanEntitlement", back_populates="plan", cascade="all, delete-orphan", lazy="selectin")
    subscriptions = relationship("PlatformSubscription", back_populates="plan")


class PlanEntitlement(Base, TimestampMixin):
    """Specific numerical quotas or boolean gates attached to a PlatformPlan."""
    __tablename__ = "plan_entitlements"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    plan_id = Column(UUID(as_uuid=True), ForeignKey("platform_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    feature_key = Column(String(100), nullable=False, index=True)
    value_type = Column(Enum(EntitlementType, native_enum=False), default=EntitlementType.BOOLEAN, nullable=False)
    # numeric_quota: -1 represents unlimited, 0 represents none, >0 represents capped amount
    numeric_quota = Column(Numeric(20, 2), default=Decimal("0.00"), nullable=False)
    boolean_flag = Column(Boolean, default=False, nullable=False)

    plan = relationship("PlatformPlan", back_populates="entitlements")

    __table_args__ = (
        Index("idx_plan_entitlements_plan_feature", "plan_id", "feature_key", unique=True),
    )


class PlatformSubscription(Base, TimestampMixin):
    """Current active platform subscription for an Institution workspace."""
    __tablename__ = "platform_subscriptions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(UUID(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    plan_id = Column(UUID(as_uuid=True), ForeignKey("platform_plans.id", ondelete="RESTRICT"), nullable=False, index=True)
    status = Column(Enum(PlatformSubscriptionStatus, native_enum=False), default=PlatformSubscriptionStatus.ACTIVE, nullable=False)
    billing_cycle = Column(String(20), default="MONTHLY", nullable=False)  # MONTHLY | YEARLY
    current_period_start = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    current_period_end = Column(DateTime(timezone=True), nullable=True)
    cancel_at_period_end = Column(Boolean, default=False, nullable=False)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
    
    provider = Column(String(50), default="MOCK", nullable=False)  # MOCK | STRIPE | RAZORPAY
    provider_subscription_id = Column(String(255), nullable=True, index=True)
    provider_customer_id = Column(String(255), nullable=True, index=True)

    institution = relationship("Institution")
    plan = relationship("PlatformPlan", back_populates="subscriptions", lazy="selectin")


class TenantUsageLedger(Base):
    """Auditable usage ledger tracking consumption of metered capabilities."""
    __tablename__ = "tenant_usage_ledger"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(UUID(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True)
    metric_key = Column(String(100), nullable=False, index=True)  # e.g. ai_assessment_credits, whisper_minutes, storage_bytes
    quantity = Column(Numeric(20, 2), nullable=False)
    billing_period = Column(String(20), nullable=False, index=True)  # e.g. '2026-10'
    idempotency_key = Column(String(255), nullable=True, index=True)
    recorded_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    metadata_json = Column(Text, nullable=True)

    __table_args__ = (
        Index("idx_usage_tenant_period_metric", "institution_id", "billing_period", "metric_key"),
    )
