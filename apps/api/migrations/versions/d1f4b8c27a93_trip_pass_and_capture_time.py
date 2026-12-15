"""trip pass and photo capture time

Revision ID: d1f4b8c27a93
Revises: c9e1a7d35f60
"""

import sqlalchemy as sa
from alembic import op

revision = "d1f4b8c27a93"
down_revision = "c9e1a7d35f60"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("memory_photos") as batch:
        batch.add_column(sa.Column("captured_at", sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        "trip_passes",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("travel_space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bought_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("tier", sa.String(16), nullable=False),
        sa.Column("storage_bytes", sa.BigInteger(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(40), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_trip_passes_travel_space_id", "trip_passes", ["travel_space_id"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_trip_passes_travel_space_id", table_name="trip_passes")
    op.drop_table("trip_passes")
    with op.batch_alter_table("memory_photos") as batch:
        batch.drop_column("captured_at")
