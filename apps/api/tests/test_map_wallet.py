import os
import tempfile
from datetime import UTC, datetime, timedelta
from decimal import Decimal

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/places.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services.money import even_split  # noqa: E402


def test_even_split_keeps_every_cent():
    shares = even_split(Decimal("10.00"), 3)
    assert shares == [Decimal("3.34"), Decimal("3.33"), Decimal("3.33")]
    assert sum(shares) == Decimal("10.00")


def test_map_wallet_and_split_use_only_saved_records():
    with TestClient(create_app()) as client:
        token = client.post(
            "/api/v1/auth/dev-login", json={"email": "map@travelos.test", "display_name": "Ada"}
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        space = client.post(
            "/api/v1/travel-spaces",
            json={"title": "Munich", "start_date": "2026-12-29", "end_date": "2027-01-06"},
            headers=headers,
        ).json()
        client.post(
            "/api/v1/bookings",
            json={
                "travel_space_id": space["id"],
                "category": "accommodation",
                "provider": "Hotel",
                "status": "confirmed",
                "location_label": "Hotel without a pin",
            },
            headers=headers,
        )
        client.post(
            "/api/v1/saved-places",
            json={"name": "Market", "travel_space_id": space["id"], "latitude": 48.13, "longitude": 11.57},
            headers=headers,
        )
        mapped = client.get(f"/api/v1/map/points?travel_space_id={space['id']}", headers=headers).json()
        assert [point["title"] for point in mapped["points"]] == ["Market"]
        assert "not connected" in mapped["routing_note"]
        spent = client.post(
            "/api/v1/living/expenses",
            json={
                "travel_space_id": space["id"],
                "name": "Dinner",
                "category": "groceries",
                "amount": "10.00",
                "currency": "EUR",
                "spent_on": "2026-12-30",
                "split_with": ["Ada", "Sam", "Jo"],
            },
            headers=headers,
        ).json()
        assert [row["amount"] for row in spent["splits"]] == ["3.34", "3.33", "3.33"]
        tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
        document = client.post(
            "/api/v1/wallet/documents",
            json={"kind": "passport", "title": "Passport", "expires_on": tomorrow},
            headers=headers,
        )
        assert document.status_code == 201
        reminders = client.get("/api/v1/reminders", headers=headers).json()
        assert any(note["kind"] == "document_expiry" and "Passport" in note["body"] for note in reminders)
        assert all("must" not in note["body"].lower() for note in reminders)


def test_trip_map_follows_the_itinerary_in_order_and_skips_flights():
    with TestClient(create_app()) as client:
        token = client.post(
            "/api/v1/auth/dev-login", json={"email": "route@travelos.test", "display_name": "Ro"}
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        sid = client.post(
            "/api/v1/travel-spaces",
            json={"title": "Germany", "start_date": "2099-05-01", "end_date": "2099-05-10"},
            headers=headers,
        ).json()["id"]

        def book(category, provider, starts, **extra):
            return client.post(
                "/api/v1/bookings",
                json={"travel_space_id": sid, "category": category, "provider": provider,
                      "status": "confirmed", "starts_at": starts, "ends_at": starts, **extra},
                headers=headers,
            )

        book("flight", "Air One", "2099-05-01T06:00:00Z", latitude=50.0, longitude=8.5)
        book("accommodation", "Berlin Hotel", "2099-05-06T14:00:00Z", latitude=52.52, longitude=13.4,
             details={"property_name": "Berlin Hotel"})
        book("accommodation", "Munich Hotel", "2099-05-02T14:00:00Z", latitude=48.14, longitude=11.58,
             details={"property_name": "Munich Hotel"})
        book("restaurant", "Table", "2099-05-03T19:00:00Z", latitude=48.15, longitude=11.57,
             details={"venue": "Hofbräu"})
        book("activity", "Tour", "2099-05-04T10:00:00Z", details={"address": "Marienplatz 1, Munich"})
        data = client.get(f"/api/v1/map/points?travel_space_id={sid}", headers=headers).json()
        assert [p["title"] for p in data["points"]] == ["Munich Hotel", "Hofbräu", "Berlin Hotel"]
        assert [p["order"] for p in data["points"]] == [1, 2, 3]
        assert [u["query"] for u in data["unlocated"]] == ["Marienplatz 1, Munich"]
