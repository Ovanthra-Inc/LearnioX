"""Initial live-service schema (idempotent for existing deployments).

Revision ID: 0001_initial_live_schema
Revises:
Create Date: 2026-12-02
"""
from pathlib import Path
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_live_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LIVE_TABLES = [
    "classroom_whiteboard_snapshots",
    "classroom_qna_questions",
    "classroom_poll_responses",
    "classroom_poll_options",
    "classroom_polls",
    "classroom_chat_messages",
    "attendance_records",
    "classroom_participants",
    "meeting_sessions",
    "live_classrooms",
]


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        existing = set(sa.inspect(bind).get_table_names())
        sql = Path(__file__).parents[1].joinpath("baseline.sql").read_text()
        for block in sql.split("-- table: ")[1:]:
            table, ddl = block.split("\n", 1)
            if table not in existing:
                bind.exec_driver_sql(ddl.strip())
        return

    from app.database.base import Base
    import app.models  # noqa: F401 - register all 10 live-service tables

    Base.metadata.create_all(bind, checkfirst=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for table_name in LIVE_TABLES:
        if inspector.has_table(table_name):
            op.drop_table(table_name)
