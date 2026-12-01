"""cancellations and changes from email wait for the traveller; expenses can name a booking

Revision ID: c5f2a9e7d4b1
Revises: b3e8d1f6a2c9
"""

import sqlalchemy as sa
from alembic import op

revision = "c5f2a9e7d4b1"
down_revision = "b3e8d1f6a2c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "booking_reviews",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("booking_id", sa.Uuid(), sa.ForeignKey("bookings.id", ondelete="SET NULL"), nullable=True),
        sa.Column(
            "travel_space_id",
            sa.Uuid(),
            sa.ForeignKey("travel_spaces.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("email_external_id", sa.String(255), nullable=False),
        sa.Column("email_subject", sa.String(500), nullable=False, server_default=""),
        sa.Column("provider", sa.String(160), nullable=False, server_default=""),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("match", sa.String(16), nullable=False),
        sa.Column("proposed", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(16), nullable=False, server_default="open"),
        sa.Column("decided_by", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "email_external_id", name="uq_booking_review_email"),
    )
    op.create_index("ix_booking_reviews_user_id", "booking_reviews", ["user_id"])
    op.create_index("ix_booking_reviews_booking_id", "booking_reviews", ["booking_id"])
    op.create_index("ix_booking_reviews_travel_space_id", "booking_reviews", ["travel_space_id"])
    op.create_index("ix_booking_reviews_status", "booking_reviews", ["status"])
    with op.batch_alter_table("expenses") as batch:
        batch.add_column(sa.Column("booking_id", sa.Uuid(), nullable=True))
        batch.add_column(
            sa.Column("refund_pending", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch.create_foreign_key(
            "fk_expenses_booking_id", "bookings", ["booking_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_expenses_booking_id", ["booking_id"])


def downgrade() -> None:
    with op.batch_alter_table("expenses") as batch:
        batch.drop_index("ix_expenses_booking_id")
        batch.drop_constraint("fk_expenses_booking_id", type_="foreignkey")
        batch.drop_column("refund_pending")
        batch.drop_column("booking_id")
    op.drop_index("ix_booking_reviews_status", table_name="booking_reviews")
    op.drop_index("ix_booking_reviews_travel_space_id", table_name="booking_reviews")
    op.drop_index("ix_booking_reviews_booking_id", table_name="booking_reviews")
    op.drop_index("ix_booking_reviews_user_id", table_name="booking_reviews")
    op.drop_table("booking_reviews")
