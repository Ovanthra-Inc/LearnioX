"""Keep the 0004 names for equivalent automation and analytics indexes."""
from alembic import op
from sqlalchemy import text

revision = "0006_consolidate_indexes"
down_revision = "0005_query_indexes_and_gin"


def upgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    # Verify the replacement definitions before removing older copies.
    for old, new in (
        ("idx_institution_automations_inst_active", "idx_institution_automations_inst_enabled"),
        ("idx_analytics_events_inst_type_created", "idx_analytics_events_tenant_name_created"),
    ):
        connection = op.get_bind()
        equivalent = connection.scalar(text("""
            SELECT a.indrelid = b.indrelid AND b.indisvalid
              AND split_part(pg_get_indexdef(a.indexrelid), ' USING ', 2)
                = split_part(pg_get_indexdef(b.indexrelid), ' USING ', 2)
            FROM pg_index a, pg_index b
            WHERE a.indexrelid = to_regclass(:old)
              AND b.indexrelid = to_regclass(:new)
        """), {"old": old, "new": new})
        if equivalent:
            op.drop_index(old)


def downgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute("CREATE INDEX IF NOT EXISTS idx_institution_automations_inst_active "
               "ON institution_automations(institution_id, is_enabled)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_inst_type_created "
               "ON analytics_events(tenant_id, event_name, created_at)")
