"""decision options can come from a provider (name, link, when the price was seen)

Revision ID: d2a6f4c8e1b3
Revises: c7e1a9d3b5f2
"""

import sqlalchemy as sa
from alembic import op

revision = "d2a6f4c8e1b3"
down_revision = "c7e1a9d3b5f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.add_column(sa.Column("provider", sa.String(64), nullable=True))
        batch.add_column(sa.Column("url", sa.String(1000), nullable=True))
        batch.add_column(sa.Column("price_observed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.drop_column("price_observed_at")
        batch.drop_column("url")
        batch.drop_column("provider")
