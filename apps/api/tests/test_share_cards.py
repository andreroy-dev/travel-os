import json
import os
import re
import tempfile
import uuid
from datetime import UTC, datetime

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import Booking, BookingCategory, BookingSourceKind, TravelSpace  # noqa: E402
from app.services.share_cards import centroid, country_name, haversine_km, route_km  # noqa: E402

API = "/api/v1"
BANNED_KEYS = re.compile(r"hotel|property|address|street|booking|confirmation|seat|flightnumber|provider|notes", re.I)
COORD = re.compile(r"\d{1,3}\.\d{4,}")


def _login(c: TestClient, email: str) -> dict:
    r = c.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "Maya Example"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _keys(value, out: list[str]) -> list[str]:
    if isinstance(value, dict):
        for k, v in value.items():
            out.append(k)
            _keys(v, out)
    elif isinstance(value, list):
        for v in value:
            _keys(v, out)
    return out


def test_sample_route_distance_matches_the_fixture():
    stops = [
        {"lat": 38.72, "lon": -9.14}, {"lat": 41.01, "lon": 28.98}, {"lat": 35.68, "lon": 139.69},
        {"lat": 35.01, "lon": 135.77}, {"lat": 34.68, "lon": 135.80}, {"lat": 34.69, "lon": 135.50},
    ]
    assert route_km(stops) == 12610
    assert round(haversine_km((0, 0), (0, 1))) == 111


def test_country_names_and_city_centroids():
    assert country_name("jp") == "Japan" and country_name("TR") == "Türkiye" and country_name(None) == ""
    lisbon = centroid("Lisbon", "PT")
    assert lisbon is not None and abs(lisbon[0] - 38.7) < 0.5
    assert centroid("Nowhere-ville", "PT") is None


def test_trip_card_is_allowlisted_and_counts_the_route():
    with TestClient(create_app()) as c:
        h = _login(c, "share-card@t.test")
        space = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "Lisbon to Tokyo",
                "start_date": "2027-04-03",
                "end_date": "2027-04-16",
                "cities": [
                    {"name": "Lisbon", "country_code": "PT", "nights": 2},
                    {"name": "Istanbul", "country_code": "TR", "nights": 2},
                    {"name": "Tokyo", "country_code": "JP", "nights": 9},
                ],
            },
            headers=h,
        ).json()
        sid = space["id"]
        with Session(get_engine()) as s:
            owner = s.get(TravelSpace, uuid.UUID(sid)).user_id
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(sid),
                category=BookingCategory.flight, provider="Secret Air", source=BookingSourceKind.gmail,
                confirmation_reference="ZX9Q2K", starts_at=datetime(2027, 4, 5, 9, 15, tzinfo=UTC),
                location_label="Hotel Avenida, Rua Augusta 12, Lisbon", latitude=38.711234, longitude=-9.139876,
                details={"segments": [{"flight_number": "TK1760"}]}, seats=["14C"],
            ))
            s.commit()

        r = c.get(f"{API}/share-cards/trip/{sid}", headers=h)
        assert r.status_code == 200, r.text
        card = r.json()
        assert card["title"] == "Lisbon to Tokyo"
        assert card["days"] == 14 and card["nights"] == 13
        assert card["countries"] == 3 and card["cities"] >= 3
        assert card["flights"] == 1 and card["status"] == "verified"
        assert [s["city"] for s in card["stops"]][:2] == ["Lisbon", "Istanbul"]
        assert card["distanceKm"] > 10000

        # Nothing private: no banned keys, no booking values, no precise coordinates outside stops.
        assert not [k for k in _keys(card, []) if BANNED_KEYS.search(k)]
        raw = json.dumps(card)
        for secret in ("ZX9Q2K", "TK1760", "14C", "Secret Air", "Avenida", "Augusta", "09:15"):
            assert secret not in raw
        without_stops = json.dumps({k: v for k, v in card.items() if k != "stops"})
        assert not COORD.search(without_stops)
        for stop in card["stops"]:
            assert set(stop) == {"city", "countryCode", "countryName", "lat", "lon", "nights"}
            assert stop["lat"] is None or round(stop["lat"], 2) == stop["lat"]


