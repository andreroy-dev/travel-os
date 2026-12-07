"""decision time and end day

Revision ID: a7c3e9d15b42
Revises: e5b9d2a7c314
"""

import sqlalchemy as sa
from alembic import op

revision = "a7c3e9d15b42"
down_revision = "e5b9d2a7c314"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("slots") as batch:
        batch.add_column(sa.Column("time", sa.String(5), nullable=True))
        batch.add_column(sa.Column("end_day", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("slots") as batch:
        batch.drop_column("end_day")
        batch.drop_column("time")
