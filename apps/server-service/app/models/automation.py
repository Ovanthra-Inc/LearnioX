import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship

from app.database.base import Base


class InstitutionAutomation(Base):
    """
    Persistent configuration for an institution's automated operational workflows.
    """
    __tablename__ = "institution_automations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(
        UUID(as_uuid=True),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    automation_id = Column(String(100), nullable=False, index=True)
    is_enabled = Column(Boolean, default=False, nullable=False)
    autonomy_level = Column(String(30), default="LEVEL_3_POLICY_BOUNDED", nullable=False)
    config = Column(JSONB, default=dict, nullable=False)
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

    institution = relationship("Institution")


class AutomationExecutionLog(Base):
    """
    Forensic execution audit trail for every automation trigger and action taken.
    """
    __tablename__ = "automation_execution_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(
        UUID(as_uuid=True),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    automation_id = Column(String(100), nullable=False, index=True)
    trigger_type = Column(String(50), default="EVENT", nullable=False)
    status = Column(String(30), default="SUCCESS", nullable=False, index=True)  # SUCCESS, FAILED, PENDING_APPROVAL
    action_taken = Column(String(255), nullable=False)
    records_affected = Column(Integer, default=0, nullable=False)
    details = Column(JSONB, default=dict, nullable=False)
    duration_ms = Column(Integer, default=0, nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    institution = relationship("Institution")
