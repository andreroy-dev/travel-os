"""shared photo files on memory_photos

Revision ID: b3d7f1a9c5e2
Revises: a9c3e5b7d1f2
"""

import sqlalchemy as sa
from alembic import op

revision = "b3d7f1a9c5e2"
down_revision = "a9c3e5b7d1f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("memory_photos") as batch:
        batch.add_column(sa.Column("file_key", sa.String(200)))
        batch.add_column(sa.Column("thumb_key", sa.String(200)))
        batch.add_column(sa.Column("content_type", sa.String(60)))
        batch.add_column(sa.Column("file_size", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("sha256", sa.String(64)))
        batch.create_index("ix_memory_photos_sha256", ["sha256"])


def downgrade() -> None:
    with op.batch_alter_table("memory_photos") as batch:
        batch.drop_index("ix_memory_photos_sha256")
        for column in ("sha256", "file_size", "content_type", "thumb_key", "file_key"):
            batch.drop_column(column)
