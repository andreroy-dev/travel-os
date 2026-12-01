"""follow the phone's time zone until the traveller picks one

Revision ID: b3e8d1f6a2c9
Revises: a7d2e9c4f1b3
"""

import sqlalchemy as sa
from alembic import op

revision = "b3e8d1f6a2c9"
down_revision = "a7d2e9c4f1b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_preferences",
        sa.Column("timezone_auto", sa.Boolean(), nullable=False, server_default=sa.true()),
    )


def downgrade() -> None:
    op.drop_column("user_preferences", "timezone_auto")
