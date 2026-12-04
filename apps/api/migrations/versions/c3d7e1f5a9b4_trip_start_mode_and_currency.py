"""trip start mode and currency

Revision ID: c3d7e1f5a9b4
Revises: b2c6d0e4f8a3
"""

import sqlalchemy as sa
from alembic import op

revision = "c3d7e1f5a9b4"
down_revision = "b2c6d0e4f8a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("travel_spaces") as batch:
        batch.add_column(sa.Column("start_mode", sa.String(16), nullable=True))
        batch.add_column(sa.Column("currency", sa.String(3), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("travel_spaces") as batch:
        batch.drop_column("currency")
        batch.drop_column("start_mode")
