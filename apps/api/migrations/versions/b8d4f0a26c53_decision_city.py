"""decision city and flight destination

Revision ID: b8d4f0a26c53
Revises: a7c3e9d15b42
"""

import sqlalchemy as sa
from alembic import op

revision = "b8d4f0a26c53"
down_revision = "a7c3e9d15b42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("slots") as batch:
        batch.add_column(sa.Column("city", sa.String(length=120), nullable=True))
        batch.add_column(sa.Column("to_city", sa.String(length=120), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("slots") as batch:
        batch.drop_column("to_city")
        batch.drop_column("city")
