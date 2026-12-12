"""PostgreSQL indexes managed explicitly by the server migrations."""
from sqlalchemy import Index, cast
from sqlalchemy.dialects.postgresql import JSONB


def register_indexes(metadata):
    for table, name, columns in (
        ("analytics_events", "idx_analytics_events_tenant_name_created", "tenant_id event_name created_at"),
        ("community_channel_members", "idx_community_channel_members_user", "user_id"),
        ("community_messages", "idx_community_messages_channel_deleted_created", "channel_id is_deleted created_at"),
        ("community_reactions", "idx_community_reactions_message", "message_id"),
        ("course_progress", "idx_course_progress_user_course", "user_id course_id"),
        ("course_purchases", "idx_course_purchases_payment_id", "payment_id"),
        ("enrollments", "idx_enrollments_user_course_status", "user_id course_id status"),
        ("institution_automations", "idx_institution_automations_inst_enabled", "institution_id is_enabled"),
        ("lesson_progress", "idx_lesson_progress_user_lesson", "user_id lesson_id"),
        ("platform_subscriptions", "idx_platform_subscriptions_inst_status", "institution_id status"),
    ):
        Index(name, *(metadata.tables[table].c[col] for col in columns.split()))

    tables = metadata.tables
    for table in ("courses", "institutions"):
        Index(f"idx_{table}_search_vector", tables[table].c.search_vector, postgresql_using="gin")
    Index("idx_courses_title_trgm", tables["courses"].c.title,
          postgresql_using="gin", postgresql_ops={"title": "gin_trgm_ops"})
    Index("idx_community_messages_attachments_gin",
          cast(tables["community_messages"].c.attachments, JSONB), postgresql_using="gin")
    key = tables["payments"].c.idempotency_key
    Index("idx_payments_idempotency", key, unique=True, postgresql_where=key.is_not(None))
    exposures = tables["experiment_exposures"].c
    Index("idx_experiment_exposures_exp_user", exposures.experiment_id, exposures.user_id, unique=True)
