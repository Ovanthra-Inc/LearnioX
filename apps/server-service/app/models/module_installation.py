import uuid

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, JSON, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database.base import Base, TimestampMixin


class InstitutionModuleInstallation(Base, TimestampMixin):
    """Tenant-scoped module activation and non-secret configuration."""

    __tablename__ = "institution_module_installations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(
        UUID(as_uuid=True),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    module_id = Column(String(120), nullable=False)
    version = Column(String(40), nullable=False)
    is_enabled = Column(Boolean, default=True, nullable=False)
    enabled_at = Column(DateTime(timezone=True), nullable=True)
    settings_json = Column(JSON, default=dict, nullable=False)
    installed_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    institution = relationship("Institution")
    installer = relationship("User", foreign_keys=[installed_by])
    updater = relationship("User", foreign_keys=[updated_by])

    __table_args__ = (
        UniqueConstraint("institution_id", "module_id", name="uq_tenant_module_installation"),
        Index("idx_tenant_modules_enabled", "institution_id", "is_enabled"),
    )
