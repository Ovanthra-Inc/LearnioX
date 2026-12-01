"""Add tenant-scoped module installation state.

Revision ID: 0003_institution_module_installations
Revises: 0002_subscriptions_automations_analytics
Create Date: 2026-10-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_institution_module_installations"
down_revision: Union[str, None] = "0002_subscriptions_automations_analytics"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The previous revisions call Base.metadata.create_all(), so a fresh
    # upgrade may already have created this table through model registration.
    if not sa.inspect(op.get_bind()).has_table("institution_module_installations"):
        op.create_table(
            "institution_module_installations",
            sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
            sa.Column("institution_id", sa.Uuid(as_uuid=True), nullable=False),
            sa.Column("module_id", sa.String(length=120), nullable=False),
            sa.Column("version", sa.String(length=40), nullable=False),
            sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("enabled_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("settings_json", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
            sa.Column("installed_by", sa.Uuid(as_uuid=True), nullable=True),
            sa.Column("updated_by", sa.Uuid(as_uuid=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["installed_by"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("institution_id", "module_id", name="uq_tenant_module_installation"),
        )
        op.create_index(
            "ix_institution_module_installations_institution_id",
            "institution_module_installations",
            ["institution_id"],
        )
        op.create_index(
            "idx_tenant_modules_enabled",
            "institution_module_installations",
            ["institution_id", "is_enabled"],
        )


def downgrade() -> None:
    op.drop_index("idx_tenant_modules_enabled", table_name="institution_module_installations")
    op.drop_index(
        "ix_institution_module_installations_institution_id",
        table_name="institution_module_installations",
    )
    op.drop_table("institution_module_installations")
