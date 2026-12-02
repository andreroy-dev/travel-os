"""usernames: a unique handle people can be found and mentioned by

Revision ID: f3b8d2a6c9e1
Revises: e2a9c7f4b1d8
"""

import sqlalchemy as sa
from alembic import op

revision = "f3b8d2a6c9e1"
down_revision = "e2a9c7f4b1d8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("username", sa.String(30), nullable=True))
        batch.create_index("ix_users_username", ["username"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_index("ix_users_username")
        batch.drop_column("username")
