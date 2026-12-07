"""member travel window

Revision ID: c9e1a7d35f60
Revises: b8d4f0a26c53
"""

import sqlalchemy as sa
from alembic import op

revision = "c9e1a7d35f60"
down_revision = "b8d4f0a26c53"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("trip_members") as batch:
        batch.add_column(sa.Column("arrives_on", sa.Date(), nullable=True))
        batch.add_column(sa.Column("leaves_on", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("trip_members") as batch:
        batch.drop_column("leaves_on")
        batch.drop_column("arrives_on")
