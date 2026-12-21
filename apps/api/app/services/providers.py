"""Provider framework (PRD v4 6.4).

Two adapter kinds sit behind one registry:
- a live adapter returns normalised listings (price, rating, availability),
- a link adapter returns a provider card with a pre-filled URL and the disclosure.

A provider is disabled when its key is missing, so the app never invents results.
Live providers run side by side with a time limit each; one failing or slow provider is
reported in `last_errors` and never blocks the others. Ranking is plain code.

`lookup()` re-reads one listing by its provider and id so a price saved to a trip can be
checked again later (see app/services/price_watch.py).
"""

import logging
import math
import re
import time
from concurrent.futures import ThreadPoolExecutor, wait
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Protocol

from app.core.config import get_settings

log = logging.getLogger(__name__)
_SECRETISH = re.compile(r"[A-Za-z0-9_\-]{24,}")


def describe_failure(provider_id: str, exc: Exception) -> str:
    """A short reason for the app, and a fuller log line for us. Never logs keys."""
    response = getattr(exc, "response", None)
    status = getattr(response, "status_code", None)
    if status is not None:
        try:
            body = response.text[:300]
        except Exception:
            body = ""
        log.warning("provider %s failed: HTTP %s %s", provider_id, status, _SECRETISH.sub("[hidden]", body))
        return f"HTTP {status}"
    log.warning("provider %s failed: %s", provider_id, type(exc).__name__)
    return type(exc).__name__

CATEGORIES = {"stay", "activity", "flight", "ground", "place", "event"}
# An activity search also asks place providers (Google Maps "things to do").
RELATED = {"activity": {"activity", "place"}}
SORTS = {"best", "price", "rating"}


@dataclass(frozen=True)
class ProviderRecord:
    id: str
    name: str
    category: str
    kind: str = "link"  # link or live
    regions: tuple[str, ...] = ()  # ISO country codes; empty means global
    needs_key: str | None = None  # settings attribute that must be set
    needs_flag: str | None = None  # settings boolean that must be true (an explicit opt-in)
    cache_ttl: int = 900  # seconds
    attribution: str | None = None
    bookable_in_app: bool = False
    booking_mode: str = "handoff"  # handoff or embedded
    tier: int = 1  # 1 = launch, 2 = later, 3 = phase B
    scope: str = "global"  # global or regional
    image_policy: str = "hotlink"  # hotlink, none (never store provider images)
    price_label: str | None = None  # e.g. "Recent price, check live" for cached fares


@dataclass(frozen=True)
class ListingQuery:
    category: str
    query: str = ""
    country: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    # Metres around latitude/longitude ("Search this area" on the map); None keeps each provider's default.
    radius: int | None = None
    guests: int = 1
    rooms: int = 1
    origin: str | None = None
    destination: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    preferences: dict = field(default_factory=dict)

    def cache_key(self) -> tuple:
        return (
            self.category, self.query.strip().lower(), self.country, self.latitude, self.longitude, self.radius,
            self.guests, self.rooms, self.origin, self.destination, self.start_date, self.end_date,
            str(self.preferences.get("currency") or "").upper(),  # live rates are fetched in this currency
        )


@dataclass(frozen=True)
class NormalizedListing:
    provider: str
    external_id: str
    name: str
    category: str
    description: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    price_amount: Decimal | None = None
    price_currency: str | None = None
    price_basis: str | None = None  # per_night, per_person, total
    rating: float | None = None
    review_count: int | None = None
    rating_source: str | None = None
    images: tuple[str, ...] = ()
    attribution: str | None = None
    refundable: bool | None = None
    address: str | None = None
    booking_url: str | None = None
    availability: str = "unverified"
    last_updated: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    expires_at: datetime | None = None
    start_at: datetime | None = None  # flights: departure; events: start
    end_at: datetime | None = None
    duration_minutes: int | None = None
    stops: int | None = None
    price_level: int | None = None  # places: 0-4
    price_label: str | None = None
    details: dict = field(default_factory=dict)


