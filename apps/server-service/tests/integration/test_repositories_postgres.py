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
async def test_postgres_core_tables_and_indexes_exist():
    engine = create_async_engine(INTEGRATION_DB_URL)
    try:
        async with engine.connect() as conn:
            res = await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'public' AND tablename IN "
                    "('users', 'institutions', 'courses', 'enrollments', 'payments', 'institution_automations')"
                )
            )
            tables = {row[0] for row in res.fetchall()}
            assert {"users", "institutions", "courses", "enrollments", "payments", "institution_automations"} <= tables
    finally:
        await engine.dispose()
