"""Everything about one hotel for the stay detail screen (B4): rooms, photos, reviews, booking links.

Built from LiteAPI's hotel data, live rates for the dates and recent guest reviews: free calls only,
run side by side. Other sites are offered as links (their own search, dates filled in), never as a
paid price lookup. Prices come back in the traveller's currency; an amount the provider returns in
another currency is converted at the published rate. The provider's name is never shown to
travellers. Missing fields become None or empty lists, never made-up values.
"""

import html
import re
import time
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from decimal import Decimal
from json import dumps
from urllib.parse import quote, urlencode

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.services.fx import converter
from app.services.liteapi import _money

HOTEL_TTL = 24 * 3600

_hotel_cache: dict[str, tuple[float, dict]] = {}


def _text(value) -> str | None:
    """HTML from the provider as plain text with paragraph breaks kept."""
    if not isinstance(value, str) or not value.strip():
        return None
    value = re.sub(r"<\s*(br|/p|/li|/h\d)\s*/?>", "\n", value, flags=re.I)
    value = re.sub(r"<li[^>]*>", "• ", value, flags=re.I)
    value = html.unescape(re.sub(r"<[^>]+>", "", value))
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in value.splitlines()]
    out = "\n".join(line for line in lines if line)
    return out or None


def _get(client: httpx.Client, path: str, params: dict) -> dict:
    s = get_settings()
    resp = client.get(f"{s.liteapi_base_url}{path}", params=params, headers={"X-API-Key": s.liteapi_api_key or "", "accept": "application/json"}, timeout=10)
    resp.raise_for_status()
    return resp.json()


def _hotel(client: httpx.Client, hotel_id: str) -> dict:
    hit = _hotel_cache.get(hotel_id)
    if hit and time.time() - hit[0] < HOTEL_TTL:
        return hit[1]
    data = _get(client, "/data/hotel", {"hotelId": hotel_id, "timeout": 8}).get("data") or {}
    _hotel_cache[hotel_id] = (time.time(), data)
    return data


def _reviews(client: httpx.Client, hotel_id: str, limit: int = 8) -> dict:
    payload = _get(client, "/data/reviews", {"hotelId": hotel_id, "limit": limit, "timeout": 6})
    items = []
    for r in payload.get("data") or []:
        score = r.get("averageScore")
        items.append({
            "score": score, "name": r.get("name"), "country": (r.get("country") or "").upper() or None,
            "type": r.get("type"), "date": (r.get("date") or "")[:10] or None, "headline": _text(r.get("headline")),
            "pros": _text(r.get("pros")), "cons": _text(r.get("cons")),
        })
    return {"total": payload.get("total") or len(items), "items": items}


def _rates(client: httpx.Client, hotel_id: str, start: date, end: date, guests: int, rooms: int, currency: str, nationality: str) -> list[dict]:
    s = get_settings()
    body = {
        "hotelIds": [hotel_id], "checkin": start.isoformat(), "checkout": end.isoformat(), "currency": currency,
        "guestNationality": nationality, "occupancies": [{"adults": max(1, guests)} for _ in range(max(1, rooms))],
        "roomMapping": True, "timeout": 8,
    }
    resp = client.post(f"{s.liteapi_base_url}/hotels/rates", json=body, headers={"X-API-Key": s.liteapi_api_key or "", "accept": "application/json"}, timeout=12)
    resp.raise_for_status()
    entry = next((e for e in resp.json().get("data") or [] if str(e.get("hotelId")) == hotel_id), None)
    offers = []
    for room in (entry or {}).get("roomTypes") or []:
        rates = room.get("rates") or []
        first = rates[0] if rates else {}
        offer = room.get("offerRetailRate")
        offer = offer[0] if isinstance(offer, list) and offer else offer if isinstance(offer, dict) else {}
        amount, cur = _money(offer.get("amount")), offer.get("currency")
        if amount is None:
            total = ((first.get("retailRate") or {}).get("total") or [{}])[0]
            amount, cur = _money(total.get("amount")), total.get("currency")
        if amount is None:
            continue
        policy = first.get("cancellationPolicies") or {}
        tag = policy.get("refundableTag")
        deadline = min((str(p.get("cancelTime")) for p in policy.get("cancelPolicyInfos") or [] if p.get("cancelTime")), default=None)
        taxes = [t for t in (first.get("retailRate") or {}).get("taxesAndFees") or [] if t and t.get("included") is False]
        offers.append({
            "room_id": first.get("mappedRoomId") or room.get("mappedRoomId"),
            "offer_id": room.get("offerId"),
            "name": first.get("name") or "Room", "board": first.get("boardName"),
            "refundable": True if tag == "RFN" else False if tag == "NRFN" else None,
            "cancel_by": deadline[:16] if tag == "RFN" and deadline else None,
            "amount": str(amount), "currency": cur, "max_occupancy": first.get("maxOccupancy"),
            "pay_at_hotel": sum((_money(t.get("amount")) or Decimal(0)) for t in taxes) or None,
            "perks": [p.get("name") for p in first.get("perks") or [] if p.get("name")][:4],
        })
    offers.sort(key=lambda o: Decimal(o["amount"]))
    for o in offers:
        if o["pay_at_hotel"] is not None:
            o["pay_at_hotel"] = str(o["pay_at_hotel"])
    return offers



