import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship

from app.database.base import Base


class AnalyticsEvent(Base):
    """
    Authoritative, multi-tenant product analytics event store.
    Captures user journeys, conversion funnels, retention touchpoints, and learning outcomes.
    """
    __tablename__ = "analytics_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(
        UUID(as_uuid=True),
        ForeignKey("institutions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    anonymous_id = Column(String(100), nullable=True, index=True)
    session_id = Column(String(100), nullable=True, index=True)
    event_name = Column(String(100), nullable=False, index=True)
    event_type = Column(String(50), default="TRACK", nullable=False)
    properties = Column(JSONB, default=dict, nullable=False)
    context = Column(JSONB, default=dict, nullable=False)
    idempotency_key = Column(String(128), unique=True, nullable=True, index=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    tenant = relationship("Institution")
    user = relationship("User")

    __table_args__ = (
        Index("ix_analytics_events_tenant_event_time", "tenant_id", "event_name", "created_at"),
        Index("ix_analytics_events_user_time", "user_id", "created_at"),
        Index("ix_analytics_events_anon_time", "anonymous_id", "created_at"),
    )


class Experiment(Base):
    """
    A/B and Multivariate Experiment registry for data-driven product optimization.
    """
    __tablename__ = "experiments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    key = Column(String(100), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(30), default="ACTIVE", nullable=False, index=True)  # DRAFT, ACTIVE, PAUSED, CONCLUDED
    traffic_percentage = Column(Integer, default=100, nullable=False)  # 0 to 100
    target_metric = Column(String(100), nullable=False)
    variants = Column(JSONB, default=list, nullable=False)  # list of {"id": "...", "weight": 50, "payload": {...}}
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class ExperimentExposure(Base):
    """
    Audit log of user assignments and impressions in active experiments.
    """
    __tablename__ = "experiment_exposures"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    experiment_id = Column(
        UUID(as_uuid=True),
        ForeignKey("experiments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    anonymous_id = Column(String(100), nullable=True, index=True)
    tenant_id = Column(
        UUID(as_uuid=True),
        ForeignKey("institutions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    variant_id = Column(String(50), nullable=False)
    exposed_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    experiment = relationship("Experiment")

    __table_args__ = (
        Index("ix_experiment_exposures_exp_user", "experiment_id", "user_id"),
        Index("ix_experiment_exposures_exp_anon", "experiment_id", "anonymous_id"),
    )
