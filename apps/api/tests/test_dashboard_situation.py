import os
import tempfile
from datetime import UTC, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402


def _auth(client, email):
    token = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "D"}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_home_reports_long_stay_facts_from_saved_records():
    today = datetime.now(UTC).date()
    with TestClient(create_app()) as client:
        h = _auth(client, "home@travelos.test")
        space = client.post(
            "/api/v1/travel-spaces",
            json={
                "title": "Berlin",
                "kind": "long_stay",
                "status": "active",
                "start_date": (today - timedelta(days=10)).isoformat(),
                "end_date": (today + timedelta(days=80)).isoformat(),
            },
            headers=h,
        ).json()
        client.post(
            "/api/v1/bookings",
            json={
                "travel_space_id": space["id"],
                "category": "accommodation",
                "provider": "Flat",
                "starts_at": f"{(today - timedelta(days=10)).isoformat()}T15:00:00",
                "ends_at": f"{(today + timedelta(days=20)).isoformat()}T11:00:00",
                "details": {"property_name": "Kreuzberg flat"},
            },
            headers=h,
        )
        client.post("/api/v1/packing", json={"travel_space_id": space["id"], "label": "Adapter"}, headers=h)

        home = client.get("/api/v1/dashboard", headers=h).json()
        assert home["mode"] == "long_stay"
        s = home["situation"]
        assert s["day_number"] == 11 and s["total_days"] == 91
        assert s["tonight"]["title"] == "Kreuzberg flat" and s["tonight"]["night_index"] == 11
        assert s["nights"]["total"] == 90 and s["nights"]["covered"] == 30
        assert s["nights"]["gaps"][0]["nights"] == 60
        assert s["packing"] == {"total": 1, "packed": 0}
        assert s["bookings"]["confirmed"] == 1


def test_home_at_home_lists_upcoming_trips():
    today = datetime.now(UTC).date()
    with TestClient(create_app()) as client:
        h = _auth(client, "athome@travelos.test")
        client.post(
            "/api/v1/travel-spaces",
            json={
                "title": "Lisbon",
                "status": "upcoming",
                "start_date": (today + timedelta(days=40)).isoformat(),
                "end_date": (today + timedelta(days=45)).isoformat(),
            },
            headers=h,
        )
        home = client.get("/api/v1/dashboard", headers=h).json()
        assert home["situation"]["upcoming"][0]["title"] == "Lisbon"
        assert home["situation"]["upcoming"][0]["days_until"] == 40


def test_gap_search_links_open_providers_with_the_dates():
    with TestClient(create_app()) as client:
        h = _auth(client, "links@travelos.test")
        space = client.post(
            "/api/v1/travel-spaces",
            json={"title": "Austria", "destination_name": "Vienna", "start_date": "2027-03-01", "end_date": "2027-03-09"},
            headers=h,
        ).json()
        body = client.get(
            f"/api/v1/travel-spaces/{space['id']}/stay-search?start=2027-03-05&end=2027-03-07", headers=h
        ).json()
        assert body["city"] == "Vienna"
        booking = next(link for link in body["links"] if link["provider"] == "Booking.com")["url"]
        assert "ss=Vienna" in booking and "checkin=2027-03-05" in booking and "checkout=2027-03-07" in booking
        other = client.get(
            f"/api/v1/travel-spaces/{space['id']}/stay-search?start=2027-03-05&end=2027-03-07&city=Linz", headers=h
        ).json()
        assert other["city"] == "Linz"
        bad = client.get(f"/api/v1/travel-spaces/{space['id']}/stay-search?start=2027-03-07&end=2027-03-05", headers=h)
        assert bad.status_code == 422


def test_trip_summary_counts_booking_prices_and_drops_cancelled_ones():
    with TestClient(create_app()) as client:
        h = _auth(client, "costs@travelos.test")
        space = client.post(
            "/api/v1/travel-spaces", json={"title": "Costs", "start_date": "2027-05-01", "end_date": "2027-05-05"}, headers=h
        ).json()

        def book(price, currency):
            return client.post(
                "/api/v1/bookings",
                json={
                    "travel_space_id": space["id"], "category": "accommodation", "provider": "H",
                    "starts_at": "2027-05-01T15:00:00", "ends_at": "2027-05-03T11:00:00",
                    "price_amount": price, "price_currency": currency,
                },
                headers=h,
            ).json()

        book("200.00", "EUR")
        b = book("50.50", "EUR")
        book("10000", "INR")
        summary = client.get(f"/api/v1/travel-spaces/{space['id']}/summary", headers=h).json()
        assert summary["booked_costs"] == [
            {"currency": "EUR", "amount": "250.50", "count": 2},
            {"currency": "INR", "amount": "10000.00", "count": 1},
        ]
        client.patch(f"/api/v1/bookings/{b['id']}", json={"status": "cancelled"}, headers=h)
        summary = client.get(f"/api/v1/travel-spaces/{space['id']}/summary", headers=h).json()
        assert summary["booked_costs"][0] == {"currency": "EUR", "amount": "200.00", "count": 1}
        assert summary["nights"]["covered"] == 2


