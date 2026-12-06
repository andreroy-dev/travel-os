"""trip city nights: how long a planned city lasts, so every trip day knows its city

Revision ID: c3e7a9d1f4b2
Revises: b8d4f2a6c3e7
"""

import sqlalchemy as sa
from alembic import op

revision = "c3e7a9d1f4b2"
down_revision = "b8d4f2a6c3e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("trip_cities") as batch:
        batch.add_column(sa.Column("nights", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("trip_cities") as batch:
        batch.drop_column("nights")
