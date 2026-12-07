from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProviderUsage(Base):
    """Billable calls to an outside API per calendar month (UTC), so free allowances are never exceeded."""

    __tablename__ = "provider_usage"

    meter: Mapped[str] = mapped_column(String(48), primary_key=True)
    month: Mapped[str] = mapped_column(String(7), primary_key=True)  # "2026-12"
    units: Mapped[int] = mapped_column(default=0)
