"""free cancellation, breakfast and rating on decision options

Revision ID: e5f9a3b7c1d6
Revises: d4e8f2a6b0c5
"""

import sqlalchemy as sa
from alembic import op

revision = "e5f9a3b7c1d6"
down_revision = "d4e8f2a6b0c5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.add_column(sa.Column("free_cancellation", sa.Boolean(), nullable=True))
        batch.add_column(sa.Column("breakfast_included", sa.Boolean(), nullable=True))
        batch.add_column(sa.Column("rating", sa.Numeric(3, 1), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.drop_column("rating")
        batch.drop_column("breakfast_included")
        batch.drop_column("free_cancellation")
