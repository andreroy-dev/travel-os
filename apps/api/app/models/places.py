"""Shared place knowledge: written or fetched once, reused by every user. No personal data here."""

import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, Integer, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class CityGuide(Base):
    """A short guide to one city, generated once by the model and shared by everyone.

    The planner and the assistant put it in their cached system prompt so day themes and answers
    name real neighbourhoods and sights. Refreshed after `city_guides.REFRESH_DAYS`.
    """

    __tablename__ = "city_guides"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    city_key: Mapped[str] = mapped_column(String(160), unique=True, index=True)  # "porto, pt"
    city: Mapped[str] = mapped_column(String(120))
    country_code: Mapped[str | None] = mapped_column(String(2))
    content: Mapped[dict] = mapped_column(JSON)
    model: Mapped[str] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    refreshed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlacePhoto(Base):
    """A freely licensed photo of a place, copied into our own storage as WebP, with its credit."""

    __tablename__ = "place_photos"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    place_key: Mapped[str] = mapped_column(String(200), unique=True, index=True)  # "name|city" or a Wikidata QID
    source: Mapped[str | None] = mapped_column(String(16))  # wikidata | wikipedia | commons; None = nothing found
    source_url: Mapped[str | None] = mapped_column(String(500))
    author: Mapped[str | None] = mapped_column(String(200))
    license: Mapped[str | None] = mapped_column(String(80))
    license_url: Mapped[str | None] = mapped_column(String(300))
    r2_key_small: Mapped[str | None] = mapped_column(String(300))
    r2_key_large: Mapped[str | None] = mapped_column(String(300))
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
