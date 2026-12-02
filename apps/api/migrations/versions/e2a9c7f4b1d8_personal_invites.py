"""personal invite links: who the link is for, and single use

Revision ID: e2a9c7f4b1d8
Revises: d8b4f1c6e3a7
"""

import sqlalchemy as sa
from alembic import op

revision = "e2a9c7f4b1d8"
down_revision = "d8b4f1c6e3a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("trip_invites") as batch:
        batch.add_column(sa.Column("invitee_name", sa.String(80), nullable=True))
        # Links made before this change were shared openly, so they stay open.
        batch.add_column(sa.Column("single_use", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column("used_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("used_by_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            "fk_trip_invites_used_by_id_users", "users", ["used_by_id"], ["id"], ondelete="SET NULL"
        )
    with op.batch_alter_table("trip_invites") as batch:
        batch.alter_column("single_use", server_default=sa.true())


def downgrade() -> None:
    with op.batch_alter_table("trip_invites") as batch:
        batch.drop_constraint("fk_trip_invites_used_by_id_users", type_="foreignkey")
        batch.drop_column("used_by_id")
        batch.drop_column("used_at")
        batch.drop_column("single_use")
        batch.drop_column("invitee_name")
