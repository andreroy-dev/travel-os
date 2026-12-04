"""residence permits

Revision ID: b2c6d0e4f8a3
Revises: a1b5c9d3e7f2
"""

import sqlalchemy as sa
from alembic import op

revision = "b2c6d0e4f8a3"
down_revision = "a1b5c9d3e7f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "residence_permits",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("travel_space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("label", sa.String(120), nullable=False),
        sa.Column("country_code", sa.String(2)),
        sa.Column("issued_on", sa.Date()),
        sa.Column("valid_until", sa.Date(), nullable=False),
        sa.Column("renewal_opens_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "travel_space_id", name="uq_residence_permit_user_space"),
    )
    op.create_index("ix_residence_permits_user_id", "residence_permits", ["user_id"])
    op.create_index("ix_residence_permits_travel_space_id", "residence_permits", ["travel_space_id"])


def downgrade() -> None:
    op.drop_table("residence_permits")
