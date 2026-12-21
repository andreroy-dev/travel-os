"""city guides and place photos: shared, per-city AI guides and free-licence photos in R2

Revision ID: f8a2c6e0b4d9
Revises: d5e9f3a7b2c8
"""

import sqlalchemy as sa
from alembic import op

revision = "f8a2c6e0b4d9"
down_revision = "d5e9f3a7b2c8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "city_guides",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("city_key", sa.String(160), nullable=False),
        sa.Column("city", sa.String(120), nullable=False),
        sa.Column("country_code", sa.String(2), nullable=True),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("model", sa.String(80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("refreshed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_city_guides_city_key", "city_guides", ["city_key"], unique=True)
    op.create_table(
        "place_photos",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("place_key", sa.String(200), nullable=False),
        sa.Column("source", sa.String(16), nullable=True),
        sa.Column("source_url", sa.String(500), nullable=True),
        sa.Column("author", sa.String(200), nullable=True),
        sa.Column("license", sa.String(80), nullable=True),
        sa.Column("license_url", sa.String(300), nullable=True),
        sa.Column("r2_key_small", sa.String(300), nullable=True),
        sa.Column("r2_key_large", sa.String(300), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_place_photos_place_key", "place_photos", ["place_key"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_place_photos_place_key", table_name="place_photos")
    op.drop_table("place_photos")
    op.drop_index("ix_city_guides_city_key", table_name="city_guides")
    op.drop_table("city_guides")
