import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from datetime import datetime  # noqa: E402
from decimal import Decimal  # noqa: E402

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services import onboarding_preview  # noqa: E402
from app.services.providers import NormalizedListing  # noqa: E402


def _login(client, email="dream@travelos.test"):
    token = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "D"}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_dream_destination_saves_and_onboarding_done_completes_without_passport():
    with TestClient(create_app()) as client:
        h = _login(client)
        body = {"home_country": "in", "dream_destination": "  Kyoto   Japan ", "dream_country": "jp", "onboarding_done": True}
        data = client.put("/api/v1/preferences", json=body, headers=h).json()
        assert (data["dream_destination"], data["dream_country"]) == ("Kyoto Japan", "JP")
        assert data["onboarding_complete"] is True
        client.put("/api/v1/preferences", json={"checklist_dismissed": True}, headers=h)
        assert client.get("/api/v1/preferences", headers=h).json()["checklist_dismissed"] is True


def test_not_done_without_passport_or_done_flag():
    with TestClient(create_app()) as client:
        h = _login(client, "half@travelos.test")
        data = client.put("/api/v1/preferences", json={"home_country": "IN"}, headers=h).json()
        assert data["onboarding_complete"] is False


def test_preview_needs_a_destination_and_a_two_letter_country():
    with TestClient(create_app()) as client:
        h = _login(client, "prev@travelos.test")
        assert client.get("/api/v1/onboarding/preview", headers=h).status_code == 422
        assert client.get("/api/v1/onboarding/preview?destination=Kyoto&country=Japan", headers=h).status_code == 422


def test_preview_picks_the_cheapest_months_and_survives_provider_failure(monkeypatch):
    def flight(price, day):
        return NormalizedListing(provider="aviasales_live", external_id=f"{day}", name="BOM → KIX", category="flight",
                                 price_amount=Decimal(price), price_currency="USD", start_at=datetime.fromisoformat(f"{day}T08:00:00"))

    def fake_search(query, sort="best", convert=None):
        if query.category != "flight":
            raise RuntimeError("down")
        return [flight("500", query.start_date.strftime("%Y-%m") + "-10"), flight("300" if query.start_date.month % 2 else "450", query.start_date.strftime("%Y-%m") + "-20")]

    monkeypatch.setattr(onboarding_preview.registry, "search", fake_search)
    monkeypatch.setattr(onboarding_preview.aviasales, "iata", lambda place, country=None: {"Kyoto": "KIX"}.get(place, place if place and len(place) == 3 else "BOM"))
    monkeypatch.setattr("app.services.itinerary_draft.registry.search", fake_search)
    with TestClient(create_app()) as client:
        h = _login(client, "prev2@travelos.test")
        client.put("/api/v1/preferences", json={"home_country": "IN", "nearest_airport": "bom"}, headers=h)
        data = client.get("/api/v1/onboarding/preview?destination=Kyoto&country=JP", headers=h).json()
    assert len(data["best_days"]) == 3
    prices = [Decimal(b["price"]) for b in data["best_days"]]
    assert prices == sorted(prices) and prices[0] == Decimal("300")
    assert data["flights"] and data["live"] == {"flights": True, "itinerary": False, "stays": False}
    assert data["itinerary"]["tiles"] == []


def test_partial_saves_keep_the_chosen_currency():
    with TestClient(create_app()) as client:
        h = _login(client, "currency@travelos.test")
        assert client.put("/api/v1/preferences", json={"home_currency": "inr"}, headers=h).json()["home_currency"] == "INR"
        client.put("/api/v1/preferences", json={"dream_destination": "Kyoto"}, headers=h)
        assert client.get("/api/v1/preferences", headers=h).json()["home_currency"] == "INR"


def _fake_listings(monkeypatch, seen):
    from app.services.providers import NormalizedListing

    def fake_search(query, sort="best", convert=None):
        if query.category == "flight":
            return []
        seen.append((query.category, query.query))
        return [NormalizedListing(provider="google_places", external_id=f"{query.query}-{n}", name=f"{query.query} #{n}",
                                  category=query.category) for n in range(6)]

    monkeypatch.setattr(onboarding_preview.registry, "search", fake_search)
    monkeypatch.setattr("app.services.itinerary_draft.registry.search", fake_search)
    monkeypatch.setattr(onboarding_preview.aviasales, "iata", lambda place, country=None: None)


def _preview(client, h, prefs):
    client.put("/api/v1/preferences", json={"home_country": "IN", **prefs}, headers=h)
    return client.get("/api/v1/onboarding/preview?destination=Lisbon&country=PT", headers=h).json()


def test_preview_follows_pace_interests_and_diet(monkeypatch):
    from datetime import date

    seen: list = []
    _fake_listings(monkeypatch, seen)
    with TestClient(create_app()) as client:
        relaxed = _preview(client, _login(client, "pace1@travelos.test"), {"pace": "relaxed", "trip_length": "weekend"})
        packed = _preview(client, _login(client, "pace2@travelos.test"),
                          {"pace": "packed", "trip_length": "week", "interests": ["Museums", "Hiking"],
                           "food_preferences": ["vegan"], "budget_level": "luxury"})
    per_day = lambda data, day: [t for t in data["itinerary"]["tiles"] if t["day"] == day and t["tab"] != "stay"]  # noqa: E731
    first = relaxed["itinerary"]["start"]
    assert len(per_day(relaxed, first)) == 2 and relaxed["itinerary"]["days"] == 3
    assert len(per_day(packed, packed["itinerary"]["start"])) == 4 and packed["itinerary"]["days"] == 6
    # "About a week" is six nights.
    assert (date.fromisoformat(packed["dates"]["end"]) - date.fromisoformat(packed["dates"]["start"])).days == 6 == packed["dates"]["nights"]
    queries = [q for _, q in seen]
    assert "museums in Lisbon" in queries and "hiking in Lisbon" in queries
    assert "luxury vegan restaurants in Lisbon" in queries


def test_preview_dates_are_worked_out_from_today_when_there_are_no_fares(monkeypatch):
    from datetime import date

    _fake_listings(monkeypatch, [])
    with TestClient(create_app()) as client:
        data = _preview(client, _login(client, "dates@travelos.test"), {"trip_length": "weekend"})
    start = date.fromisoformat(data["dates"]["start"])
    assert data["dates"]["source"] == "estimate"
    assert start.weekday() == 4 and (start - date.today()).days >= 21
    assert (date.fromisoformat(data["dates"]["end"]) - start).days == 2 == data["dates"]["nights"]


def test_onboarding_events_are_recorded_and_validated():
    from sqlalchemy import func, select

    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    from app.models.entities import OnboardingEvent

    with TestClient(create_app()) as client:
        h = _login(client, "events@travelos.test")
        assert client.post("/api/v1/onboarding/events", json={"step": "interests", "action": "reached"}, headers=h).status_code == 204
        assert client.post("/api/v1/onboarding/events", json={"step": "interests", "action": "skipped"}, headers=h).status_code == 204
        assert client.post("/api/v1/onboarding/events", json={"step": "Bad Step", "action": "reached"}, headers=h).status_code == 422
        assert client.post("/api/v1/onboarding/events", json={"step": "x", "action": "exploded"}, headers=h).status_code == 422
    with Session(get_engine()) as session:
        assert session.scalar(select(func.count()).select_from(OnboardingEvent)) >= 2
