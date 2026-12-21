import json
import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services import gateway  # noqa: E402
from app.services.planner import validate_brief  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "Secret Name"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def test_validate_brief_rejects_junk():
    b = validate_brief({"destination": "  Lisbon ", "start_date": "2027-05-10", "end_date": "2027-05-01",
                        "travellers": "99", "budget_level": "free", "interests": ["food", "", "x" * 99]}, {"budget_level": "mid"})
    assert (b["start_date"], b["end_date"], b["travellers"], b["budget_level"]) == ("2027-05-01", "2027-05-10", 20, "mid")
    assert len(b["interests"][1]) == 30
    long = validate_brief({"destination": "Rome", "start_date": "2027-01-01", "end_date": "2027-03-01"}, {})
    assert long["end_date"] == "2027-01-14"


def test_draft_saves_proposals_only_and_is_repeatable():
    with TestClient(create_app()) as client:
        h = _login(client, "plan-a@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Portugal", "kind": "holiday"}, headers=h).json()["id"]
        brief = client.post(f"{API}/planner/brief", headers=h,
                            json={"request": "5 days in Lisbon from 2027-05-10", "travel_space_id": space}).json()["brief"]
        assert brief["destination"] == "Lisbon" and brief["end_date"] == "2027-05-14"
        d = client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": brief}).json()
        assert d["created"] == 6  # one stay decision and five days
        slots = client.get(f"{API}/travel-spaces/{space}/slots", headers=h).json()
        assert len(slots) == 6 and all(s["status"] == "open" for s in slots)
        assert all(o["url"].startswith("https://") and o["provider"] for s in slots for o in s["options"])
        again = client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": brief}).json()
        assert again["created"] == 0


def test_draft_needs_dates_and_a_contributor():
    with TestClient(create_app()) as client:
        h = _login(client, "plan-b@travelos.test")
        other = _login(client, "plan-c@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Rome", "kind": "holiday"}, headers=h).json()["id"]
        assert client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": {"destination": "Rome"}}).status_code == 422
        assert client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=other, json={"brief": {"destination": "Rome"}}).status_code == 404


def test_firewall_prompt_has_no_identity_or_private_data(monkeypatch):
    seen = []
    s = get_settings()
    monkeypatch.setattr(s, "openai_api_key", "k", raising=False)
    monkeypatch.setattr(s, "ai_kill_switch", False, raising=False)

    def fake(session, user_id, task, messages, **kw):
        seen.append(json.dumps(messages))
        return gateway.Completion('{"destination": "Porto", "travellers": 2}', "m", 1, 1, 0)

    monkeypatch.setattr(gateway, "complete", fake)
    with TestClient(create_app()) as client:
        h = _login(client, "firewall-user@travelos.test")
        client.put(f"{API}/preferences", headers=h, json={"budget_level": "mid", "interests": ["food"]})
        out = client.post(f"{API}/planner/brief", headers=h, json={"request": "a week in Porto"}).json()
    assert out["used_model"] and out["brief"]["destination"] == "Porto" and out["brief"]["travellers"] == 2
    blob = " ".join(seen)
    assert "firewall-user" not in blob and "Secret Name" not in blob and "@" not in blob
    for forbidden in ("passport", "document", "user_id", "expense"):
        assert forbidden not in blob.lower()


def test_free_plan_gets_three_model_drafts_a_month(monkeypatch):
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    from app.models.entities import AiUsage, User

    s = get_settings()
    monkeypatch.setattr(s, "openai_api_key", "k", raising=False)
    monkeypatch.setattr(s, "ai_kill_switch", False, raising=False)
    monkeypatch.setattr(s, "free_monthly_drafts", 3, raising=False)
    with TestClient(create_app()) as client:
        h = _login(client, "drafts-cap@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Porto", "kind": "holiday"}, headers=h).json()["id"]
        with Session(get_engine()) as db:
            uid = db.query(User).filter_by(email="drafts-cap@travelos.test").one().id
            for _ in range(3):
                db.add(AiUsage(user_id=uid, model="m", task="planner_draft"))
            db.commit()
        usage = client.get(f"{API}/ai/usage", headers=h).json()
        assert (usage["drafts_used"], usage["drafts_limit"]) == (3, 3)
        brief = {"destination": "Porto", "start_date": "2027-05-10", "end_date": "2027-05-11"}
        r = client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": brief})
        assert r.status_code == 429 and "3 free itinerary drafts" in r.text
        monkeypatch.setattr(s, "ai_kill_switch", True, raising=False)  # model off: rules-based drafts stay open
        assert client.post(f"{API}/travel-spaces/{space}/planner/draft", headers=h, json={"brief": brief}).status_code == 201
