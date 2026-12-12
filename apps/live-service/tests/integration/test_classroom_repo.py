import os
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine


INTEGRATION_DB_URL = os.getenv("INTEGRATION_DATABASE_URL")


@pytest.mark.integration
@pytest.mark.asyncio
@pytest.mark.skipif(
    not INTEGRATION_DB_URL,
    reason="INTEGRATION_DATABASE_URL not set; PostgreSQL 16 integration tests run in CI.",
)
async def test_live_postgres_classroom_tables_exist():
    engine = create_async_engine(INTEGRATION_DB_URL)
    try:
        async with engine.connect() as conn:
            res = await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'public'"
                )
            )
            tables = {row[0] for row in res.fetchall()}
            assert {
                "live_classrooms", "meeting_sessions", "classroom_participants",
                "attendance_records", "classroom_chat_messages", "classroom_polls",
                "classroom_poll_options", "classroom_poll_responses",
                "classroom_qna_questions", "classroom_whiteboard_snapshots",
            } <= tables
    finally:
        await engine.dispose()
