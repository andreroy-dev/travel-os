import json
import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services import share_events  # noqa: E402

API = "/api/v1"


def _login(c: TestClient, email: str) -> dict:
    r = c.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "Maya Example"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _lines(caplog) -> list[dict]:
    out = []
    for rec in caplog.records:
        msg = rec.getMessage()
        if msg.startswith("share_event "):
            out.append(json.loads(msg[len("share_event "):]))
    return out


def test_clean_keeps_only_allowed_names_and_values():
    assert share_events.clean("nope", {"object": "trip"}) is None
    assert share_events.clean("share_screen_opened", {"object": "trip", "entry_point": "trip_menu", "title": "Lisbon"}) == {
        "object": "trip", "entry_point": "trip_menu",
    }
    # Free text, places, dates and URLs are dropped even under an allowed name.
    assert share_events.clean("share_template_changed", {"object": "Lisbon to Tokyo", "template": "https://x.test/a.png"}) == {}
    assert share_events.clean("share_format_changed", {"value": "2026-04-03"}) == {}
    assert share_events.clean("share_background_changed", {"value": "night"}) == {"value": "night"}
    assert share_events.clean("share_stats_changed", {"stats_on": ["days", "Tokyo", "days", "distance", 3]}) == {
        "stats_on": ["days", "distance"],
    }
    assert share_events.clean("share_stats_changed", {"stats_on": "days"}) == {}
    assert share_events.clean("share_photo_changed", {"source": "library"}) == {"source": "library"}
    assert share_events.clean("share_action", {
        "action": "instagram", "object": "milestone", "template": "medal", "format": "9x16", "background": "clear", "uri": "file:///x",
    }) == {"action": "instagram", "object": "milestone", "template": "medal", "format": "9x16", "background": "clear"}
    assert share_events.clean("share_screen_opened", "not a dict") == {}
    # Server-side events can't come from the app.
    assert share_events.clean("web_card_viewed", {"object": "trip"}) is None
    assert share_events.clean("share_link_created", {"object": "trip"}) is None


def test_events_endpoint_needs_sign_in_rejects_unknown_events_and_strips_props(caplog):
    with TestClient(create_app()) as c:
        body = {"events": [{"event": "share_screen_opened", "props": {"object": "trip"}}]}
        assert c.post(f"{API}/share-cards/events", json=body).status_code == 401
        h = _login(c, "share-events@t.test")
        with caplog.at_level("INFO", logger="travel_os"):
            r = c.post(f"{API}/share-cards/events", headers=h, json={"events": [
                {"event": "share_screen_opened", "props": {"object": "trip", "entry_point": "profile", "title": "Lisbon to Tokyo"}},
                {"event": "share_action", "props": {"action": "save", "object": "map", "template": "routeLine",
                                                    "format": "4x5", "background": "photo", "photoUrl": "file:///p.jpg"}},
                {"event": "share_secret_thing", "props": {"object": "trip"}},
                {"event": "web_card_viewed", "props": {"object": "trip"}},
            ]})
        assert r.status_code == 202 and r.json() == {"accepted": 2, "rejected": 2}
        lines = _lines(caplog)
        assert [line["event"] for line in lines] == ["share_screen_opened", "share_action"]
        assert lines[0]["props"] == {"object": "trip", "entry_point": "profile"} and lines[0]["source"] == "app"
        assert "Lisbon" not in caplog.text and "file:///" not in caplog.text and "share_secret_thing" not in caplog.text
        assert c.post(f"{API}/share-cards/events", headers=h, json={"events": []}).status_code == 422
        too_many = {"events": [{"event": "share_format_changed", "props": {"value": "1x1"}}] * 21}
        assert c.post(f"{API}/share-cards/events", headers=h, json=too_many).status_code == 422


def test_events_endpoint_is_rate_limited_per_person(monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_share_events_per_minute", 2)
    with TestClient(create_app()) as c:
        h = _login(c, "share-events-limit@t.test")
        body = {"events": [{"event": "share_format_changed", "props": {"value": "1x1"}}]}
        assert c.post(f"{API}/share-cards/events", headers=h, json=body).status_code == 202
        assert c.post(f"{API}/share-cards/events", headers=h, json=body).status_code == 202
        r = c.post(f"{API}/share-cards/events", headers=h, json=body)
        assert r.status_code == 429
        other = _login(c, "share-events-limit-2@t.test")
        assert c.post(f"{API}/share-cards/events", headers=other, json=body).status_code == 202


def test_server_events_never_raise_and_log_object_only(caplog):
    with caplog.at_level("INFO", logger="travel_os"):
        share_events.record_server("web_card_viewed", "new_country")
        share_events.record_server("web_card_viewed", "Lisbon")
        share_events.record_server("made_up", "trip")
    lines = _lines(caplog)
    assert lines == [
        {"event": "web_card_viewed", "source": "server", "props": {"object": "new_country"}},
        {"event": "web_card_viewed", "source": "server", "props": {}},
    ]


def _trip(c: TestClient, h: dict, title: str, start: str | None, end: str | None, cities: list[tuple[str, str]]) -> str:
    body = {"title": title, "cities": [{"name": n, "country_code": cc, "nights": 2} for n, cc in cities]}
    if start:
        body["start_date"], body["end_date"] = start, end
    r = c.post(f"{API}/travel-spaces", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def test_share_overview_lists_countries_and_badges():
    with TestClient(create_app()) as c:
        assert c.get(f"{API}/share-cards/overview").status_code == 401
        h = _login(c, "share-overview@t.test")
        empty = c.get(f"{API}/share-cards/overview", headers=h).json()
        assert empty["countries"] == []
        assert [b["kind"] for b in empty["badges"]] == ["countries", "daysAbroad", "continents"]
        assert all(b["tier"] is None for b in empty["badges"])
        assert {b["kind"]: b["firstTarget"] for b in empty["badges"]} == {"countries": 10, "daysAbroad": 100, "continents": 2}

        assert c.put(f"{API}/preferences", json={"home_country": "PT"}, headers=h).status_code == 200
        _trip(c, h, "Spain and France", "2025-03-01", "2025-03-10", [("Porto", "PT"), ("Madrid", "ES"), ("Paris", "FR")])
        _trip(c, h, "Someday Peru", None, None, [("Lima", "PE")])
        data = c.get(f"{API}/share-cards/overview", headers=h).json()
        assert data["countries"] == [{"code": "ES", "name": "Spain"}, {"code": "FR", "name": "France"}]
        assert set(data) == {"countries", "badges"}
        assert all(set(b) == {"kind", "tier", "value", "firstTarget"} for b in data["badges"])
