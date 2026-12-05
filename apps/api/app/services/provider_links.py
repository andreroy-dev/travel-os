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


# --- Affiliate wrapping (PRD v4 6.6 phase 1: Travelpayouts) ----------------------------
# A partner link is wrapped in a tp.media redirect when the marker, the project id (trs)
# and that partner's programme id are all set. Otherwise the plain link is returned, so a
# missing account never breaks a link. The card says whether the link is an affiliate link.

TP_PROGRAM_SETTING = {
    "booking": "tp_program_booking",
    "agoda": "tp_program_agoda",
    "trip_com": "tp_program_trip_com",
    "hostelworld": "tp_program_hostelworld",
    "omio": "tp_program_omio",
    "12go": "tp_program_12go",
    "getyourguide": "tp_program_getyourguide",
    "klook": "tp_program_klook",
}


def affiliate(provider_id: str, url: str) -> tuple[str, bool]:
    s = get_settings()
    program = getattr(s, TP_PROGRAM_SETTING.get(provider_id, ""), None) if provider_id in TP_PROGRAM_SETTING else None
    if url.startswith("https://www.google.com/"):
        program = None  # a web-search fallback is not the partner's page, so it can't carry their tag
    if not (s.travelpayouts_marker and s.travelpayouts_trs and program):
        tagged = provider_id == "booking" and bool(s.booking_affiliate_id)
        return url, tagged
    params = {"marker": s.travelpayouts_marker, "trs": s.travelpayouts_trs, "p": program, "u": url, "campaign_id": program}
    return "https://tp.media/r?" + urlencode(params), True


def _card(provider_id: str, kind: str, url: str) -> dict:
    link, tagged = affiliate(provider_id, url)
    return {"kind": kind, "url": link, "disclosure": DISCLOSURE, "affiliate": tagged}


class _StayLink:
    def __init__(self, index: int, record: ProviderRecord) -> None:
        self.index = index
        self.record = record

    def card(self, query: ListingQuery) -> dict | None:
        place = query.destination or query.query
        if not place.strip() or not query.start_date or not query.end_date:
            return None
        link = stay_search_links(place, query.start_date, query.end_date, query.guests)[self.index]
        return _card(self.record.id, link["kind"], link["url"])


class _SearchLink:
    def __init__(self, record: ProviderRecord, kind: str, build) -> None:
        self.record = record
        self.kind = kind
        self.build = build

    def card(self, query: ListingQuery) -> dict | None:
        url = self.build(query)
        return _card(self.record.id, self.kind, url) if url else None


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
    if not place:
        return None
    params = {"q": place}
    if q.start_date and q.end_date:
        params.update({"date_from": q.start_date.isoformat(), "date_to": q.end_date.isoformat()})
    return f"https://www.getyourguide.com/s/?{urlencode(params)}"


class _AviasalesLink(_SearchLink):
    def card(self, query: ListingQuery) -> dict | None:
        url = self.build(query)
        if not url:
            return None
        return {"kind": self.kind, "url": url, "disclosure": DISCLOSURE, "affiliate": bool(get_settings().travelpayouts_marker)}


for _i, (_id, _name, _kind) in enumerate(
    [("booking", "Booking.com", "hotels and apartments"), ("airbnb", "Airbnb", "homes"), ("google_hotels", "Google Hotels", "compare across sites")]
):
    registry.register(_StayLink(_i, ProviderRecord(id=_id, name=_name, category="stay")))
registry.register(_SearchLink(ProviderRecord(id="google_flights", name="Google Flights", category="flight"), "compare fares", _flight_url))
registry.register(_SearchLink(ProviderRecord(id="viator", name="Viator", category="activity"), "tours and activities", _activity_url))
registry.register(_SearchLink(ProviderRecord(id="getyourguide", name="GetYourGuide", category="activity"), "tours and activities", _gyg_url))


# --- More link providers (PRD v4 A4). Plain search URLs: no price, no availability. -------
# Travelpayouts partners are wrapped by `affiliate()` above once their programme id is set.
# India partners (MakeMyTrip, Cleartrip) need INRDeals or Cuelinks, which is not wired yet.


def _place(q: ListingQuery) -> str:
    return (q.destination or q.query).strip()


def _agoda(q: ListingQuery) -> str | None:
    if not (_place(q) and q.start_date and q.end_date):
        return None
    return "https://www.agoda.com/search?" + urlencode(
        {"city": _place(q), "checkIn": q.start_date.isoformat(), "checkOut": q.end_date.isoformat(), "adults": q.guests, "rooms": 1}
    )


def _trip_com(q: ListingQuery) -> str | None:
    if not _place(q):
        return None
    params = {"cityName": _place(q), "adult": max(1, q.guests), "crn": max(1, q.rooms)}
    if q.start_date and q.end_date:
        params.update({"checkin": q.start_date.isoformat(), "checkout": q.end_date.isoformat()})
    return "https://www.trip.com/hotels/list?" + urlencode(params)


