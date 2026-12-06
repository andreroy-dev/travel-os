"""trip cities: the towns a trip visits, and the city of each itinerary item

Revision ID: b8d4f2a6c3e7
Revises: a7c3e9f1b5d2
"""

import sqlalchemy as sa
from alembic import op

revision = "b8d4f2a6c3e7"
down_revision = "a7c3e9f1b5d2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trip_cities",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "travel_space_id",
            sa.Uuid(),
            sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("country_code", sa.String(2), nullable=True),
        sa.Column("arrive_on", sa.Date(), nullable=True),
        sa.Column("leave_on", sa.Date(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("source", sa.String(16), nullable=False, server_default="manual"),
        sa.Column("booking_ids", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_trip_cities_travel_space_id", "trip_cities", ["travel_space_id"])
    with op.batch_alter_table("itinerary_items") as batch:
        batch.add_column(sa.Column("city", sa.String(120), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("itinerary_items") as batch:
        batch.drop_column("city")
    op.drop_index("ix_trip_cities_travel_space_id", table_name="trip_cities")
    op.drop_table("trip_cities")
