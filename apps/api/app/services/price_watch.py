"""Price watch: keep prices saved on a trip current (PRD v4 6.4; user ask "always updated").

An option that came from a live provider listing (provider_id + external_id + listing_query)
is looked up again at most every `price_watch_minutes`. When the price moves by at least
`price_watch_min_change_pct`, the old price is kept in `price_previous` and the group is told
("price_changed"); when the listing has gone, the option is marked unavailable and the group is
told once ("option_unavailable"). Booked decisions are never re-checked. One provider failing
leaves its options untouched; the next run tries again.

Runs from the scheduled job (every 15 minutes) and on demand from the refresh endpoint.
"""

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import Slot, SlotOption, SlotStatus, TravelSpace
from app.services import apple_maps, aviasales, google_places, liteapi, provider_links, viator  # noqa: F401  (register adapters)
from app.services.providers import ListingQuery, NormalizedListing, registry
from app.services.slots import notify_members

log = logging.getLogger(__name__)


@dataclass
class WatchStats:
    checked: int = 0
    changed: int = 0
    unavailable: int = 0
    failed: int = 0


def query_to_json(query: ListingQuery) -> dict:
    return {
        "category": query.category, "query": query.query, "country": query.country,
        "destination": query.destination, "origin": query.origin,
        "start_date": query.start_date.isoformat() if query.start_date else None,
        "end_date": query.end_date.isoformat() if query.end_date else None,
        "guests": query.guests, "rooms": query.rooms,
        "latitude": query.latitude, "longitude": query.longitude, "radius": query.radius,
        "preferences": {k: v for k, v in (query.preferences or {}).items() if k in ("currency", "nationality")},
    }


def query_from_json(data: dict) -> ListingQuery:
    def day(v):
        return date.fromisoformat(v) if v else None
    return ListingQuery(
        category=data.get("category") or "stay", query=data.get("query") or "", country=data.get("country"),
        destination=data.get("destination"), origin=data.get("origin"),
        start_date=day(data.get("start_date")), end_date=day(data.get("end_date")),
        guests=int(data.get("guests") or 1), rooms=int(data.get("rooms") or 1),
        latitude=data.get("latitude"), longitude=data.get("longitude"), radius=data.get("radius"),
        preferences=dict(data.get("preferences") or {}),
    )


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _money(amount: Decimal, currency: str | None) -> str:
    return f"{currency + ' ' if currency else ''}{amount:,.2f}"


def is_watched(option: SlotOption) -> bool:
    return bool(option.provider_id and option.external_id and option.listing_query)


def apply(session: Session, space: TravelSpace, slot: Slot, option: SlotOption,
          listing: NormalizedListing | None, now: datetime) -> str:
    """Record one lookup result. Returns "same", "changed" or "unavailable"."""
    option.price_checked_at = now
    if listing is None:
        if option.availability != "unavailable":
            option.availability = "unavailable"
            notify_members(
                session, space, None, "option_unavailable", "No longer available",
                f"{option.title} for {slot.title} on {space.title} is no longer listed by {option.provider or 'the provider'}.",
            )
            return "unavailable"
        return "same"
    option.availability = listing.availability or "available"
    new = listing.price_amount
    old = option.estimated_cost
    if new is None:
        return "same"
    if old is None or old == 0:
        option.estimated_cost, option.currency, option.price_observed_at = new, listing.price_currency or option.currency, now
        return "same"
    pct = abs(new - old) / old * 100
    if pct < Decimal(str(get_settings().price_watch_min_change_pct)):
        option.price_observed_at = now
        return "same"
    option.price_previous = old
    option.estimated_cost = new
    option.currency = listing.price_currency or option.currency
    option.price_observed_at = now
    direction = "dropped" if new < old else "went up"
    notify_members(
        session, space, None, "price_changed", f"Price {direction}",
        f"{option.title} for {slot.title} {direction} from {_money(old, option.currency)} to {_money(new, option.currency)}.",
    )
    return "changed"


def check_option(session: Session, option: SlotOption, now: datetime | None = None) -> str:
    """Look one option up now. Raises LookupError when its provider is off or unknown."""
    now = now or datetime.now(UTC)
    slot = session.get(Slot, option.slot_id)
    space = session.get(TravelSpace, slot.travel_space_id)
    listing = registry.lookup(option.provider_id, option.external_id, query_from_json(option.listing_query or {}))
    return apply(session, space, slot, option, listing, now)


def run(session: Session, now: datetime | None = None) -> WatchStats:
    now = now or datetime.now(UTC)
    stats = WatchStats()
    due_before = now - timedelta(minutes=get_settings().price_watch_minutes)
    rows = session.execute(
        select(SlotOption, Slot)
        .join(Slot, Slot.id == SlotOption.slot_id)
        .where(
            Slot.status.in_([SlotStatus.open, SlotStatus.decided]),
            SlotOption.provider_id.is_not(None), SlotOption.external_id.is_not(None),
        )
    ).all()
    for option, slot in rows:
        if not is_watched(option):
            continue
        if slot.status == SlotStatus.decided and slot.decided_option_id != option.id:
            continue  # only the chosen option matters once decided
        checked = _aware(option.price_checked_at)
        if checked is not None and checked > due_before:
            continue
        start = (option.listing_query or {}).get("start_date")
        if start and date.fromisoformat(start) < now.date():
            continue  # the dates have passed; nothing left to watch
        try:
            result = check_option(session, option, now)
        except Exception as exc:  # noqa: BLE001  one provider failing never stops the run
            log.warning("price watch: %s %s failed: %s", option.provider_id, option.external_id, type(exc).__name__)
            stats.failed += 1
            continue
        stats.checked += 1
        stats.changed += result == "changed"
        stats.unavailable += result == "unavailable"
    session.commit()
    return stats
