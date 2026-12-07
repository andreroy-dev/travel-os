"""decisions from Discover tiles: the suggester's note, the listing snapshot, where it came from,
and the itinerary item an accepted decision put on the day

Revision ID: d4a8c1e6f902
Revises: c9e2f4a7d813
"""

import sqlalchemy as sa
from alembic import op

revision = "d4a8c1e6f902"
down_revision = "c9e2f4a7d813"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("slots", sa.Column("note", sa.Text(), nullable=True))
    op.add_column("slots", sa.Column("listing", sa.JSON(), nullable=True))
    op.add_column("slots", sa.Column("source", sa.String(20), nullable=True))
    with op.batch_alter_table("itinerary_items") as batch:
        batch.add_column(sa.Column("slot_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            "fk_itinerary_items_slot_id", "slots", ["slot_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_itinerary_items_slot_id", ["slot_id"])


def downgrade() -> None:
    with op.batch_alter_table("itinerary_items") as batch:
        batch.drop_index("ix_itinerary_items_slot_id")
        batch.drop_constraint("fk_itinerary_items_slot_id", type_="foreignkey")
        batch.drop_column("slot_id")
    op.drop_column("slots", "source")
    op.drop_column("slots", "listing")
    op.drop_column("slots", "note")
