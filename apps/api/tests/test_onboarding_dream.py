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
    assert data["flights"] and data["live"] == {"flights": True, "itinerary": False}
    assert data["itinerary"]["tiles"] == []


def test_partial_saves_keep_the_chosen_currency():
    with TestClient(create_app()) as client:
        h = _login(client, "currency@travelos.test")
        assert client.put("/api/v1/preferences", json={"home_currency": "inr"}, headers=h).json()["home_currency"] == "INR"
        client.put("/api/v1/preferences", json={"dream_destination": "Kyoto"}, headers=h)
        assert client.get("/api/v1/preferences", headers=h).json()["home_currency"] == "INR"
