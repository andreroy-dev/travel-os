"""return loop: remember when a provider link was opened and when the prompt was dismissed

Revision ID: e4b8c2d6a9f1
Revises: d2a6f4c8e1b3
"""

import sqlalchemy as sa
from alembic import op

revision = "e4b8c2d6a9f1"
down_revision = "d2a6f4c8e1b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.add_column(sa.Column("opened_by_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("opened_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("prompt_dismissed_at", sa.DateTime(timezone=True), nullable=True))
        batch.create_foreign_key("fk_slot_options_opened_by", "users", ["opened_by_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    with op.batch_alter_table("slot_options") as batch:
        batch.drop_constraint("fk_slot_options_opened_by", type_="foreignkey")
        batch.drop_column("prompt_dismissed_at")
        batch.drop_column("opened_at")
        batch.drop_column("opened_by_id")
