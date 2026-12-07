"""provider usage: monthly count of billable calls to outside APIs

Revision ID: e5b9d3f7a2c4
Revises: d4a8c2e6f1b3
"""

import sqlalchemy as sa
from alembic import op

revision = "e5b9d3f7a2c4"
down_revision = "d4a8c2e6f1b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "provider_usage",
        sa.Column("meter", sa.String(48), primary_key=True),
        sa.Column("month", sa.String(7), primary_key=True),
        sa.Column("units", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_table("provider_usage")