def test_trip_card_needs_access_and_marks_undated_trips_as_draft():
    with TestClient(create_app()) as c:
        owner = _login(c, "share-owner@t.test")
        stranger = _login(c, "share-stranger@t.test")
        sid = c.post(f"{API}/travel-spaces", json={"title": "Someday Porto"}, headers=owner).json()["id"]
        assert c.get(f"{API}/share-cards/trip/{sid}", headers=stranger).status_code == 404
        card = c.get(f"{API}/share-cards/trip/{sid}", headers=owner).json()
        assert card["status"] == "draft" and card["days"] == 0 and card["distanceKm"] == 0
        assert c.get(f"{API}/share-cards/trip/{uuid.uuid4()}", headers=owner).status_code == 404


def test_map_card_is_allowlisted():
    with TestClient(create_app()) as c:
        h = _login(c, "share-map@t.test")
        stranger = _login(c, "share-map-stranger@t.test")
        sid = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "Lisbon to Tokyo",
                "start_date": "2027-04-03",
                "end_date": "2027-04-16",
                "cities": [
                    {"name": "Lisbon", "country_code": "PT", "nights": 2},
                    {"name": "Istanbul", "country_code": "TR", "nights": 2},
                    {"name": "Tokyo", "country_code": "JP", "nights": 9},
                ],
            },
            headers=h,
        ).json()["id"]
        with Session(get_engine()) as s:
            owner = s.get(TravelSpace, uuid.UUID(sid)).user_id
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(sid),
                category=BookingCategory.flight, provider="Hotel Avenida", source=BookingSourceKind.gmail,
                confirmation_reference="QQ7781", starts_at=datetime(2027, 4, 3, 15, 0, tzinfo=UTC),
                location_label="Rua Augusta 12, Lisbon", latitude=38.711234, longitude=-9.139876,
            ))
            s.commit()

        assert c.get(f"{API}/share-cards/map/{sid}", headers=stranger).status_code == 404
        r = c.get(f"{API}/share-cards/map/{sid}", headers=h)
        assert r.status_code == 200, r.text
        card = r.json()
        assert set(card) == {"tripId", "title", "startDate", "endDate", "days", "distanceKm", "cities", "countries", "status"}
        assert card["days"] == 14 and card["distanceKm"] > 10000 and card["status"] == "verified"
        assert [x["code"] for x in card["countries"]] == ["PT", "TR", "JP"]
        assert card["countries"][1]["name"] == "Türkiye"
        assert [x["name"] for x in card["cities"]][:2] == ["Lisbon", "Istanbul"]

        assert not [k for k in _keys(card, []) if BANNED_KEYS.search(k)]
        raw = json.dumps(card)
        for secret in ("QQ7781", "Avenida", "Augusta", "15:00", "711234"):
            assert secret not in raw
        assert not COORD.search(json.dumps({k: v for k, v in card.items() if k != "cities"}))
        for city in card["cities"]:
            assert set(city) == {"name", "countryCode", "lat", "lon"}
            for v in (city["lat"], city["lon"]):
                assert v is None or round(v, 2) == v


def test_geo_countries_returns_cached_outlines():
    with TestClient(create_app()) as c:
        h = _login(c, "share-geo@t.test")
        r = c.get(f"{API}/geo/countries?codes=jp,PT,PT", headers=h)
        assert r.status_code == 200, r.text
        assert r.headers["cache-control"] == "public, max-age=31536000, immutable"
        body = r.json()
        assert body["type"] == "FeatureCollection"
        assert [f["id"] for f in body["features"]] == ["JP", "PT"]
        for f in body["features"]:
            assert set(f["properties"]) == {"code", "name"}
            assert f["geometry"]["type"] in {"Polygon", "MultiPolygon"}
        assert body["features"][1]["properties"]["name"] == "Portugal"
        # Same code set in another order hits the in-process cache and returns identical bytes.
        again = c.get(f"{API}/geo/countries?codes=PT,JP", headers=h)
        assert again.content == r.content

        assert c.get(f"{API}/geo/countries?codes=PT,ZZ", headers=h).status_code == 422
        assert c.get(f"{API}/geo/countries?codes=PTX", headers=h).status_code == 422
        assert c.get(f"{API}/geo/countries?codes=,,", headers=h).status_code == 422
        too_many = ",".join(sorted(json.loads(open("app/data/countries.json", encoding="utf-8").read()))[:61])
        assert c.get(f"{API}/geo/countries?codes={too_many}", headers=h).status_code == 422
        assert c.get(f"{API}/geo/countries?codes=PT").status_code == 401