def offer_url(offer_id: str | None, currency: str) -> str | None:
    """'Book this room': the white-label checkout for that exact offer, which it prebooks itself (no paid call here)."""
    domain = get_settings().liteapi_booking_domain
    if not domain or not offer_id:
        return None
    return f"https://{domain.strip('/')}/booking?" + urlencode({"offerId": offer_id, "currency": currency})


def book_links(
    name: str, city: str | None, start: date | None, end: date | None, guests: int, rooms: int, hotel_id: str, address: str | None = None,
) -> list[dict]:
    """Each site opened on this hotel with the dates filled in. The booking happens there.

    Links go straight to the site (no affiliate redirect in front), so the phone opens the
    site's own app when it is installed: a redirect would land in the browser first. Booking.com
    keeps its own `aid`. Without the sites' own hotel ids (not available for free) Booking.com,
    Expedia, Hotels.com and Agoda open their search on this hotel's name and city; Google opens
    the hotel's place in Google Maps, which shows its prices from several sites.
    """
    text = ", ".join(x for x in (name, city) if x)
    links: list[dict] = []
    domain = get_settings().liteapi_booking_domain
    if domain and start and end:
        occ = b64encode(dumps([{"adults": max(1, guests)} for _ in range(max(1, rooms))]).encode()).decode()
        url = f"https://{domain.strip('/')}/hotels/{quote(hotel_id)}?" + urlencode({"checkin": start.isoformat(), "checkout": end.isoformat(), "occupancies": occ})
        links.append({"provider_id": "vyago", "provider": "Vyago", "url": url})
    dates_b = {"checkin": start.isoformat(), "checkout": end.isoformat()} if start and end else {}
    booking = {"ss": text, **dates_b, "group_adults": guests, "no_rooms": rooms}
    if get_settings().booking_affiliate_id:
        booking["aid"] = get_settings().booking_affiliate_id
    dates_e = {"startDate": start.isoformat(), "endDate": end.isoformat()} if start and end else {}
    agoda = {"textToSearch": text, **({"checkIn": start.isoformat(), "checkOut": end.isoformat()} if start and end else {}), "rooms": rooms, "adults": guests}
    place = ", ".join(x for x in (name, address or city) if x)
    for pid, label, url in (
        ("booking", "Booking.com", "https://www.booking.com/searchresults.html?" + urlencode(booking)),
        ("expedia", "Expedia", "https://www.expedia.com/Hotel-Search?" + urlencode({"destination": text, **dates_e, "adults": guests, "rooms": rooms})),
        ("hotels", "Hotels.com", "https://www.hotels.com/Hotel-Search?" + urlencode({"destination": text, **dates_e, "adults": guests, "rooms": rooms})),
        ("agoda", "Agoda", "https://www.agoda.com/search?" + urlencode(agoda)),
        ("google_maps", "Google Maps", "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": place})),
    ):
        links.append({"provider_id": pid, "provider": label, "url": url})
    return links


def _beds(room: dict) -> str | None:
    beds = [f"{b.get('quantity') or 1} {str(b.get('bedType') or 'bed').lower()}" for b in room.get("bedTypes") or [] if b]
    joiner = " or " if room.get("bedRelation") == "OR" else " and "
    return joiner.join(beds) or None


def _room_cards(hotel: dict, offers: list[dict]) -> list[dict]:
    """Room types with their photos and details, each carrying its bookable offers (cheapest first)."""
    by_id = {str(r.get("id")): r for r in hotel.get("rooms") or [] if r.get("id") is not None}
    by_name = {str(r.get("roomName") or "").strip().lower(): r for r in by_id.values()}
    cards: dict[str, dict] = {}
    for o in offers:
        room = by_id.get(str(o["room_id"])) if o["room_id"] is not None else None
        room = room or by_name.get(o["name"].strip().lower())
        key = str(room.get("id")) if room else f"name:{o['name'].strip().lower()}"
        if key not in cards:
            cards[key] = _room(room, o["name"])
        cards[key]["offers"].append({k: v for k, v in o.items() if k != "room_id"})
    if not offers:  # no dates or nothing free: still show what the rooms are like
        for room in list(by_id.values())[:12]:
            cards[str(room.get("id"))] = _room(room, room.get("roomName") or "Room")
    out = list(cards.values())
    out.sort(key=lambda c: (not c["offers"], Decimal(c["offers"][0]["amount"]) if c["offers"] else Decimal(0)))
    return out


