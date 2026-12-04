import os
import tempfile
from datetime import date, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services.permits import permit_status  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "P"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def test_permit_status_states():
    today = date(2026, 12, 4)
    assert (
        permit_status(today + timedelta(days=200), today + timedelta(days=110), None, today)[
            "state"
        ]
        == "valid"
    )
    assert (
        permit_status(today + timedelta(days=60), today - timedelta(days=1), None, today)["state"]
        == "renewal_open"
    )
    assert (
        permit_status(today + timedelta(days=10), today - timedelta(days=80), None, today)["state"]
        == "expiring"
    )
    assert (
        permit_status(today - timedelta(days=1), today - timedelta(days=91), None, today)["state"]
        == "expired"
    )
    half = permit_status(date(2027, 1, 1), date(2026, 10, 1), date(2026, 1, 1), date(2026, 7, 2))
    assert 0.49 < half["progress"] < 0.51


def test_permit_crud_reminder_and_privacy():
    with TestClient(create_app()) as client:
        owner = _login(client, "perm-owner@t.test")
        other = _login(client, "perm-other@t.test")
        space = client.post(
            f"{API}/travel-spaces",
            json={"title": "Nuremberg", "kind": "long_stay"},
            headers=owner,
        ).json()["id"]

        empty = client.get(
            f"{API}/living/permit", params={"travel_space_id": space}, headers=owner
        ).json()
        assert empty["permit"] is None and empty["schengen_applies"] is True

        valid_until = date.today() + timedelta(days=20)
        r = client.put(
            f"{API}/living/permit",
            json={
                "travel_space_id": space,
                "valid_until": valid_until.isoformat(),
                "country_code": "de",
            },
            headers=owner,
        )
        assert r.status_code == 200
        body = r.json()
        assert body["permit"]["country_code"] == "DE"
        assert body["permit"]["state"] == "expiring"
        assert body["schengen_applies"] is False
        assert body["permit"]["renewal_opens_on"] == (valid_until - timedelta(days=90)).isoformat()

        # Upsert, not a second row.
        again = client.put(
            f"{API}/living/permit",
            json={
                "travel_space_id": space,
                "valid_until": (date.today() + timedelta(days=400)).isoformat(),
            },
            headers=owner,
        ).json()
        assert again["permit"]["state"] == "valid"

        bad = client.put(
            f"{API}/living/permit",
            json={
                "travel_space_id": space,
                "valid_until": "2027-05-31",
                "renewal_opens_on": "2027-06-30",
            },
            headers=owner,
        )
        assert bad.status_code == 422

        # Reminder appears for an expiring permit.
        client.put(
            f"{API}/living/permit",
            json={"travel_space_id": space, "valid_until": valid_until.isoformat()},
            headers=owner,
        )
        kinds = [n["kind"] for n in client.get(f"{API}/reminders", headers=owner).json()]
        assert "permit" in kinds

        # Someone outside the trip cannot read or write it.
        assert (
            client.get(
                f"{API}/living/permit", params={"travel_space_id": space}, headers=other
            ).status_code
            == 404
        )

        assert (
            client.delete(
                f"{API}/living/permit", params={"travel_space_id": space}, headers=owner
            ).status_code
            == 204
        )
        assert (
            client.get(
                f"{API}/living/permit", params={"travel_space_id": space}, headers=owner
            ).json()["permit"]
            is None
        )
