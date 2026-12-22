"""Tables are reachable only through this API, never through Supabase's Data API."""

import inspect
import io
from pathlib import Path

import sqlalchemy as sa
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory

REVISION = "f7b2d9c4e6a1"
API_ROOT = Path(__file__).resolve().parents[1]


def _scripts() -> ScriptDirectory:
    config = Config()
    config.set_main_option("script_location", str(API_ROOT / "migrations"))
    return ScriptDirectory.from_config(config)


def _upgrade_sql(dialect: str) -> str:
    out = io.StringIO()
    context = MigrationContext.configure(
        dialect_name=dialect, opts={"as_sql": True, "output_buffer": out}
    )
    with Operations.context(context):
        _scripts().get_revision(REVISION).module.upgrade()
    return out.getvalue()


def test_postgres_upgrade_restricts_every_table_and_new_ones():
    sql = _upgrade_sql("postgresql")
    assert "ENABLE ROW LEVEL SECURITY" in sql
    assert "'anon', 'authenticated'" in sql
    for kind in ("TABLES", "SEQUENCES"):
        assert f"REVOKE ALL ON ALL {kind} IN SCHEMA public" in sql
        assert f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON {kind}" in sql


def test_upgrade_does_nothing_on_sqlite():
    engine = sa.create_engine("sqlite://")
    seen: list[str] = []
    sa.event.listen(engine, "before_cursor_execute", lambda *a: seen.append(a[2]))
    with engine.connect() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            _scripts().get_revision(REVISION).module.upgrade()
    assert seen == []


def test_single_migration_head():
    assert len(_scripts().get_heads()) == 1


def test_later_migrations_that_create_tables_enable_row_level_security():
    for script in _scripts().iterate_revisions("heads", REVISION):
        source = inspect.getsource(script.module)
        if "create_table(" in source:
            assert "ENABLE ROW LEVEL SECURITY" in source.upper(), (
                f"{script.revision} creates a table without enabling row level security"
            )
