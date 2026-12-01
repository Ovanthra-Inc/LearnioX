"""Fix automation and analytics indexes with CONCURRENTLY.

Revision ID: 0004_fix_indexes_and_constraints
Revises: 0003_institution_module_installations
Create Date: 2026-12-02
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0004_fix_indexes_and_constraints"
down_revision: Union[str, None] = "0003_institution_module_installations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    with op.get_context().autocommit_block():
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_institution_automations_inst_enabled "
            "ON institution_automations(institution_id, is_enabled);"
        )
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_analytics_events_tenant_name_created "
            "ON analytics_events(tenant_id, event_name, created_at);"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    with op.get_context().autocommit_block():
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_analytics_events_tenant_name_created;")
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_institution_automations_inst_enabled;")
