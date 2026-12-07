"""saved listings: the city each was saved for

Revision ID: c9e2f4a7d813
Revises: e5b9d3f7a2c4
"""

import sqlalchemy as sa
from alembic import op

revision = "c9e2f4a7d813"
down_revision = "e5b9d3f7a2c4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("saved_listings", sa.Column("city", sa.String(120), nullable=True))


def downgrade() -> None:
    op.drop_column("saved_listings", "city")
