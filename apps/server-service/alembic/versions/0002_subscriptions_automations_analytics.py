"""subscriptions_automations_analytics

Revision ID: 0002_subscriptions_automations_analytics
Revises: 0001_initial_schema
Create Date: 2026-10-13

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0002_subscriptions_automations_analytics"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"

    # 1. Synchronize all recently registered declarative SQLAlchemy models
    from app.database.base import Base
    import app.models  # Registers all models on Base.metadata
    Base.metadata.create_all(bind)

    # 2. Add performance indexes for subscriptions, automations, and product analytics
    # Preserve existing revision identifiers while accommodating IDs longer than 32.
    if is_postgres:
        op.execute("ALTER TABLE alembic_version ALTER COLUMN version_num TYPE text")

    if is_postgres:
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_platform_subscriptions_inst_status "
            "ON platform_subscriptions(institution_id, status);"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_institution_automations_inst_active "
            "ON institution_automations(institution_id, is_enabled);"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_analytics_events_inst_type_created "
            "ON analytics_events(tenant_id, event_name, created_at);"
        )
        op.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_experiment_exposures_exp_user "
            "ON experiment_exposures(experiment_id, user_id);"
        )


def downgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"

    if is_postgres:
        op.execute("DROP INDEX IF EXISTS idx_experiment_exposures_exp_user;")
        op.execute("DROP INDEX IF EXISTS idx_experiments_inst_status;")
        op.execute("DROP INDEX IF EXISTS idx_analytics_events_inst_type_created;")
        op.execute("DROP INDEX IF EXISTS idx_institution_automations_inst_active;")
        op.execute("DROP INDEX IF EXISTS idx_platform_subscriptions_inst_status;")
