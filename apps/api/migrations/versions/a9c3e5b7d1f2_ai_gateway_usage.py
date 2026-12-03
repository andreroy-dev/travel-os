"""model gateway: task, status and cost on ai_usages

Revision ID: a9c3e5b7d1f2
Revises: e4b8c2d6a9f1
"""

import sqlalchemy as sa
from alembic import op

revision = "a9c3e5b7d1f2"
down_revision = "e4b8c2d6a9f1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("ai_usages") as batch:
        batch.add_column(sa.Column("task", sa.String(40), nullable=False, server_default="companion"))
        batch.add_column(sa.Column("status", sa.String(16), nullable=False, server_default="ok"))
        batch.add_column(sa.Column("cost_micro_usd", sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("ai_usages") as batch:
        batch.drop_column("cost_micro_usd")
        batch.drop_column("status")
        batch.drop_column("task")