def _hostelworld(q: ListingQuery) -> str | None:
    """Hostelworld has no public search URL that takes a bare city name: its search
    pages 404 and its city pages need continent and country slugs we don't hold. A
    web search for the city's Hostelworld page lands one tap away instead; guests and
    dates are picked on Hostelworld."""
    if not _place(q):
        return None
    return "https://www.google.com/search?" + urlencode({"q": f"hostelworld hostels in {_place(q)}"})


def _expedia_group_stay(domain: str):
    """Expedia and Hotels.com share one search page format."""

    def build(q: ListingQuery) -> str | None:
        if not (_place(q) and q.start_date and q.end_date):
            return None
        return f"https://www.{domain}/Hotel-Search?" + urlencode(
            {
                "destination": _place(q),
                "startDate": q.start_date.isoformat(),
                "endDate": q.end_date.isoformat(),
                "adults": max(1, q.guests),
                "rooms": max(1, q.rooms),
            }
        )

    return build


def _expedia_flights(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination and q.start_date):
        return None
    when = lambda d: d.strftime("%m/%d/%Y") + "TANYT"  # noqa: E731
    params = {"leg1": f"from:{q.origin},to:{q.destination},departure:{when(q.start_date)}", "passengers": f"adults:{max(1, q.guests)}", "mode": "search"}
    if q.end_date:
        params.update({"trip": "roundtrip", "leg2": f"from:{q.destination},to:{q.origin},departure:{when(q.end_date)}"})
    else:
        params["trip"] = "oneway"
    return "https://www.expedia.com/Flights-Search?" + urlencode(params)


def _kayak_flights(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination and q.start_date):
        return None
    dates = q.start_date.isoformat() + (f"/{q.end_date.isoformat()}" if q.end_date else "")
    return f"https://www.kayak.com/flights/{quote(q.origin)}-{quote(q.destination)}/{dates}/{max(1, q.guests)}adults"


def _trip_com_flights(q: ListingQuery) -> str | None:
    if not (q.origin and q.destination and q.start_date):
        return None
    params = {"dcity": q.origin.lower(), "acity": q.destination.lower(), "ddate": q.start_date.isoformat(), "quantity": max(1, q.guests)}
    if q.end_date:
        params.update({"rdate": q.end_date.isoformat(), "triptype": "rt"})
    else:
        params["triptype"] = "ow"
    return "https://www.trip.com/flights/showfarefirst?" + urlencode(params)


def _klook(q: ListingQuery) -> str | None:
    return "https://www.klook.com/search/result/?" + urlencode({"query": _place(q)}) if _place(q) else None


def _tripadvisor(q: ListingQuery) -> str | None:
    return "https://www.tripadvisor.com/Search?" + urlencode({"q": f"things to do in {_place(q)}"}) if _place(q) else None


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


def _aviasales(q: ListingQuery) -> str | None:
    """Aviasales search link; the marker is the affiliate tag (no tp.media wrapper needed)."""
    if not (q.origin and q.destination):
        return None
    params = {"origin": q.origin, "destination": q.destination}
    if q.start_date:
        params["depart_date"] = q.start_date.isoformat()
    if q.end_date:
        params["return_date"] = q.end_date.isoformat()
    marker = get_settings().travelpayouts_marker
    if marker:
        params["marker"] = marker
    return "https://www.aviasales.com/search?" + urlencode(params)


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
    ("expedia", "Expedia", "stay", "hotels and holiday rentals", _expedia_group_stay("expedia.com"), ()),
    ("hotels_com", "Hotels.com", "stay", "hotels, with reward nights", _expedia_group_stay("hotels.com"), ()),
    ("makemytrip", "MakeMyTrip", "stay", "hotels in India", _makemytrip, IN),
    ("cleartrip", "Cleartrip", "stay", "hotels in India", _cleartrip, IN),
    ("aviasales", "Aviasales", "flight", "compare fares", _aviasales, ()),
    ("skyscanner", "Skyscanner", "flight", "compare fares", _skyscanner, ()),
    ("kayak", "KAYAK", "flight", "compare fares", _kayak_flights, ()),
    ("expedia_flights", "Expedia", "flight", "flights, and flight + hotel deals", _expedia_flights, ()),
    ("trip_com_flights", "Trip.com", "flight", "flights, strong in Asia", _trip_com_flights, ()),
    ("klook", "Klook", "activity", "attractions and passes, strong in Asia", _klook, ()),
    ("tripadvisor", "Tripadvisor", "activity", "reviews and things to do", _tripadvisor, ()),
    ("omio", "Omio", "ground", "trains, buses and flights in Europe and the US", _omio, ()),
    ("12go", "12Go", "ground", "trains, buses and ferries in Asia", _twelve_go, ()),
]:
    _cls = _AviasalesLink if _id == "aviasales" else _SearchLink
    registry.register(_cls(ProviderRecord(id=_id, name=_name, category=_cat, regions=_regions, scope="regional" if _regions else "global"), _kind, _build))
