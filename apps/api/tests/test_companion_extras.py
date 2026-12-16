import os
import tempfile
from datetime import date, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"


def _login(client, email, name="Sam Traveller"):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": name}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _space(client, h, start, end):
    return client.post(f"{API}/travel-spaces", headers=h,
                       json={"title": "Munich", "kind": "holiday", "start_date": start.isoformat(), "end_date": end.isoformat()}).json()["id"]


def test_push_returns_a_change_that_undo_takes_back():
    with TestClient(create_app()) as client:
        h = _login(client, "undo-a@travelos.test")
        start = date.today() + timedelta(days=10)
        space = _space(client, h, start, start + timedelta(days=2))
        pushed = client.post(f"{API}/travel-spaces/{space}/planner/push", headers=h, json={"tiles": [
            {"tab": "eat", "day": start.isoformat(), "title": "Giesinger Bräu", "time": "19:00"},
            {"tab": "do", "day": start.isoformat(), "title": "Olympiaberg"},
        ]}).json()
        assert pushed["placed"] == 2 and len(pushed["item_ids"]) == 2 and pushed["change_id"]
        listed = client.get(f"{API}/itinerary", headers=h, params={"travel_space_id": space}).text
        assert "Olympiaberg" in listed
        other = _login(client, "undo-b@travelos.test")
        assert client.post(f"{API}/ai/changes/{pushed['change_id']}/undo", headers=other).status_code == 404
        r = client.post(f"{API}/ai/changes/{pushed['change_id']}/undo", headers=h)
        assert r.status_code == 200 and r.json() == {"removed": 2, "kept": 0}
        after = client.get(f"{API}/itinerary", headers=h, params={"travel_space_id": space})
        assert after.status_code == 200 and "Olympiaberg" not in after.text
        assert client.post(f"{API}/ai/changes/{pushed['change_id']}/undo", headers=h).status_code == 409


def test_greeting_names_open_days_and_keeps_to_three():
    with TestClient(create_app()) as client:
        h = _login(client, "greet-a@travelos.test", "Andre Example")
        start = date.today() + timedelta(days=13)
        space = _space(client, h, start, start + timedelta(days=5))
        client.post(f"{API}/travel-spaces/{space}/planner/push", headers=h,
                    json={"tiles": [{"tab": "do", "day": start.isoformat(), "title": "Marienplatz"}]})
        g = client.get(f"{API}/ai/greeting", headers=h, params={"travel_space_id": space}).json()
        assert g["name"] == "Andre" and g["days_until"] == 13
        assert start.isoformat() not in g["open_days"]
        assert (start + timedelta(days=1)).isoformat() in g["open_days"]
        assert len(g["cards"]) <= 3 and len(g["chips"]) <= 3 and g["line"].endswith("Want ideas?")
        stranger = _login(client, "greet-b@travelos.test")
        assert client.get(f"{API}/ai/greeting", headers=stranger, params={"travel_space_id": space}).status_code == 404
        assert client.get(f"{API}/ai/greeting", headers=h).json()["cards"] == []


def test_feedback_accepts_known_signals_only():
    with TestClient(create_app()) as client:
        h = _login(client, "fb-a@travelos.test")
        assert client.post(f"{API}/ai/feedback", headers=h, json={"card_id": "place:abc", "signal": "not_for_me"}).json() == {"ok": True}
        assert client.post(f"{API}/ai/feedback", headers=h, json={"card_id": "place:abc", "signal": "spam"}).status_code == 422
