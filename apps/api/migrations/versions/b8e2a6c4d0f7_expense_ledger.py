"""shared expense ledger: trip currency, rate fixed at entry, balances by member

Revision ID: b8e2a6c4d0f7
Revises: a7d1f5b9c3e6
"""

import sqlalchemy as sa
from alembic import op

revision = "b8e2a6c4d0f7"
down_revision = "a7d1f5b9c3e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("travel_spaces", sa.Column("ledger_currency", sa.String(3), nullable=True))
    with op.batch_alter_table("expenses") as batch:
        batch.add_column(sa.Column("paid_by", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("ledger_amount", sa.Numeric(12, 2), nullable=True))
        batch.add_column(sa.Column("fx_rate", sa.Numeric(18, 8), nullable=True))
        batch.add_column(sa.Column("fx_date", sa.String(10), nullable=True))
        batch.create_foreign_key("fk_expenses_paid_by", "users", ["paid_by"], ["id"], ondelete="SET NULL")
    with op.batch_alter_table("expense_splits") as batch:
        batch.add_column(sa.Column("member_user_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("ledger_amount", sa.Numeric(12, 2), nullable=True))
        batch.create_foreign_key("fk_expense_splits_member", "users", ["member_user_id"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_expense_splits_member_user_id", ["member_user_id"])
    op.create_table(
        "ledger_payments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("travel_space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("from_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("to_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("ledger_payments")
    with op.batch_alter_table("expense_splits") as batch:
        batch.drop_index("ix_expense_splits_member_user_id")
        batch.drop_constraint("fk_expense_splits_member", type_="foreignkey")
        batch.drop_column("ledger_amount")
        batch.drop_column("member_user_id")
    with op.batch_alter_table("expenses") as batch:
        batch.drop_constraint("fk_expenses_paid_by", type_="foreignkey")
        batch.drop_column("fx_date")
        batch.drop_column("fx_rate")
        batch.drop_column("ledger_amount")
        batch.drop_column("paid_by")
    op.drop_column("travel_spaces", "ledger_currency")
