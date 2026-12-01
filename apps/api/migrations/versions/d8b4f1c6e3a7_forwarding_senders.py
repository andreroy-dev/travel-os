"""private forwarding addresses and the senders allowed to use them

Revision ID: d8b4f1c6e3a7
Revises: c5f2a9e7d4b1
"""

import sqlalchemy as sa
from alembic import op

revision = "d8b4f1c6e3a7"
down_revision = "c5f2a9e7d4b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("forward_token", sa.String(32), nullable=True))
        batch.create_unique_constraint("uq_users_forward_token", ["forward_token"])
    op.create_table(
        "forward_senders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("held", sa.JSON(), nullable=True),
        sa.Column("held_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "email", name="uq_forward_sender_email"),
    )
    op.create_index("ix_forward_senders_user_id", "forward_senders", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_forward_senders_user_id", table_name="forward_senders")
    op.drop_table("forward_senders")
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("uq_users_forward_token", type_="unique")
        batch.drop_column("forward_token")
