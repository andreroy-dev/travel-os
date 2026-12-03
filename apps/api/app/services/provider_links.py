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


# --- More link providers (PRD v4 A4). Plain search URLs: no price, no availability. -------
# Affiliate wrapping (Travelpayouts, INRDeals, Cuelinks) is added per provider once the
# account exists; nothing here is verified as tracking until then.


def _place(q: ListingQuery) -> str:
    return (q.destination or q.query).strip()


def _agoda(q: ListingQuery) -> str | None:
    if not (_place(q) and q.start_date and q.end_date):
        return None
    return "https://www.agoda.com/search?" + urlencode(
        {"city": _place(q), "checkIn": q.start_date.isoformat(), "checkOut": q.end_date.isoformat(), "adults": q.guests, "rooms": 1}
    )


def _trip_com(q: ListingQuery) -> str | None:
    return "https://www.trip.com/hotels/list?" + urlencode({"cityName": _place(q), **({"checkin": q.start_date.isoformat(), "checkout": q.end_date.isoformat()} if q.start_date and q.end_date else {})}) if _place(q) else None


def _hostelworld(q: ListingQuery) -> str | None:
    return f"https://www.hostelworld.com/s?{urlencode({'q': _place(q)})}" if _place(q) else None


def _omio(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination):
        return None
    params = {"departureCity": q.origin, "arrivalCity": q.destination}
    if q.start_date:
        params["outboundDate"] = q.start_date.isoformat()
    return "https://www.omio.com/search?" + urlencode(params)


def _twelve_go(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination):
        return None
    return f"https://12go.asia/en/travel/{quote(q.origin.lower())}/{quote(q.destination.lower())}"


def _skyscanner(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination):
        return None
    when = q.start_date.strftime("%y%m%d") if q.start_date else ""
    return f"https://www.skyscanner.com/transport/flights/{quote(q.origin.lower())}/{quote(q.destination.lower())}/{when}"


def _makemytrip(q: ListingQuery) -> str | None:
    return "https://www.makemytrip.com/hotels/hotel-listing/?" + urlencode({"city": _place(q)}) if _place(q) else None


def _cleartrip(q: ListingQuery) -> str | None:
    return "https://www.cleartrip.com/hotels/results?" + urlencode({"q": _place(q)}) if _place(q) else None


IN = ("IN",)
for _id, _name, _cat, _kind, _build, _regions in [
    ("agoda", "Agoda", "stay", "hotels, strong in Asia", _agoda, ()),
    ("trip_com", "Trip.com", "stay", "hotels and apartments", _trip_com, ()),
    ("hostelworld", "Hostelworld", "stay", "hostels", _hostelworld, ()),
    ("makemytrip", "MakeMyTrip", "stay", "hotels in India", _makemytrip, IN),
    ("cleartrip", "Cleartrip", "stay", "hotels in India", _cleartrip, IN),
    ("skyscanner", "Skyscanner", "flight", "compare fares", _skyscanner, ()),
    ("omio", "Omio", "ground", "trains, buses and flights in Europe and the US", _omio, ()),
    ("12go", "12Go", "ground", "trains, buses and ferries in Asia", _twelve_go, ()),
]:
    registry.register(_SearchLink(ProviderRecord(id=_id, name=_name, category=_cat, regions=_regions), _kind, _build))
