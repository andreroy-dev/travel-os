"""a push still owed for a notification

Revision ID: a7d2e9c4f1b3
Revises: f1a4c8e2b6d0
"""

import sqlalchemy as sa
from alembic import op

revision = "a7d2e9c4f1b3"
down_revision = "f1a4c8e2b6d0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notifications", sa.Column("push_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_notifications_push_at", "notifications", ["push_at"])


def downgrade() -> None:
    op.drop_index("ix_notifications_push_at", table_name="notifications")
    op.drop_column("notifications", "push_at")
