"""Search links that open a provider's own site with the city and dates filled in.

PRD 2.3: Travel OS hands the traveller to the provider; the booking happens there and
is imported afterwards. These links carry no price or availability, so nothing here
can be mistaken for a listing. Affiliate IDs, when configured, are appended (PRD 2.6).
"""

from datetime import date
from urllib.parse import quote, urlencode

from app.core.config import get_settings

DISCLOSURE = "Opens the provider's site. Travel OS doesn't make the booking and doesn't see prices."


def stay_search_links(city: str, check_in: date, check_out: date, guests: int = 1) -> list[dict]:
    city = city.strip()
    settings = get_settings()
    booking_params = {
        "ss": city,
        "checkin": check_in.isoformat(),
        "checkout": check_out.isoformat(),
        "group_adults": guests,
        "no_rooms": 1,
    }
    if settings.booking_affiliate_id:
        booking_params["aid"] = settings.booking_affiliate_id
    airbnb = {"checkin": check_in.isoformat(), "checkout": check_out.isoformat(), "adults": guests}
    return [
        {
            "provider": "Booking.com",
            "kind": "hotels and apartments",
            "url": f"https://www.booking.com/searchresults.html?{urlencode(booking_params)}",
        },
        {
            "provider": "Airbnb",
            "kind": "homes",
            "url": f"https://www.airbnb.com/s/{quote(city)}/homes?{urlencode(airbnb)}",
        },
        {
            "provider": "Google Hotels",
            "kind": "compare across sites",
            "url": "https://www.google.com/travel/search?"
            + urlencode({"q": f"hotels in {city} {check_in.isoformat()} to {check_out.isoformat()}"}),
        },
    ]


# --- Link adapters (registered with the provider registry) -------------------------------

from app.services.providers import ListingQuery, ProviderRecord, registry  # noqa: E402


class _StayLink:
    def __init__(self, index: int, record: ProviderRecord) -> None:
        self.index = index
        self.record = record

    def card(self, query: ListingQuery) -> dict | None:
        place = query.destination or query.query
        if not place.strip() or not query.start_date or not query.end_date:
            return None
        link = stay_search_links(place, query.start_date, query.end_date, query.guests)[self.index]
        return {"kind": link["kind"], "url": link["url"], "disclosure": DISCLOSURE}


class _SearchLink:
    def __init__(self, record: ProviderRecord, kind: str, build) -> None:
        self.record = record
        self.kind = kind
        self.build = build

    def card(self, query: ListingQuery) -> dict | None:
        url = self.build(query)
        return {"kind": self.kind, "url": url, "disclosure": DISCLOSURE} if url else None


def _flight_url(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination):
        return None
    text = f"flights from {q.origin} to {q.destination}" + (f" on {q.start_date.isoformat()}" if q.start_date else "")
    return "https://www.google.com/travel/flights?" + urlencode({"q": text})


def _activity_url(q: ListingQuery) -> str | None:
    place = (q.destination or q.query).strip()
    return f"https://www.viator.com/searchResults/all?{urlencode({'text': place})}" if place else None


def _gyg_url(q: ListingQuery) -> str | None:
    place = (q.destination or q.query).strip()
    return f"https://www.getyourguide.com/s/?{urlencode({'q': place})}" if place else None


for _i, (_id, _name, _kind) in enumerate(
    [("booking", "Booking.com", "hotels and apartments"), ("airbnb", "Airbnb", "homes"), ("google_hotels", "Google Hotels", "compare across sites")]
):
    registry.register(_StayLink(_i, ProviderRecord(id=_id, name=_name, category="stay")))
registry.register(_SearchLink(ProviderRecord(id="google_flights", name="Google Flights", category="flight"), "compare fares", _flight_url))
registry.register(_SearchLink(ProviderRecord(id="viator", name="Viator", category="activity"), "tours and activities", _activity_url))
registry.register(_SearchLink(ProviderRecord(id="getyourguide", name="GetYourGuide", category="activity"), "tours and activities", _gyg_url))