def _trip(c: TestClient, h: dict, title: str, start: str | None, end: str | None, cities: list[tuple[str, str]]) -> str:
    body = {"title": title, "cities": [{"name": n, "country_code": cc, "nights": 2} for n, cc in cities]}
    if start:
        body["start_date"], body["end_date"] = start, end
    r = c.post(f"{API}/travel-spaces", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def test_rarity_pct_rounds_down_with_a_floor_and_a_threshold():
    from app.services.share_cards import RARITY_MIN_TRAVELLERS, rarity_pct

    assert RARITY_MIN_TRAVELLERS == 1000
    assert rarity_pct(5, 999) is None
    assert rarity_pct(119, 1000) == 11
    assert rarity_pct(1, 5000) == 1
    assert rarity_pct(0, 5000) == 1
    assert rarity_pct(1000, 1000) == 100
    assert rarity_pct(1, 3, minimum=1) == 33


def test_new_country_card_counts_first_visits_and_is_allowlisted(monkeypatch):
    from app.services import share_cards as svc

    with TestClient(create_app()) as c:
        h = _login(c, "share-newcountry@t.test")
        stranger = _login(c, "share-newcountry-stranger@t.test")
        assert c.put(f"{API}/preferences", json={"home_country": "PT"}, headers=h).status_code == 200
        spain = _trip(c, h, "Home and Spain", "2025-03-01", "2025-03-08", [("Porto", "PT"), ("Madrid", "ES")])
        sid = _trip(c, h, "Japan", "2026-04-02", "2026-04-12", [("Tokyo", "JP"), ("Kyoto", "JP")])
        korea = _trip(c, h, "Back to Japan, then Korea", "2026-06-01", "2026-06-09", [("Osaka", "JP"), ("Seoul", "KR")])
        peru = _trip(c, h, "Someday Peru", None, None, [("Lima", "PE")])
        with Session(get_engine()) as s:
            owner = s.get(TravelSpace, uuid.UUID(sid)).user_id
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(sid),
                category=BookingCategory.flight, provider="Hotel Gracery", source=BookingSourceKind.gmail,
                confirmation_reference="JP4411", starts_at=datetime(2026, 4, 2, 9, 0, tzinfo=UTC),
                location_label="1-19-1 Kabukicho, Tokyo", latitude=35.694512, longitude=139.701234,
                details={"segments": [{"flight_number": "NH212"}]}, seats=["31A"],
            ))
            s.commit()

        r = c.get(f"{API}/share-cards/new-country/jp", headers=h)
        assert r.status_code == 200, r.text
        card = r.json()
        assert set(card) == {
            "countryCode", "countryName", "ordinal", "month", "year", "firstCity", "rarityPct", "visitedCodes", "status",
        }
        # Home country (PT) is left out and the draft trip (PE) never unlocks.
        assert card["visitedCodes"] == ["ES", "JP", "KR"]
        assert (card["countryCode"], card["countryName"], card["ordinal"]) == ("JP", "Japan", 2)
        assert (card["firstCity"], card["month"], card["year"]) == ("Tokyo", "April", 2026)
        assert card["status"] == "verified"
        # Fewer active travellers than the threshold: rarity stays hidden.
        assert card["rarityPct"] is None
        assert c.get(f"{API}/share-cards/new-country/KR", headers=h).json()["ordinal"] == 3

        assert not [k for k in _keys(card, []) if BANNED_KEYS.search(k)]
        raw = json.dumps(card)
        for secret in ("JP4411", "Gracery", "Kabukicho", "NH212", "31A", "694512"):
            assert secret not in raw
        assert not COORD.search(raw)

        for code in ("PT", "PE", "FR", "ZZ", "JPN", "1A"):
            assert c.get(f"{API}/share-cards/new-country/{code}", headers=h).status_code == 404
        assert c.get(f"{API}/share-cards/new-country/JP", headers=stranger).status_code == 404
        assert c.get(f"{API}/share-cards/new-country/JP").status_code == 401

        # Entry point: which countries each trip unlocked. Repeat visits, home and drafts unlock nothing.
        unlocked = {t: c.get(f"{API}/share-cards/trip/{t}/new-countries", headers=h) for t in (spain, sid, korea, peru)}
        assert {t: r.json() for t, r in unlocked.items()} == {
            spain: {"countryCodes": ["ES"]}, sid: {"countryCodes": ["JP"]}, korea: {"countryCodes": ["KR"]}, peru: {"countryCodes": []},
        }
        assert c.get(f"{API}/share-cards/trip/{sid}/new-countries", headers=stranger).status_code in (403, 404)

        monkeypatch.setattr(svc, "RARITY_MIN_TRAVELLERS", 1)
        pct = c.get(f"{API}/share-cards/new-country/JP", headers=h).json()["rarityPct"]
        assert isinstance(pct, int) and 1 <= pct <= 100


