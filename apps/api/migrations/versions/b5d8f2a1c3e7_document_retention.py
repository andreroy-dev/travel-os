"""Document retention: delete expired documents N days after their date (null = keep).

Revision ID: b5d8f2a1c3e7
Revises: a4c7e1f9b2d6
"""

import sqlalchemy as sa
from alembic import op

revision = "b5d8f2a1c3e7"
down_revision = "a4c7e1f9b2d6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        batch.add_column(sa.Column("document_retention_days", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        batch.drop_column("document_retention_days")
