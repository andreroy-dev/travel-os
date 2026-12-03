"""onboarding: the planning inputs providers need (origin, party, stays, flights)

Revision ID: c7e1a9d3b5f2
Revises: b5d8f2a1c3e7
"""

import sqlalchemy as sa
from alembic import op

revision = "c7e1a9d3b5f2"
down_revision = "b5d8f2a1c3e7"
branch_labels = None
depends_on = None

COLUMNS = [
    sa.Column("home_city", sa.String(80), nullable=True),
    sa.Column("nearest_airport", sa.String(8), nullable=True),
    sa.Column("travelling_party", sa.String(16), nullable=True),
    sa.Column("group_size", sa.Integer(), nullable=True),
    sa.Column("trip_length", sa.String(16), nullable=True),
    sa.Column("date_flexibility", sa.String(16), nullable=True),
    sa.Column("nightly_spend", sa.Integer(), nullable=True),
    sa.Column("stay_priority", sa.String(16), nullable=True),
    sa.Column("flight_stops", sa.String(16), nullable=True),
    sa.Column("flight_times", sa.JSON(), nullable=True),
    sa.Column("preferred_airlines", sa.JSON(), nullable=True),
    sa.Column("flight_sort", sa.String(16), nullable=True),
    sa.Column("preferred_providers", sa.JSON(), nullable=True),
    sa.Column("onboarding_step", sa.Integer(), nullable=True),
]


def upgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        for column in COLUMNS:
            batch.add_column(column)


def downgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        for column in COLUMNS:
            batch.drop_column(column.name)
