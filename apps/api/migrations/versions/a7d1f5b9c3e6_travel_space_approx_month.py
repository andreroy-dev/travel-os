"""approximate month for trips whose dates are not decided

Revision ID: a7d1f5b9c3e6
Revises: f6c0e4a8b2d5
"""

import sqlalchemy as sa
from alembic import op

revision = "a7d1f5b9c3e6"
down_revision = "f6c0e4a8b2d5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("travel_spaces", sa.Column("approx_month", sa.String(7), nullable=True))


def downgrade() -> None:
    op.drop_column("travel_spaces", "approx_month")
