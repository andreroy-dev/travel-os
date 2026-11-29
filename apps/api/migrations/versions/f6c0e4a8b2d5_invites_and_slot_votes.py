"""trip invites, slots, options and votes

Revision ID: f6c0e4a8b2d5
Revises: e5b9d3f7a1c4
"""

import sqlalchemy as sa
from alembic import op

revision = "f6c0e4a8b2d5"
down_revision = "e5b9d3f7a1c4"
branch_labels = None
depends_on = None

NOW = sa.func.now()


def upgrade() -> None:
    op.create_table(
        "trip_invites",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("travel_space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token", sa.String(64), nullable=False),
        sa.Column("role", sa.String(32), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
    )
    op.create_index("ix_trip_invites_travel_space_id", "trip_invites", ["travel_space_id"])
    op.create_index("ix_trip_invites_token", "trip_invites", ["token"], unique=True)

    op.create_table(
        "slots",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("travel_space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("day", sa.Date(), nullable=True),
        sa.Column("deadline", sa.Date(), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("decided_option_id", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("booking_id", sa.Uuid(), sa.ForeignKey("bookings.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
    )
    op.create_index("ix_slots_travel_space_id", "slots", ["travel_space_id"])

    op.create_table(
        "slot_options",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slot_id", sa.Uuid(), sa.ForeignKey("slots.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("estimated_cost", sa.Numeric(12, 2), nullable=True),
        sa.Column("currency", sa.String(3), nullable=True),
        sa.Column("suggested_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
    )
    op.create_index("ix_slot_options_slot_id", "slot_options", ["slot_id"])

    op.create_table(
        "slot_votes",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slot_id", sa.Uuid(), sa.ForeignKey("slots.id", ondelete="CASCADE"), nullable=False),
        sa.Column("option_id", sa.Uuid(), sa.ForeignKey("slot_options.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.UniqueConstraint("slot_id", "user_id", name="uq_slot_vote"),
    )
    op.create_index("ix_slot_votes_slot_id", "slot_votes", ["slot_id"])
    op.create_index("ix_slot_votes_option_id", "slot_votes", ["option_id"])
    op.create_index("ix_slot_votes_user_id", "slot_votes", ["user_id"])


def downgrade() -> None:
    op.drop_table("slot_votes")
    op.drop_table("slot_options")
    op.drop_table("slots")
    op.drop_table("trip_invites")