def in_currency(item: NormalizedListing, convert: Callable) -> NormalizedListing:
    """The listing with its price (and any room prices) in the traveller's currency.

    The provider's own amount is kept in details["original_price"], since the site may charge in it.
    """
    amount, currency, changed = convert(item.price_amount, item.price_currency)
    if not changed:
        return item
    details = dict(item.details)
    details["original_price"] = {"amount": str(item.price_amount), "currency": item.price_currency}
    rooms = []
    for room in details.get("rooms") or []:
        r_amount, r_currency, r_changed = convert(Decimal(str(room["amount"])), room.get("currency"))
        rooms.append({**room, "amount": str(r_amount), "currency": r_currency} if r_changed else room)
    if rooms:
        details["rooms"] = rooms
    return replace(item, price_amount=amount, price_currency=currency, details=details)


class LiveAdapter(Protocol):
    record: ProviderRecord

    def search(self, query: ListingQuery) -> list[NormalizedListing]: ...

    # Optional: def lookup(self, external_id: str, query: ListingQuery) -> NormalizedListing | None


class LinkAdapter(Protocol):
    record: ProviderRecord

    def card(self, query: ListingQuery) -> dict | None: ...


def rank(listings: list[NormalizedListing], sort: str = "best", preferences: dict | None = None) -> list[NormalizedListing]:
    """Order listings. 'best' blends price, rating (damped by review count) and stated preferences."""
    if sort == "price":
        return sorted(listings, key=lambda x: (x.price_amount is None, x.price_amount or Decimal(0)))
    if sort == "rating":
        return sorted(listings, key=lambda x: -(x.rating or 0))
    prices = [float(x.price_amount) for x in listings if x.price_amount is not None]
    lo, hi = (min(prices), max(prices)) if prices else (0.0, 0.0)
    priority = (preferences or {}).get("stay_priority")

    def score(x: NormalizedListing) -> float:
        rating = (x.rating or 0) / 10 if (x.rating or 0) > 5 else (x.rating or 0) / 5
        confidence = 1 - math.exp(-(x.review_count or 0) / 50)
        quality = rating * (0.4 + 0.6 * confidence)
        if x.price_amount is None or hi == lo:
            cheapness = 0.5
        else:
            cheapness = 1 - (float(x.price_amount) - lo) / (hi - lo)
        w_price = 0.65 if priority == "price" else 0.4
        w_rating = 0.65 if priority == "rating" else 0.4
        return w_price * cheapness + w_rating * quality + (0.05 if x.availability == "available" else 0)

    return sorted(listings, key=score, reverse=True)


def dedupe(listings: list[NormalizedListing]) -> list[NormalizedListing]:
    seen: dict[tuple, NormalizedListing] = {}
    for item in listings:
        key = (item.name.strip().lower(), round(item.latitude or 0, 3), round(item.longitude or 0, 3))
        current = seen.get(key)
        if current is None or (item.price_amount is not None and current.price_amount is None):
            seen[key] = item
    return list(seen.values())


