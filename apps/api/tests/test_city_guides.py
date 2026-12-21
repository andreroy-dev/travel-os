"""City guides: written once per city, reused by everyone, used by the planner and the assistant."""
import json
import os
import tempfile
import uuid

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import AiUsage, User  # noqa: E402
from app.models.places import CityGuide  # noqa: E402
from app.services import city_guides, gateway  # noqa: E402

API = "/api/v1"
GUIDE = {"summary": "Hilly port city.", "neighbourhoods": ["Ribeira: riverside", "Cedofeita: galleries"],
         "must_sees": ["Livraria Lello", "Dom Luís I Bridge", "Clérigos Tower"], "food_areas": ["Bolhão Market"],
         "typical_costs": "Mid: 90 EUR a day.", "junk": "dropped"}


@pytest.fixture
def db():
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    with TestClient(create_app()):
        with Session(get_engine(), expire_on_commit=False) as s:
            yield s


def _on(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "openai_api_key", "k", raising=False)
    monkeypatch.setattr(s, "anthropic_api_key", None, raising=False)
    monkeypatch.setattr(s, "ai_kill_switch", False, raising=False)


def _user(db):
    u = User(email=f"cg-{uuid.uuid4().hex[:8]}@example.com", display_name="C")
    db.add(u)
    db.flush()
    return u


def test_generated_once_and_reused_by_other_users(db, monkeypatch):
    _on(monkeypatch)
    calls = []

    def fake(session, user_id, task, messages, **kw):
        calls.append((task, messages))
        return gateway.Completion(json.dumps(GUIDE), "claude-haiku-5-5", 1, 1, 0)

    monkeypatch.setattr(gateway, "complete", fake)
    a, b = _user(db), _user(db)
    g1 = city_guides.get_or_create(db, a.id, "Porto", "pt")
    g2 = city_guides.get_or_create(db, b.id, "porto ", "PT")
    assert g1.id == g2.id and len(calls) == 1 and calls[0][0] == "city_guide"
    assert g1.city_key == "porto, pt" and "junk" not in g1.content and g1.model == "claude-haiku-5-5"
    assert "Livraria Lello" in city_guides.as_prompt(g1)


def test_failure_or_junk_leaves_no_guide(db, monkeypatch):
    _on(monkeypatch)
    monkeypatch.setattr(gateway, "complete", lambda *a, **k: None)
    assert city_guides.get_or_create(db, _user(db).id, "Nowhere", None) is None
    monkeypatch.setattr(gateway, "complete", lambda *a, **k: gateway.Completion('{"unknown": true}', "m", 1, 1, 0))
    assert city_guides.get_or_create(db, _user(db).id, "Nowhere", None) is None
    assert db.query(CityGuide).filter_by(city_key="nowhere").count() == 0


def test_guide_calls_do_not_count_against_the_person(db, monkeypatch):
    _on(monkeypatch)
    u = _user(db)
    db.add(AiUsage(user_id=u.id, model="m", task="city_guide", cost_micro_usd=500))
    db.flush()
    usage = gateway.usage_summary(db, u.id)
    assert usage["month_requests"] == 0 and usage["month_spend_usd"] == 0


def test_planner_puts_the_guide_in_the_themes_prompt(monkeypatch):
    _on(monkeypatch)
    seen = []

    def fake(session, user_id, task, messages, **kw):
        seen.append((task, messages))
        if task == "city_guide":
            return gateway.Completion(json.dumps(GUIDE), "claude-haiku-5-5", 1, 1, 0)
        return gateway.Completion('["Ribeira and the port lodges", "Cedofeita galleries"]', "m", 1, 1, 0)

    monkeypatch.setattr(gateway, "complete", fake)
    with TestClient(create_app()) as client:
        r = client.post(f"{API}/auth/dev-login", json={"email": "cg-plan@travelos.test", "display_name": "P"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        space = client.post(f"{API}/travel-spaces", json={"title": "Porto", "kind": "holiday"}, headers=h).json()["id"]
        brief = {"destination": "Porto", "start_date": "2027-05-10", "end_date": "2027-05-11",
                 "stops": [{"city": "Porto", "nights": 1, "country_code": "PT"}]}
        d = client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": brief})
        assert d.status_code == 201
        titles = [s["title"] for s in client.get(f"{API}/travel-spaces/{space}/slots", headers=h).json()]
    themes = [m for t, m in seen if t == "planner_draft"][0]
    assert "Livraria Lello" in themes[0]["content"] and themes[0]["role"] == "system"
    assert any("Ribeira and the port lodges" in t for t in titles)


def test_gateway_off_planner_still_drafts_without_a_guide(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "ai_kill_switch", True, raising=False)
    with TestClient(create_app()) as client:
        r = client.post(f"{API}/auth/dev-login", json={"email": "cg-off@travelos.test", "display_name": "P"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        space = client.post(f"{API}/travel-spaces", json={"title": "Lyon", "kind": "holiday"}, headers=h).json()["id"]
        brief = {"destination": "Lyon", "start_date": "2027-05-10", "end_date": "2027-05-11"}
        assert client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": brief}).status_code == 201


def test_assistant_reads_the_stored_guide_for_the_trip_city(monkeypatch):
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    from app.models.entities import TripCity

    _on(monkeypatch)
    seen = []

    def fake(session, user_id, task, messages, **kw):
        seen.append((task, messages))
        return gateway.Completion("Try Bolhão Market.", "m", 1, 1, 0)

    monkeypatch.setattr(gateway, "complete", fake)
    with TestClient(create_app()) as client:
        r = client.post(f"{API}/auth/dev-login", json={"email": "cg-chat@travelos.test", "display_name": "P"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        space = client.post(f"{API}/travel-spaces", json={"title": "Seville", "kind": "holiday"}, headers=h).json()["id"]
        with Session(get_engine()) as db:
            db.add(TripCity(travel_space_id=uuid.UUID(space), name="Seville", country_code="ES", position=0))
            db.add(CityGuide(city_key="seville, es", city="Seville", country_code="ES", model="m",
                             content={"must_sees": ["Real Alcázar", "Plaza de España"]}))
            db.commit()
        out = client.post(f"{API}/ai/chat", headers=h, json={"message": "Where should we eat tonight?", "travel_space_id": space})
        assert out.status_code == 200
    system = [m for t, m in seen if t == "companion"][0][0]
    assert system["role"] == "system" and "Real Alcázar" in system["content"]
    assert [t for t, _ in seen] == ["companion"]  # the chat never writes a guide itself
