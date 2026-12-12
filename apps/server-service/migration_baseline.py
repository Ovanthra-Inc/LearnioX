"""Frozen PostgreSQL bootstrap shared by the first two Alembic revisions."""
from pathlib import Path

import sqlalchemy as sa


def statements():
    sql = Path(__file__).with_name("alembic").joinpath("baseline.sql").read_text()
    for block in sql.split("-- table: ")[1:]:
        table, ddl = block.split("\n", 1)
        yield table, ddl.strip()


def create_missing(bind):
    if bind.dialect.name != "postgresql":
        # Retain the legacy development database path.
        from app.database.base import Base
        Base.metadata.create_all(bind)
        return

    # Take one snapshot before issuing DDL so indexes and deferred constraints
    # run only for the tables created by this invocation.
    existing = set(sa.inspect(bind).get_table_names())
    for table, ddl in statements():
        if table not in existing:
            bind.exec_driver_sql(ddl)


def drop_baseline(bind):
    names = {name for name, ddl in statements() if ddl.startswith("CREATE TABLE")}
    existing = names.intersection(sa.inspect(bind).get_table_names())
    metadata = sa.MetaData()
    metadata.reflect(bind, only=sorted(existing), resolve_fks=False)
    metadata.drop_all(bind)
