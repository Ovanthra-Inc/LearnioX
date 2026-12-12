"""Add composite/FK indexes and GIN index on community_messages.attachments.

Revision ID: 0005_query_indexes_and_gin
Revises: 0004_fix_indexes_and_constraints
Create Date: 2026-12-02
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0005_query_indexes_and_gin"
down_revision: Union[str, None] = "0004_fix_indexes_and_constraints"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    with op.get_context().autocommit_block():
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_course_purchases_payment_id "
            "ON course_purchases(payment_id);"
        )
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_enrollments_user_course_status "
            "ON enrollments(user_id, course_id, status);"
        )
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_course_progress_user_course "
            "ON course_progress(user_id, course_id);"
        )
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lesson_progress_user_lesson "
            "ON lesson_progress(user_id, lesson_id);"
        )
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_community_messages_channel_deleted_created "
            "ON community_messages(channel_id, is_deleted, created_at);"
        )
        op.execute(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_community_messages_attachments_gin "
            "ON community_messages USING gin ((attachments::jsonb));"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    with op.get_context().autocommit_block():
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_community_messages_attachments_gin;")
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_community_messages_channel_deleted_created;")
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_lesson_progress_user_lesson;")
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_course_progress_user_course;")
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_enrollments_user_course_status;")
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_course_purchases_payment_id;")
