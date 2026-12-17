"""the address a traveller types when their sign-in shares none, or hides it

Revision ID: b3e7d1f5a9c4
Revises: a8d2c6e4f1b3
"""

import sqlalchemy as sa
from alembic import op

revision = "b3e7d1f5a9c4"
down_revision = "a8d2c6e4f1b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("contact_email", sa.String(320), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("contact_email")
