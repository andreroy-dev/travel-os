"""users.email optional: Apple can sign someone in without sharing an email

Revision ID: f7c3a9e5d218
Revises: e2a7c5d91b34
"""

import sqlalchemy as sa
from alembic import op

revision = "f7c3a9e5d218"
down_revision = "e2a7c5d91b34"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.alter_column("email", existing_type=sa.String(320), nullable=True)


def downgrade() -> None:
    # Fails while accounts without an email exist: there is no address to give them.
    with op.batch_alter_table("users") as batch:
        batch.alter_column("email", existing_type=sa.String(320), nullable=False)
