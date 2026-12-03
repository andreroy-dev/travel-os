"""Identity-document protection: encrypted number column and per-document grants.

Revision ID: a4c7e1f9b2d6
Revises: f3b8d2a6c9e1
"""

import sqlalchemy as sa
from alembic import op

revision = "a4c7e1f9b2d6"
down_revision = "f3b8d2a6c9e1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("travel_documents", sa.Column("reference_enc", sa.Text(), nullable=True))
    op.create_table(
        "document_grants",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("document_id", sa.Uuid(), sa.ForeignKey("travel_documents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("granted_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("document_id", "user_id", name="uq_document_grant"),
    )
    op.create_index("ix_document_grants_document_id", "document_grants", ["document_id"])
    op.create_index("ix_document_grants_user_id", "document_grants", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_document_grants_user_id", table_name="document_grants")
    op.drop_index("ix_document_grants_document_id", table_name="document_grants")
    op.drop_table("document_grants")
    op.drop_column("travel_documents", "reference_enc")