def test_tier_progress_and_continent_table():
    from app.services.share_cards import CONTINENTS, TIERS, tier_progress

    assert TIERS == {"countries": (10, 25, 50), "daysAbroad": (100, 250, 500), "continents": (2, 4, 6)}
    assert tier_progress("countries", 9) == {"tier": None, "tiersEarned": [], "nextTarget": 10}
    assert tier_progress("countries", 10) == {"tier": "bronze", "tiersEarned": ["bronze"], "nextTarget": 25}
    assert tier_progress("countries", 25) == {"tier": "silver", "tiersEarned": ["bronze", "silver"], "nextTarget": 50}
    assert tier_progress("daysAbroad", 499)["tier"] == "silver"
    assert tier_progress("daysAbroad", 500) == {"tier": "gold", "tiersEarned": ["bronze", "silver", "gold"], "nextTarget": None}
    assert tier_progress("continents", 1)["tier"] is None
    assert tier_progress("continents", 6)["tier"] == "gold"
    known = json.loads(open("app/data/countries.json", encoding="utf-8").read())
    assert set(CONTINENTS) == set(known)
    assert len(set(CONTINENTS.values())) == 7
    assert (CONTINENTS["JP"], CONTINENTS["PT"], CONTINENTS["AQ"], CONTINENTS["BR"]) == ("Asia", "Europe", "Antarctica", "South America")


