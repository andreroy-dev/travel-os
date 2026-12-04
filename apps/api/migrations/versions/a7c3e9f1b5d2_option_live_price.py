"""live price tracking on decision options: provider listing, last price, availability

Revision ID: a7c3e9f1b5d2
Revises: e5f9a3b7c1d6
"""

import sqlalchemy as sa
from alembic import op

revision = "a7c3e9f1b5d2"
down_revision = "e5f9a3b7c1d6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.add_column(sa.Column("provider_id", sa.String(64), nullable=True))
        batch.add_column(sa.Column("external_id", sa.String(255), nullable=True))
        batch.add_column(sa.Column("listing_query", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("details", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("price_previous", sa.Numeric(12, 2), nullable=True))
        batch.add_column(sa.Column("price_checked_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("availability", sa.String(16), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        for name in ("availability", "price_checked_at", "price_previous", "details", "listing_query", "external_id", "provider_id"):
            batch.drop_column(name)
