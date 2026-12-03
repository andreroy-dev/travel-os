"""privacy controls: AI switch and timed document grants

Revision ID: d1f5a7c3e9b2
Revises: c8e2a4f6b1d3
"""

import sqlalchemy as sa
from alembic import op

revision = "d1f5a7c3e9b2"
down_revision = "c8e2a4f6b1d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_preferences", sa.Column("ai_enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("document_grants", sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("document_grants", "expires_at")
    op.drop_column("user_preferences", "ai_enabled")