def test_milestone_cards_are_allowlisted_and_find_where_each_tier_was_crossed():
    with TestClient(create_app()) as c:
        h = _login(c, "share-milestone@t.test")
        stranger = _login(c, "share-milestone-stranger@t.test")
        assert c.put(f"{API}/preferences", json={"home_country": "PT"}, headers=h).status_code == 200
        europe = [("Porto", "PT"), ("Madrid", "ES"), ("Paris", "FR"), ("Rome", "IT"), ("Berlin", "DE"), ("Amsterdam", "NL"),
                  ("Brussels", "BE"), ("London", "GB"), ("Dublin", "IE"), ("Zurich", "CH"), ("Vienna", "AT")]
        tour = _trip(c, h, "Big Europe tour", "2025-01-01", "2025-01-20", europe)
        japan = _trip(c, h, "Japan", "2026-04-02", "2026-04-12", [("Tokyo", "JP")])
        usa = _trip(c, h, "Summer in New York", "2026-06-01", "2026-09-30", [("New York", "US")])
        draft = _trip(c, h, "Someday Peru", None, None, [("Lima", "PE")])
        _trip(c, h, "Next year Brazil", "2027-05-01", "2027-05-30", [("Rio de Janeiro", "BR")])
        with Session(get_engine()) as s:
            owner = s.get(TravelSpace, uuid.UUID(japan)).user_id
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(japan),
                category=BookingCategory.flight, provider="Hotel Gracery", source=BookingSourceKind.gmail,
                confirmation_reference="JP4411", starts_at=datetime(2026, 4, 2, 9, 0, tzinfo=UTC),
                location_label="1-19-1 Kabukicho, Tokyo", latitude=35.694512, longitude=139.701234,
                details={"segments": [{"flight_number": "NH212"}]}, seats=["31A"],
            ))
            s.commit()

        cards = {}
        for kind in ("countries", "continents", "daysAbroad"):
            r = c.get(f"{API}/share-cards/milestone/{kind}", headers=h)
            assert r.status_code == 200, r.text
            cards[kind] = r.json()
            assert set(cards[kind]) == {"kind", "tier", "value", "nextTarget", "earnedMonth", "earnedPlace", "tiersEarned"}

        # Home (PT), the draft (PE) and the future trip (BR) never count.
        assert cards["countries"] == {
            "kind": "countries", "tier": "bronze", "value": 12, "nextTarget": 25,
            "earnedMonth": "January 2025", "earnedPlace": "Austria", "tiersEarned": ["bronze"],
        }
        # Europe is home; Asia is the first new continent, North America the third.
        assert cards["continents"]["value"] == 3 and cards["continents"]["tier"] == "bronze"
        assert (cards["continents"]["earnedPlace"], cards["continents"]["earnedMonth"]) == ("Asia", "April 2026")
        # 18 days abroad in Europe (two home nights in Porto skipped) + 11 in Japan, so day 100 is day 71 in New York.
        days = cards["daysAbroad"]
        assert days["value"] == 18 + 11 + 122 and days["tier"] == "bronze" and days["nextTarget"] == 250
        assert (days["earnedPlace"], days["earnedMonth"]) == ("New York", "August 2026")

        for card in cards.values():
            assert not [k for k in _keys(card, []) if BANNED_KEYS.search(k)]
            raw = json.dumps(card)
            for secret in ("JP4411", "Gracery", "Kabukicho", "NH212", "31A", "694512"):
                assert secret not in raw
            assert not COORD.search(raw)

        # Entry point: the trip where each badge's highest tier was crossed.
        kinds = {t: c.get(f"{API}/share-cards/trip/{t}/milestones", headers=h).json() for t in (tour, japan, usa, draft)}
        assert kinds == {
            tour: {"kinds": ["countries"]}, japan: {"kinds": ["continents"]}, usa: {"kinds": ["daysAbroad"]},
            draft: {"kinds": []},
        }
        assert c.get(f"{API}/share-cards/trip/{tour}/milestones", headers=stranger).status_code in (403, 404)

        assert c.get(f"{API}/share-cards/milestone/planets", headers=h).status_code == 404
        assert c.get(f"{API}/share-cards/milestone/countries", headers=stranger).status_code == 404
        assert c.get(f"{API}/share-cards/milestone/countries").status_code == 401


def _stats(**over) -> dict:
    base = {
        "nightsPerCity": 2.0, "cities": 4, "countries": 2, "trips": 2, "shortTrips": 0, "avgTripKm": 1200,
        "rail": 0, "flights": 0, "segments": 0, "earlyShare": None,
    }
    return {**base, **over}


