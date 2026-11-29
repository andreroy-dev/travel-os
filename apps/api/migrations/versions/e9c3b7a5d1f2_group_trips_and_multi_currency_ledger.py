"""group trips flag and per-currency ledger payments

Revision ID: e9c3b7a5d1f2
Revises: b8e2a6c4d0f7
"""

import sqlalchemy as sa
from alembic import op

revision = "e9c3b7a5d1f2"
down_revision = "b8e2a6c4d0f7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("travel_spaces", sa.Column("is_group", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("ledger_payments", sa.Column("currency", sa.String(3), nullable=True))
    op.execute(
        "UPDATE ledger_payments SET currency = (SELECT ledger_currency FROM travel_spaces "
        "WHERE travel_spaces.id = ledger_payments.travel_space_id)"
    )
    # trips that already have several members or an invite are group trips
    op.execute(
        sa.text(
            "UPDATE travel_spaces SET is_group = :yes WHERE id IN "
            "(SELECT travel_space_id FROM trip_members GROUP BY travel_space_id HAVING COUNT(*) > 1) "
            "OR id IN (SELECT travel_space_id FROM trip_invites)"
        ).bindparams(sa.bindparam("yes", True, type_=sa.Boolean()))
    )


def downgrade() -> None:
    op.drop_column("ledger_payments", "currency")
    op.drop_column("travel_spaces", "is_group")
