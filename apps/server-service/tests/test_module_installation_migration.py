import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations


def test_module_installation_migration_is_idempotent_on_sqlite():
    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0003_institution_module_installations.py"
    )
    spec = importlib.util.spec_from_file_location("module_installation_migration", migration_path)
    migration = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(migration)

    engine = sa.create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(sa.text("CREATE TABLE institutions (id CHAR(32) PRIMARY KEY)"))
        connection.execute(sa.text("CREATE TABLE users (id CHAR(32) PRIMARY KEY)"))
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            migration.upgrade()
            migration.upgrade()

        inspector = sa.inspect(connection)
        assert inspector.has_table("institution_module_installations")
        columns = {column["name"] for column in inspector.get_columns("institution_module_installations")}
        assert {"institution_id", "module_id", "is_enabled", "enabled_at", "settings_json"} <= columns
        assert "uq_tenant_module_installation" in {
            constraint["name"] for constraint in inspector.get_unique_constraints("institution_module_installations")
        }
    engine.dispose()