class ProviderRegistry:
    def __init__(self, clock: Callable[[], float] = time.monotonic, timeout: float = 10.0) -> None:
        self._live: list[LiveAdapter] = []
        self._links: list[LinkAdapter] = []
        self._cache: dict[tuple, tuple[float, list[NormalizedListing]]] = {}
        self._clock = clock
        self.timeout = timeout
        self.errors: dict[str, str] = {}
        self.last_errors: dict[str, str] = {}  # failures in the most recent search only
        self.last_searched: list[str] = []  # live providers asked in the most recent search

    def register(self, adapter: LiveAdapter | LinkAdapter) -> None:
        target = self._live if hasattr(adapter, "search") else self._links
        # Re-registering the same id (module reloads in tests) replaces the old adapter.
        target[:] = [a for a in target if a.record.id != adapter.record.id]
        target.append(adapter)

    def clear(self) -> None:
        self._live.clear()
        self._links.clear()
        self._cache.clear()
        self.errors.clear()
        self.last_errors.clear()
        self.last_searched.clear()

    @staticmethod
    def enabled(record: ProviderRecord) -> bool:
        if record.needs_key and not getattr(get_settings(), record.needs_key, None):
            return False
        if record.needs_flag and not getattr(get_settings(), record.needs_flag, False):
            return False
        return True

    @staticmethod
    def covers(record: ProviderRecord, country: str | None) -> bool:
        return not record.regions or country is None or country.upper() in record.regions

    def _active(self, adapters, query: ListingQuery):
        return [
            a for a in adapters
            if a.record.category in RELATED.get(query.category, {query.category}) and self.enabled(a.record) and self.covers(a.record, query.country)
        ]

    def live_adapter(self, provider_id: str) -> LiveAdapter | None:
        return next((a for a in self._live if a.record.id == provider_id), None)

    def search(self, query: ListingQuery, sort: str = "best", convert: Callable | None = None) -> list[NormalizedListing]:
        """Every active provider's listings, ranked. With `convert` (see fx.converter), prices are
        shown in the traveller's currency first, so price sorting compares like with like."""
        listings: list[NormalizedListing] = []
        now = self._clock()
        self.last_errors = {}
        active = self._active(self._live, query)
        self.last_searched = [a.record.id for a in active]
        due = []
        for adapter in active:
            key = (adapter.record.id, *query.cache_key())
            hit = self._cache.get(key)
            if hit and hit[0] > now:
                listings.extend(hit[1])
            else:
                due.append((adapter, key))
        if due:
            pool = ThreadPoolExecutor(max_workers=min(8, len(due)))
            futures = {pool.submit(a.search, query): (a, key) for a, key in due}
            done, pending = wait(futures, timeout=self.timeout)
            for fut in pending:  # slow provider: report it, never wait on it
                adapter, _ = futures[fut]
                self.errors[adapter.record.id] = self.last_errors[adapter.record.id] = "Timeout"
                log.warning("provider %s failed: no answer within %ss", adapter.record.id, self.timeout)
            for fut in done:
                adapter, key = futures[fut]
                try:
                    found = fut.result()
                except Exception as exc:  # one provider failing must not break the others
                    self.errors[adapter.record.id] = self.last_errors[adapter.record.id] = describe_failure(adapter.record.id, exc)
                    continue
                self.errors.pop(adapter.record.id, None)
                self._cache[key] = (now + adapter.record.cache_ttl, found)
                listings.extend(found)
            pool.shutdown(wait=False, cancel_futures=True)
        if convert:
            listings = [in_currency(item, convert) for item in listings]
        return rank(dedupe(listings), sort, query.preferences)

    def lookup(self, provider_id: str, external_id: str, query: ListingQuery) -> NormalizedListing | None:
        """Read one listing again, fresh. None when the provider no longer offers it.

        Raises LookupError when the provider is unknown or switched off, so a caller can
        tell "gone" from "could not check".
        """
        adapter = self.live_adapter(provider_id)
        if adapter is None or not self.enabled(adapter.record):
            raise LookupError(provider_id)
        own = getattr(adapter, "lookup", None)
        if own is not None:
            return own(external_id, query)
        return next((x for x in adapter.search(query) if x.external_id == external_id), None)

    def cards(self, query: ListingQuery) -> list[dict]:
        out = []
        for adapter in self._active(self._links, query):
            card = adapter.card(query)
            if card:
                out.append({"provider": adapter.record.name, "provider_id": adapter.record.id, **card})
        return out

    def records(self) -> list[ProviderRecord]:
        return [a.record for a in [*self._live, *self._links]]

    def names(self) -> list[str]:
        return [r.name for r in self.records() if self.enabled(r)]


registry = ProviderRegistry()
__all__ = ["ListingQuery", "NormalizedListing", "ProviderRecord", "ProviderRegistry", "registry", "rank", "dedupe", "replace"]
