"""itinerary items can hold the Discover tile they came from, and who added them

Revision ID: a8d2c6e4f1b3
Revises: f7c3a9e5d218
"""

import sqlalchemy as sa
from alembic import op

revision = "a8d2c6e4f1b3"
down_revision = "f7c3a9e5d218"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("itinerary_items") as batch:
        batch.add_column(sa.Column("listing", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("added_by_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key("fk_itinerary_added_by", "users", ["added_by_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    with op.batch_alter_table("itinerary_items") as batch:
        batch.drop_constraint("fk_itinerary_added_by", type_="foreignkey")
        batch.drop_column("added_by_id")
        batch.drop_column("listing")
