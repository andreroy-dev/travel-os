"""Public share links: a share card image someone chose to put on the web at /c/{share_id}."""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Uuid, func
from sqlalchemy.sql import expression
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ShareLink(Base):
    __tablename__ = "share_links"
    __table_args__ = (Index("ix_share_links_user_config", "user_id", "config_hash"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # 10 random base62 characters from `secrets`; never derived from user or trip ids.
    share_id: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # trip, map, new_country, milestone or wrapped
    object: Mapped[str] = mapped_column(String(16))
    # Trip id (trip, map), country code (new_country), badge kind (milestone) or year (wrapped).
    ref_id: Mapped[str] = mapped_column(String(64))
    # Set for trip and map links, so deleting the trip removes them.
    space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    template: Mapped[str] = mapped_column(String(40))
    format: Mapped[str] = mapped_column(String(20))
    background: Mapped[str] = mapped_column(String(20))
    # sha256 of object, ref, template, format, background and toggles: one link per card design.
    config_hash: Mapped[str] = mapped_column(String(64))
    # Random storage keys (share-links/<random>/...), not derived from any id.
    image_key: Mapped[str] = mapped_column(String(200))
    image_type: Mapped[str] = mapped_column(String(20), default="image/jpeg")
    og_key: Mapped[str | None] = mapped_column(String(200))
    # Text taken from the allowlisted card data only, when the link was made or refreshed.
    title: Mapped[str] = mapped_column(String(160))
    summary: Mapped[str] = mapped_column(String(240), default="", server_default="")
    is_draft: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    view_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
