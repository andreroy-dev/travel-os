"""notification links, per-trip notification prefs, quiet hours, find-by, units, appearance

Revision ID: a1b5c9d3e7f2
Revises: d1f5a7c3e9b2
"""

import sqlalchemy as sa
from alembic import op

revision = "a1b5c9d3e7f2"
down_revision = "d1f5a7c3e9b2"
branch_labels = None
depends_on = None

TRUE = sa.true()


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("username_visibility", sa.String(12), nullable=False, server_default="everyone"))
    with op.batch_alter_table("user_preferences") as batch:
        batch.add_column(sa.Column("quiet_start", sa.String(5)))
        batch.add_column(sa.Column("quiet_end", sa.String(5)))
        batch.add_column(sa.Column("distance_unit", sa.String(2), nullable=False, server_default="km"))
        batch.add_column(sa.Column("appearance", sa.String(5), nullable=False, server_default="auto"))
    with op.batch_alter_table("notifications") as batch:
        batch.add_column(sa.Column("travel_space_id", sa.Uuid()))
        batch.create_foreign_key("fk_notifications_space", "travel_spaces", ["travel_space_id"], ["id"], ondelete="CASCADE")
        batch.create_index("ix_notifications_travel_space_id", ["travel_space_id"])
    op.create_table(
        "space_notification_prefs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("travel_space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("suggestions", sa.Boolean(), nullable=False, server_default=TRUE),
        sa.Column("votes", sa.Boolean(), nullable=False, server_default=TRUE),
        sa.Column("decisions", sa.Boolean(), nullable=False, server_default=TRUE),
        sa.Column("not_booked", sa.Boolean(), nullable=False, server_default=TRUE),
        sa.Column("deadlines", sa.Boolean(), nullable=False, server_default=TRUE),
        sa.UniqueConstraint("user_id", "travel_space_id", name="uq_space_notification_pref"),
    )
    op.create_index("ix_space_notification_prefs_user_id", "space_notification_prefs", ["user_id"])
    op.create_index("ix_space_notification_prefs_travel_space_id", "space_notification_prefs", ["travel_space_id"])


def downgrade() -> None:
    op.drop_table("space_notification_prefs")
    with op.batch_alter_table("notifications") as batch:
        batch.drop_index("ix_notifications_travel_space_id")
        batch.drop_constraint("fk_notifications_space", type_="foreignkey")
        batch.drop_column("travel_space_id")
    with op.batch_alter_table("user_preferences") as batch:
        for col in ("appearance", "distance_unit", "quiet_end", "quiet_start"):
            batch.drop_column(col)
    with op.batch_alter_table("users") as batch:
        batch.drop_column("username_visibility")
