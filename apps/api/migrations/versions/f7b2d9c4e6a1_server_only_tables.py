"""restrict direct Data API access: tables are server-only

The app reaches its data through this API, never through Supabase's Data API.
Row level security is on with no policies and the Data API roles hold no table
or sequence privileges. The API connects as the table owner, which row level
security does not restrict.

New tables get no Data API privileges by default, but row level security is not
switched on for them automatically: a migration that creates a table should
also call ENABLE ROW LEVEL SECURITY on it.

Revision ID: f7b2d9c4e6a1
Revises: e5a1c7b3d9f2
"""

from alembic import op

revision = "f7b2d9c4e6a1"
down_revision = "e5a1c7b3d9f2"
branch_labels = None
depends_on = None

ENABLE_RLS = """
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
  END LOOP;
END $$;
"""

# The roles exist on Supabase only; plain Postgres has nothing to revoke.
REVOKE_DATA_API_ROLES = """
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r.rolname);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r.rolname);
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r.rolname);
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r.rolname);
  END LOOP;
END $$;
"""


def upgrade() -> None:
    if op.get_context().dialect.name != "postgresql":
        return
    op.execute("SET LOCAL lock_timeout = '10s'")
    op.execute(ENABLE_RLS)
    op.execute(REVOKE_DATA_API_ROLES)
    op.execute("SET LOCAL lock_timeout = DEFAULT")


def downgrade() -> None:
    # Deliberately leaves the restriction in place: rolling back a schema
    # version must not open the tables. Nothing older depends on open access.
    pass
