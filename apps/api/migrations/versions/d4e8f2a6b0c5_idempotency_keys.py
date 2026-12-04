"""idempotency keys for queued writes

Revision ID: d4e8f2a6b0c5
Revises: c3d7e1f5a9b4
"""

import sqlalchemy as sa
from alembic import op

revision = "d4e8f2a6b0c5"
down_revision = "c3d7e1f5a9b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "idempotency_keys",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("key", sa.String(80), nullable=False),
        sa.Column("route", sa.String(80), nullable=False),
        sa.Column("response", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "key"),
    )
    op.create_index("ix_idempotency_keys_user_id", "idempotency_keys", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_idempotency_keys_user_id", "idempotency_keys")
    op.drop_table("idempotency_keys")