def test_wrapped_personality_rules_match_in_order():
    from app.services.share_cards import personality

    slow = personality(_stats(nightsPerCity=3.1, rail=7, flights=3, segments=10, earlyShare=0.65))
    assert slow["name"] == "The Slow Explorer"
    assert slow["line"] == "3.1 nights per city · trains over flights 7 to 3"
    assert slow["traits"] == [
        {"label": "Pace", "value": "Slow", "position": 0.7},
        {"label": "Getting around", "value": "Rail-first", "position": 0.7},
        {"label": "Days out", "value": "Early starts", "position": 0.65},
    ]
    # Slow wins over everything else that also matches.
    assert personality(_stats(nightsPerCity=3, shortTrips=5, avgTripKm=9000, rail=9, segments=9))["name"] == "The Slow Explorer"
    hopper = personality(_stats(nightsPerCity=1.5, cities=6))
    assert hopper["name"] == "The City Hopper" and hopper["line"] == "6 cities · 1.5 nights per city"
    assert personality(_stats(nightsPerCity=1.5, cities=5))["name"] == "The Curious Traveller"
    weekender = personality(_stats(nightsPerCity=1.5, cities=5, shortTrips=3, trips=4))
    assert weekender["name"] == "The Weekender" and weekender["line"] == "3 trips of 3 days or less · 4 trips in all"
    hauler = personality(_stats(avgTripKm=8000, countries=3))
    assert hauler["name"] == "The Long Hauler" and hauler["line"] == "8,000 km per trip · 3 countries"
    assert personality(_stats(avgTripKm=7999))["name"] == "The Curious Traveller"
    rail = personality(_stats(rail=6, flights=2, segments=10))
    assert rail["name"] == "The Rail Romantic" and rail["line"] == "60% of journeys by rail · trains over flights 6 to 2"
    assert personality(_stats(rail=5, flights=2, segments=10))["name"] == "The Curious Traveller"
    curious = personality(_stats())
    assert curious["name"] == "The Curious Traveller" and curious["line"] == "2 countries · 4 cities"
    # No transport legs or day starts: the tracks sit in the middle.
    assert [t["position"] for t in curious["traits"]][1:] == [0.5, 0.5]
    assert personality(_stats(nightsPerCity=0.5))["traits"][0] == {"label": "Pace", "value": "Fast", "position": 0.0}
    assert personality(_stats(nightsPerCity=9))["traits"][0] == {"label": "Pace", "value": "Slow", "position": 1.0}


def test_wrapped_opens_on_the_first_of_december_and_never_for_the_future():
    from datetime import date

    from app.services.share_cards import wrapped_available

    assert wrapped_available(2025, date(2026, 3, 1))
    assert not wrapped_available(2026, date(2026, 11, 30))
    assert wrapped_available(2026, date(2026, 12, 1))
    assert not wrapped_available(2027, date(2026, 12, 31))
    assert not wrapped_available(1999, date(2026, 12, 31))


