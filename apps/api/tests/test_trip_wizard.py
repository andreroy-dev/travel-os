import os
import tempfile
from datetime import date, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402


def _login(c, email):
    r = c.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "W"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_wizard_preview_and_create():
    with TestClient(create_app()) as c:
        h = _login(c, "wizard-owner@t.test")
        future = date.today() + timedelta(days=30)
        r = c.get(
            "/api/v1/travel-spaces/preview",
            params={"start_date": future.isoformat(), "end_date": (future + timedelta(days=14)).isoformat(), "country_code": "es"},
            headers=h,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "planning" and body["nights"] == 14 and body["days"] == 15
        assert body["schengen"] is True and body["currency"] == "EUR"
        none = c.get("/api/v1/travel-spaces/preview", headers=h).json()
        assert none["status"] == "planning" and none["nights"] is None and none["schengen"] is False
        past = date.today() - timedelta(days=20)
        done = c.get(
            "/api/v1/travel-spaces/preview",
            params={"start_date": past.isoformat(), "end_date": (past + timedelta(days=3)).isoformat()},
            headers=h,
        ).json()
        assert done["status"] == "completed"
        bad = c.get(
            "/api/v1/travel-spaces/preview",
            params={"start_date": future.isoformat(), "end_date": past.isoformat()},
            headers=h,
        )
        assert bad.status_code == 422

        made = c.post(
            "/api/v1/travel-spaces",
            json={
                "title": "Spain in March", "start_date": future.isoformat(), "end_date": (future + timedelta(days=14)).isoformat(),
                "destination_name": "Spain", "country_code": "ES", "start_mode": "both",
            },
            headers=h,
        )
        assert made.status_code == 201, made.text
        out = made.json()
        assert out["status"] == "planning" and out["currency"] == "EUR"
        assert out["start_mode"] == "both" and out["date_mode"] == "fixed"

        flex = c.post("/api/v1/travel-spaces", json={"title": "Someday", "approx_month": "2027-05", "currency": "jpy"}, headers=h).json()
        assert flex["status"] == "planning" and flex["date_mode"] == "flexible" and flex["currency"] == "JPY"
        open_ended = c.post("/api/v1/travel-spaces", json={"title": "Open"}, headers=h).json()
        assert open_ended["date_mode"] == "open_ended" and open_ended["currency"] is None

        patched = c.patch(f"/api/v1/travel-spaces/{out['id']}", json={"currency": "usd", "start_mode": "booked"}, headers=h).json()
        assert patched["currency"] == "USD" and patched["start_mode"] == "booked"
        assert c.post("/api/v1/travel-spaces", json={"title": "x", "start_mode": "nope"}, headers=h).status_code == 422
