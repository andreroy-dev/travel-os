"""memory_photos.file_size to BigInteger so videos over 2 GB are recorded and counted

Revision ID: e5a1c7b3d9f2
Revises: a9d4e7b1c3f6
"""

import sqlalchemy as sa
from alembic import op

revision = "e5a1c7b3d9f2"
down_revision = "a9d4e7b1c3f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("memory_photos") as batch:
        batch.alter_column("file_size", existing_type=sa.Integer(), type_=sa.BigInteger(), existing_nullable=False, existing_server_default="0")


def downgrade() -> None:
    with op.batch_alter_table("memory_photos") as batch:
        batch.alter_column("file_size", existing_type=sa.BigInteger(), type_=sa.Integer(), existing_nullable=False, existing_server_default="0")