def test_wrapped_card_is_allowlisted_and_splits_the_year_by_date():
    from datetime import date

    from app.models.memories import MemoryPhoto
    from app.services import share_cards as svc

    with TestClient(create_app()) as c:
        h = _login(c, "share-wrapped@t.test")
        other = _login(c, "share-wrapped-other@t.test")
        assert c.put(f"{API}/preferences", json={"home_country": "PT"}, headers=h).status_code == 200
        japan = _trip(c, h, "New Year in Japan", "2024-12-28", "2025-01-06", [("Tokyo", "JP"), ("Kyoto", "JP")])
        spain = _trip(c, h, "Spain by train", "2025-04-10", "2025-04-14", [("Madrid", "ES"), ("Barcelona", "ES")])
        _trip(c, h, "Home in Porto", "2025-06-01", "2025-06-05", [("Porto", "PT")])
        _trip(c, h, "Someday Peru", None, None, [("Lima", "PE")])
        _trip(c, h, "Iceland next year", "2026-03-01", "2026-03-04", [("Reykjavik", "IS")])
        other_trip = _trip(c, other, "Not mine", "2025-04-10", "2025-04-12", [("Rome", "IT")])
        ids = {}
        with Session(get_engine()) as s:
            owner = s.get(TravelSpace, uuid.UUID(spain)).user_id
            stranger = s.get(TravelSpace, uuid.UUID(other_trip)).user_id
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(spain),
                category=BookingCategory.train, provider="Secret Rail", source=BookingSourceKind.gmail,
                confirmation_reference="ES7781", starts_at=datetime(2025, 4, 12, 6, 0, tzinfo=UTC), timezone="Europe/Madrid",
                location_label="Hotel Atocha, Calle Mayor 3, Madrid", latitude=40.416775, longitude=-3.703790,
                seats=["12A"],
            ))
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(japan),
                category=BookingCategory.flight, provider="Secret Air", source=BookingSourceKind.gmail,
                confirmation_reference="JP9001", starts_at=datetime(2025, 1, 6, 13, 0, tzinfo=UTC), timezone="Asia/Tokyo",
                details={"segments": [{"flight_number": "NH203"}]}, seats=["40K"],
            ))
            for key, uid, sid, taken in (
                ("madrid", owner, spain, date(2025, 4, 11)),
                ("kyoto", owner, japan, date(2025, 1, 3)),
                ("old", owner, japan, date(2024, 12, 29)),
                ("rome", stranger, other_trip, date(2025, 4, 11)),
            ):
                photo = MemoryPhoto(
                    id=uuid.uuid4(), user_id=uid, travel_space_id=uuid.UUID(sid), asset_key=f"asset-{key}",
                    filename=f"IMG_{key}.jpg", taken_on=taken, place_label="Hotel Secret, Rua Augusta 12",
                    latitude=40.416775, longitude=-3.703790, caption="Room 404",
                )
                s.add(photo)
                ids[key] = str(photo.id)
            s.commit()

        r = c.get(f"{API}/share-cards/wrapped/2025", headers=h)
        assert r.status_code == 200, r.text
        card = r.json()
        assert set(card) == {
            "year", "countries", "cities", "daysAway", "trips", "topDestinations", "daysPerMonth", "personality", "photos",
        }
        # Japan counts only its 2025 days (1-6 January); home Porto, the draft and next year's trip never count.
        assert (card["year"], card["countries"], card["trips"], card["daysAway"]) == (2025, 2, 2, 11)
        assert card["daysPerMonth"] == [6, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0]
        assert card["topDestinations"] == [
            {"countryCode": "JP", "countryName": "Japan", "days": 6},
            {"countryCode": "ES", "countryName": "Spain", "days": 5},
        ]
        assert set(card["personality"]) == {"name", "line", "traits"}
        assert [t["label"] for t in card["personality"]["traits"]] == ["Pace", "Getting around", "Days out"]
        assert card["personality"]["traits"][1]["position"] == 0.5  # one train, one flight
        assert card["personality"]["traits"][2]["position"] == 0.5  # 08:00 in Madrid early, 22:00 in Tokyo late
        # Photos: only this person's own photos from this year's days.
        assert card["photos"] == {
            "totals": ids["kyoto"], "topDestination": ids["kyoto"], "busiestMonth": ids["kyoto"], "personality": ids["madrid"],
        }
        assert ids["rome"] not in json.dumps(card) and ids["old"] not in json.dumps(card)

        assert not [k for k in _keys(card, []) if BANNED_KEYS.search(k)]
        raw = json.dumps(card)
        for secret in ("ES7781", "JP9001", "Secret", "Atocha", "Calle", "Augusta", "NH203", "12A", "40K", "Room 404", "IMG_"):
            assert secret not in raw
        assert not COORD.search(raw)

        assert c.get(f"{API}/share-cards/wrapped/2023", headers=h).status_code == 404  # nothing that year
        assert c.get(f"{API}/share-cards/wrapped/1999", headers=h).status_code == 404
        assert c.get(f"{API}/share-cards/wrapped/2999", headers=h).status_code == 404
        assert c.get(f"{API}/share-cards/wrapped/twenty", headers=h).status_code == 422
        assert c.get(f"{API}/share-cards/wrapped/2025", headers=other).json()["countries"] == 1
        assert c.get(f"{API}/share-cards/wrapped/2025").status_code == 401

        with Session(get_engine()) as s:
            # The current year opens on 1 December.
            assert svc.wrapped_card(s, owner, 2025, today=date(2025, 11, 30)) is None
            december = svc.wrapped_card(s, owner, 2025, today=date(2025, 12, 1))
            assert december is not None and december["daysAway"] == 11
            assert december == card
