"""chat history: titled, closable conversations and stored reply cards

Revision ID: d5e9f3a7b2c8
Revises: c4d8e2f6a1b7
"""

import sqlalchemy as sa
from alembic import op

revision = "d5e9f3a7b2c8"
down_revision = "c4d8e2f6a1b7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("conversations") as batch:
        batch.add_column(sa.Column("title", sa.String(120), nullable=True))
        batch.add_column(sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("closed_reason", sa.String(40), nullable=True))
    op.create_index("ix_conversations_travel_space_id", "conversations", ["travel_space_id"])
    with op.batch_alter_table("conversation_messages") as batch:
        batch.add_column(sa.Column("payload", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("conversation_messages") as batch:
        batch.drop_column("payload")
    op.drop_index("ix_conversations_travel_space_id", table_name="conversations")
    with op.batch_alter_table("conversations") as batch:
        batch.drop_column("closed_reason")
        batch.drop_column("closed_at")
        batch.drop_column("updated_at")
        batch.drop_column("title")
