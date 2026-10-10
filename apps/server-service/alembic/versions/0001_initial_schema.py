"""initial_schema

Revision ID: 0001_initial_schema
Revises: 
Create Date: 2026-10-09

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0001_initial_schema'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"

    # 1. Enable PostgreSQL extensions
    if is_postgres:
        op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm;")

    # 2. Synchronize all registered declarative SQLAlchemy models
    from app.database.base import Base
    import app.models  # Registers all models on Base.metadata
    Base.metadata.create_all(bind)

    # 3. Create full-text search, trigram, and composite performance indexes on PostgreSQL
    if is_postgres:
        op.execute("CREATE INDEX IF NOT EXISTS idx_courses_search_vector ON courses USING GIN(search_vector);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_institutions_search_vector ON institutions USING GIN(search_vector);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_courses_title_trgm ON courses USING GIN(title gin_trgm_ops);")

        # Composite performance indexes
        op.execute("CREATE INDEX IF NOT EXISTS idx_enrollments_user_status ON enrollments(user_id, status);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_lesson_progress_user_lesson ON lesson_progress(user_id, lesson_id);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_courses_institution_status ON courses(institution_id, status);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_course_purchases_user_course ON course_purchases(user_id, course_id);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_lessons_module_status ON lessons(module_id, status);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_quiz ON quiz_attempts(user_id, quiz_id);")
        op.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency ON payments(idempotency_key) WHERE idempotency_key IS NOT NULL;")
        op.execute("CREATE INDEX IF NOT EXISTS idx_community_messages_channel_created ON community_messages(channel_id, created_at);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_community_channel_members_user ON community_channel_members(user_id);")
        op.execute("CREATE INDEX IF NOT EXISTS idx_community_reactions_message ON community_reactions(message_id);")


def downgrade() -> None:
    from app.database.base import Base
    import app.models
    bind = op.get_bind()
    Base.metadata.drop_all(bind)