def test_today_follows_the_phone_time_zone():
    from datetime import UTC, datetime, timedelta

    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app()) as client:
        token = client.post(
            "/api/v1/auth/dev-login", json={"email": "zone@travelos.test", "display_name": "Z"}
        ).json()["access_token"]
        h = {"Authorization": f"Bearer {token}"}
        today = datetime.now(UTC).date()
        space = client.post(
            "/api/v1/travel-spaces",
            json={
                "title": "Zones",
                "start_date": (today - timedelta(days=3)).isoformat(),
                "end_date": (today + timedelta(days=5)).isoformat(),
            },
            headers=h,
        ).json()
        url = f"/api/v1/travel-spaces/{space['id']}/summary"
        ahead = client.get(url, headers={**h, "X-Timezone": "Pacific/Kiritimati"}).json()
        behind = client.get(url, headers={**h, "X-Timezone": "Pacific/Pago_Pago"}).json()
        ignored = client.get(url, headers={**h, "X-Timezone": "Not/AZone"}).json()
        assert ahead["day_number"] > behind["day_number"]
        assert ignored["day_number"] is not None


def test_home_names_the_place_you_are_in_today():
    today = datetime.now(UTC).date()

    def day(n):
        return (today + timedelta(days=n)).isoformat()

    with TestClient(create_app()) as client:
        h = _auth(client, "where@travelos.test")
        space = client.post(
            "/api/v1/travel-spaces",
            json={"title": "Italy summer", "status": "active", "start_date": day(-6), "end_date": day(5)},
            headers=h,
        ).json()
        for label, start, end in (
            ("Via Roma 1, 00184 Rome, Italy", -6, -2),
            ("Via Tornabuoni 3, 50123 Florence, Italy", -2, 3),
        ):
            r = client.post(
                "/api/v1/bookings",
                json={
                    "travel_space_id": space["id"],
                    "category": "accommodation",
                    "provider": "Hotel",
                    "location_label": label,
                    "starts_at": f"{day(start)}T15:00:00",
                    "ends_at": f"{day(end)}T11:00:00",
                },
                headers=h,
            )
            assert r.status_code in (200, 201), r.text
        s = client.get("/api/v1/dashboard", headers=h).json()["situation"]
        assert s["day_number"] == 7
        assert s["current_place"] == "Florence"

        # After the last hotel, the arrival point of the latest flight is used.
        client.post(
            "/api/v1/bookings",
            json={
                "travel_space_id": space["id"],
                "category": "flight",
                "provider": "Air",
                "starts_at": f"{day(0)}T08:00:00",
                "details": {"segments": [{"origin": "FLR", "destination": "Naples"}]},
            },
            headers=h,
        )
        s = client.get("/api/v1/dashboard", headers=h).json()["situation"]
        assert s["current_place"] == "Florence"  # tonight's hotel still wins


def test_home_switches_to_a_chosen_trip():
    today = datetime.now(UTC).date()
    with TestClient(create_app()) as client:
        h = _auth(client, "switch@travelos.test")

        def trip(title, start, end):
            return client.post(
                "/api/v1/travel-spaces",
                json={
                    "title": title, "status": "upcoming",
                    "start_date": (today + timedelta(days=start)).isoformat(),
                    "end_date": (today + timedelta(days=end)).isoformat(),
                },
                headers=h,
            ).json()

        trip("Goa", 10, 14)
        germany = trip("Germany", 60, 70)
        assert client.get("/api/v1/dashboard", headers=h).json()["travel_space"]["title"] == "Goa"

        chosen = client.get(f"/api/v1/dashboard?travel_space_id={germany['id']}", headers=h).json()
        assert chosen["travel_space"]["title"] == "Germany"
        assert chosen["mode"] in ("planning", "upcoming")
        assert chosen["situation"]["days_until"] == 60

        # Someone else's trip is ignored: home falls back to the current one.
        other = _auth(client, "switch-other@travelos.test")
        theirs = client.get(f"/api/v1/dashboard?travel_space_id={germany['id']}", headers=other).json()
        assert theirs["travel_space"] is None
