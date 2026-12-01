"""zone of each end of a booking

Revision ID: f1a4c8e2b6d0
Revises: e9c3b7a5d1f2
"""

import sqlalchemy as sa
from alembic import op

revision = "f1a4c8e2b6d0"
down_revision = "e9c3b7a5d1f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing imported bookings are re-read in their local zone by
    # `python -m app.jobs.backfill_timezones` (run with --dry-run first).
    op.add_column("bookings", sa.Column("end_timezone", sa.String(64), nullable=True))
    op.add_column("itinerary_items", sa.Column("end_timezone", sa.String(64), nullable=True))


def downgrade() -> None:
    op.drop_column("itinerary_items", "end_timezone")
    op.drop_column("bookings", "end_timezone")
