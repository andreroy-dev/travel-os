"""share links: public /c/{share_id} pages for share card images

Revision ID: a9d4e7b1c3f6
Revises: f8a2c6e0b4d9
"""

import sqlalchemy as sa
from alembic import op

revision = "a9d4e7b1c3f6"
down_revision = "f8a2c6e0b4d9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "share_links",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("share_id", sa.String(16), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("object", sa.String(16), nullable=False),
        sa.Column("ref_id", sa.String(64), nullable=False),
        sa.Column("space_id", sa.Uuid(), sa.ForeignKey("travel_spaces.id", ondelete="CASCADE"), nullable=True),
        sa.Column("template", sa.String(40), nullable=False),
        sa.Column("format", sa.String(20), nullable=False),
        sa.Column("background", sa.String(20), nullable=False),
        sa.Column("config_hash", sa.String(64), nullable=False),
        sa.Column("image_key", sa.String(200), nullable=False),
        sa.Column("image_type", sa.String(20), nullable=False),
        sa.Column("og_key", sa.String(200), nullable=True),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("summary", sa.String(240), server_default="", nullable=False),
        sa.Column("is_draft", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("view_count", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_index("ix_share_links_share_id", "share_links", ["share_id"], unique=True)
    op.create_index("ix_share_links_user_id", "share_links", ["user_id"])
    op.create_index("ix_share_links_space_id", "share_links", ["space_id"])
    op.create_index("ix_share_links_user_config", "share_links", ["user_id", "config_hash"])


def downgrade() -> None:
    op.drop_index("ix_share_links_user_config", table_name="share_links")
    op.drop_index("ix_share_links_space_id", table_name="share_links")
    op.drop_index("ix_share_links_user_id", table_name="share_links")
    op.drop_index("ix_share_links_share_id", table_name="share_links")
    op.drop_table("share_links")