def _room(room: dict | None, fallback: str) -> dict:
    room = room or {}
    photos = sorted(room.get("photos") or [], key=lambda p: (not p.get("mainPhoto"), -(p.get("score") or 0)))
    size = room.get("roomSizeSquare")
    return {
        "name": room.get("roomName") or fallback,
        "description": _text(room.get("description")),
        "size": f"{size:g} {room.get('roomSizeUnit') or 'm²'}".replace("m2", "m²") if isinstance(size, int | float) and size > 0 else None,
        "max_occupancy": room.get("maxOccupancy"),
        "beds": _beds(room),
        "amenities": [a.get("name") for a in sorted(room.get("roomAmenities") or [], key=lambda a: a.get("sort") or 0) if a.get("name")][:12],
        "photos": [p.get("hd_url") or p.get("url") for p in photos if p.get("hd_url") or p.get("url")][:8],
        "offers": [],
    }


def details(
    session: Session, hotel_id: str, start: date | None, end: date | None, guests: int, rooms: int, currency: str, nationality: str,
    client: httpx.Client | None = None,
) -> dict:
    client = client or httpx.Client()
    dated = bool(start and end and end > start)
    with ThreadPoolExecutor(max_workers=3) as pool:
        hotel_f = pool.submit(_hotel, client, hotel_id)
        reviews_f = pool.submit(_reviews, client, hotel_id)
        rates_f = pool.submit(_rates, client, hotel_id, start, end, guests, rooms, currency, nationality) if dated else None
    hotel = hotel_f.result()  # without the hotel itself there is nothing to show: let the error through
    problems: list[str] = []
    try:
        reviews = reviews_f.result()
    except (httpx.HTTPError, ValueError):
        reviews, problems = {"total": 0, "items": []}, [*problems, "reviews"]
    try:
        offers = rates_f.result() if rates_f else []
    except (httpx.HTTPError, ValueError):
        offers, problems = [], [*problems, "rates"]
    to_home = converter(session, currency)
    for o in offers:
        amount, cur, changed = to_home(Decimal(o["amount"]), o["currency"])
        if changed:
            o["converted_from"] = {"amount": o["amount"], "currency": o["currency"]}
            if o["pay_at_hotel"] is not None:
                o["pay_at_hotel"] = str(to_home(Decimal(o["pay_at_hotel"]), o["currency"])[0])
            o["amount"], o["currency"] = str(amount), cur
        else:
            o["converted_from"] = None
    offers.sort(key=lambda o: Decimal(o["amount"]))

    images = sorted(hotel.get("hotelImages") or [], key=lambda i: (not i.get("defaultImage"), i.get("order") or 0))
    photos = [i.get("urlHd") or i.get("url") for i in images if i.get("urlHd") or i.get("url")][:30]
    if not photos and hotel.get("main_photo"):
        photos = [hotel["main_photo"]]
    times = hotel.get("checkinCheckoutTimes") or {}
    sentiment = hotel.get("sentiment_analysis") or {}
    location = hotel.get("location") or {}
    facilities = [f for f in hotel.get("hotelFacilities") or [] if isinstance(f, str)] or [f.get("name") for f in hotel.get("facilities") or [] if f.get("name")]
    for o in offers:
        o["book_url"] = offer_url(o.pop("offer_id", None), currency)
    room_cards = _room_cards(hotel, offers)
    cheapest = next((c["offers"][0] for c in room_cards if c["offers"]), None)
    nights = (end - start).days if dated else None
    return {
        "hotel_id": hotel_id,
        "name": hotel.get("name"),
        "description": _text(hotel.get("hotelDescription")),
        "address": ", ".join(x for x in (hotel.get("address"), hotel.get("city")) if x) or None,
        "city": hotel.get("city"),
        "stars": hotel.get("starRating"),
        "rating": hotel.get("rating"),
        "review_count": hotel.get("reviewCount") or reviews["total"] or None,
        "latitude": location.get("latitude"),
        "longitude": location.get("longitude"),
        "photos": photos,
        "facilities": facilities[:40],
        "check_in": " to ".join(x for x in (times.get("checkin_start"), times.get("checkin_end")) if x) or None,
        "check_out": times.get("checkout"),
        "important_info": _text(hotel.get("hotelImportantInformation")),
        "highlights": {
            "pros": [p for p in sentiment.get("pros") or [] if isinstance(p, str)][:6],
            "cons": [c for c in sentiment.get("cons") or [] if isinstance(c, str)][:6],
            "categories": [{"name": c.get("name"), "rating": c.get("rating")} for c in sentiment.get("categories") or [] if c.get("name")][:8],
        },
        "rooms": room_cards,
        "nights": nights,
        "cheapest": cheapest,
        "reviews": reviews,
        "book": book_links(
            hotel.get("name") or "", hotel.get("city"), start if dated else None, end if dated else None, guests, rooms, hotel_id,
            hotel.get("address"),
        ),
        "unavailable": problems,
        "checked_at": datetime.now(UTC).isoformat(),
    }
