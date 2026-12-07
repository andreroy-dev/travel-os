"""booking travellers and seats: who a booking is for, and the seats it holds

Revision ID: d4a8c2e6f1b3
Revises: c3e7a9d1f4b2
"""

import sqlalchemy as sa
from alembic import op

revision = "d4a8c2e6f1b3"
down_revision = "c3e7a9d1f4b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("bookings") as batch:
        batch.add_column(sa.Column("traveller_ids", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("seats", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("bookings") as batch:
        batch.drop_column("seats")
        batch.drop_column("traveller_ids")
