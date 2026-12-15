"""onboarding events

Revision ID: e2a7c5d91b34
Revises: d1f4b8c27a93
"""

import sqlalchemy as sa
from alembic import op

revision = "e2a7c5d91b34"
down_revision = "d1f4b8c27a93"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "onboarding_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("step", sa.String(32), nullable=False),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_onboarding_events_user_id", "onboarding_events", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_onboarding_events_user_id", table_name="onboarding_events")
    op.drop_table("onboarding_events")
