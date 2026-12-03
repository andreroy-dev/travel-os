"""subscription plan on users

Revision ID: c8e2a4f6b1d3
Revises: b3d7f1a9c5e2
"""

import sqlalchemy as sa
from alembic import op

revision = "c8e2a4f6b1d3"
down_revision = "b3d7f1a9c5e2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("plan", sa.String(20), nullable=False, server_default="free"))
        batch.add_column(sa.Column("plan_until", sa.DateTime(timezone=True)))
        batch.add_column(sa.Column("plan_source", sa.String(40)))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        for column in ("plan_source", "plan_until", "plan"):
            batch.drop_column(column)
