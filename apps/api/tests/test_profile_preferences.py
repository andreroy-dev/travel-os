"""PRD C1: the Phase 2 profile fields in Profile."""

import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402


def _login(client, email):
    token = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "P"}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_saves_and_cleans_profile_fields():
    with TestClient(create_app()) as client:
        h = _login(client, "c1-save@travelos.test")
        body = {
            "locale": "PT-br",
            "budget_level": "comfort",
            "interests": ["  Food  markets", "hiking", "Hiking", ""],
            "food_preferences": ["Vegetarian", "no peanuts"],
            "accommodation_preferences": ["Apartment", "Kitchen"],
            "accessibility_notes": "  Step-free rooms please  ",
        }
        saved = client.put("/api/v1/preferences", json=body, headers=h)
        assert saved.status_code == 200, saved.text
        data = client.get("/api/v1/preferences", headers=h).json()
        assert data["locale"] == "pt-BR"
        assert data["budget_level"] == "comfort"
        assert data["interests"] == ["Food markets", "hiking"]
        assert data["food_preferences"] == ["Vegetarian", "no peanuts"]
        assert data["accommodation_preferences"] == ["Apartment", "Kitchen"]
        assert data["accessibility_notes"] == "Step-free rooms please"


def test_blank_notes_and_budget_clear():
    with TestClient(create_app()) as client:
        h = _login(client, "c1-clear@travelos.test")
        client.put("/api/v1/preferences", json={"budget_level": "luxury", "accessibility_notes": "Wheelchair"}, headers=h)
        client.put("/api/v1/preferences", json={"budget_level": None, "accessibility_notes": "   "}, headers=h)
        data = client.get("/api/v1/preferences", headers=h).json()
        assert data["budget_level"] is None and data["accessibility_notes"] is None


def test_rejects_bad_profile_values():
    with TestClient(create_app()) as client:
        h = _login(client, "c1-bad@travelos.test")
        for bad in (
            {"locale": "English"},
            {"locale": "e"},
            {"budget_level": "cheap"},
            {"interests": ["x" * 41]},
            {"food_preferences": [f"item {i}" for i in range(21)]},
            {"accessibility_notes": "x" * 1001},
            {"home_currency": "XXX1"},
            {"timezone": "Mars/Base"},
        ):
            response = client.put("/api/v1/preferences", json=bad, headers=h)
            assert response.status_code in (400, 422), (bad, response.status_code)


def test_one_field_at_a_time_keeps_the_rest():
    with TestClient(create_app()) as client:
        h = _login(client, "c1-partial@travelos.test")
        client.put("/api/v1/preferences", json={"interests": ["museums"], "locale": "fr"}, headers=h)
        client.put("/api/v1/preferences", json={"budget_level": "mid"}, headers=h)
        data = client.get("/api/v1/preferences", headers=h).json()
        assert data["interests"] == ["museums"] and data["locale"] == "fr" and data["budget_level"] == "mid"


def test_follow_phone_switch():
    with TestClient(create_app()) as client:
        h = _login(client, "c1-zone@travelos.test")
        assert client.get("/api/v1/preferences", headers=h).json()["timezone_auto"] is True
        # Picking a zone by hand stops following the phone.
        data = client.put("/api/v1/preferences", json={"timezone": "Asia/Tokyo"}, headers=h).json()
        assert data["timezone"] == "Asia/Tokyo" and data["timezone_auto"] is False
        # The phone's zone is ignored while the override is on.
        client.get("/api/v1/preferences", headers={**h, "X-Timezone": "Europe/Paris"})
        assert client.get("/api/v1/preferences", headers=h).json()["timezone"] == "Asia/Tokyo"
        # Switching back on follows the phone again from the next request.
        data = client.put(
            "/api/v1/preferences", json={"timezone_auto": True}, headers={**h, "X-Timezone": "Europe/Paris"}
        ).json()
        assert data["timezone_auto"] is True and data["timezone"] == "Europe/Paris"


def test_assistant_context_includes_profile():
    from app.core.database import get_db
    from app.models.entities import User
    from app.services.assistant import _context

    with TestClient(create_app()) as client:
        h = _login(client, "c1-ai@travelos.test")
        client.put(
            "/api/v1/preferences",
            json={"locale": "de", "food_preferences": ["Vegan"], "accessibility_notes": "Lift needed"},
            headers=h,
        )
        session = next(get_db())
        try:
            user = session.query(User).filter_by(email="c1-ai@travelos.test").one()
            prefs = _context(session, user, None)["preferences"]
        finally:
            session.close()
        assert prefs["language"] == "de" and prefs["food"] == ["Vegan"] and prefs["accessibility"] == "Lift needed"
