"""onboarding dream trip: the dream destination, and the flags that close onboarding and the Home checklist

Revision ID: e5b9d2a7c314
Revises: d4a8c1e6f902
"""

import sqlalchemy as sa
from alembic import op

revision = "e5b9d2a7c314"
down_revision = "d4a8c1e6f902"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_preferences", sa.Column("dream_destination", sa.String(120), nullable=True))
    op.add_column("user_preferences", sa.Column("dream_country", sa.String(2), nullable=True))
    op.add_column("user_preferences", sa.Column("onboarding_done", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("user_preferences", sa.Column("checklist_dismissed", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("user_preferences", "checklist_dismissed")
    op.drop_column("user_preferences", "onboarding_done")
    op.drop_column("user_preferences", "dream_country")
    op.drop_column("user_preferences", "dream_destination")
