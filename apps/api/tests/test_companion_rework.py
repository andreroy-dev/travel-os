import json
import os
import tempfile
from datetime import date, timedelta
from decimal import Decimal

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services import assistant, companion_extras, gateway, itinerary_draft  # noqa: E402
from app.services.providers import NormalizedListing  # noqa: E402

API = "/api/v1"
START = date.today() + timedelta(days=60)


def _login(client, email, name):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": name}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _trip(client, h, start=START, nights=3, cities=("Ibiza",)):
    return client.post(f"{API}/travel-spaces", json={
        "title": "Ibiza", "start_date": start.isoformat(), "end_date": (start + timedelta(days=nights)).isoformat(),
        "cities": [{"name": c, "country_code": "ES"} for c in cities],
    }, headers=h).json()["id"]


def _join(client, owner, space, guest):
    inv = client.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Guest"}, headers=owner).json()
    client.post(f"{API}/invites/{inv['token']}/accept", headers=guest)


def _fake(category, n=6, prefix=""):
    return [NormalizedListing(provider="Fake", external_id=f"{category}-{i}", name=f"{prefix}{category.title()} Spot {i}",
                              category=category, price_amount=Decimal("10"), price_currency="EUR", address=f"{i} Calle Mayor",
                              rating=8.5, description="Lovely", booking_url="https://example.com/x") for i in range(n)]


def _items(client, h, space):
    return client.get(f"{API}/itinerary", params={"travel_space_id": space}, headers=h).json()["items"]


def _model(monkeypatch, text, seen=None):
    monkeypatch.setattr(gateway, "enabled", lambda: True)

    def fake(session, user_id, task, messages, **kw):
        if seen is not None:
            seen.append({"messages": messages, **kw})
        return gateway.Completion(text, "m", 1, 1, 0)

    monkeypatch.setattr(gateway, "complete", fake)


def test_context_lists_every_traveller_with_preferences_and_no_emails(monkeypatch):
    seen: list = []
    _model(monkeypatch, "Sam is vegetarian, so try Food Spot 1.\nFOLLOWUPS: Ideas for tomorrow | Where to stay?", seen)
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category))
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-ctx@secret-mail.test", "Sam Roy")
        guest = _login(c, "guest-ctx@secret-mail.test", "Priya Nair")
        c.put(f"{API}/preferences", json={"interests": ["techno"], "food_preferences": ["vegetarian"], "pace": "relaxed", "accessibility_notes": "step-free please"}, headers=owner)
        c.put(f"{API}/preferences", json={"interests": ["beaches"], "accessibility_notes": "no stairs", "budget_level": "mid"}, headers=guest)
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        r = c.post(f"{API}/ai/chat", json={"message": "Where should we eat?", "travel_space_id": space}, headers=owner).json()
    prompt = json.dumps(seen[0]["messages"])
    assert "Sam" in prompt and "Priya" in prompt and "vegetarian" in prompt and "beaches" in prompt
    # Accessibility notes only go in for the person asking, never someone else on the trip.
    assert "step-free please" in prompt and "no stairs" not in prompt
    assert "secret-mail" not in prompt and "Roy" not in prompt and "Nair" not in prompt
    ctx = json.loads(seen[0]["messages"][-1]["content"].split("Context JSON (current):\n")[1].split("\n\nQuestion:")[0])
    assert [t["name"] for t in ctx["travellers"]] == ["Sam", "Priya"]
    assert all("email" not in t for t in ctx["travellers"])
    assert ctx["travellers"][0]["food_preferences"] == ["vegetarian"]
    assert seen[0]["max_tokens"] >= 700
    assert r["used_model"] is True


def test_discover_cards_carry_the_listing_and_follow_ups_are_stripped(monkeypatch):
    queries: list = []

    def search(q):
        queries.append(q)
        return _fake(q.category, prefix="")

    monkeypatch.setattr(itinerary_draft.registry, "search", search)
    _model(monkeypatch, "Sam, Place Spot 1 has proper veggie plates and Place Spot 2 is lively.\n"
                        "FOLLOWUPS: What should we do after? | Book a table? | " + "x" * 50 + " | fourth")
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-dc@t.test", "Sam Roy")
        c.put(f"{API}/preferences", json={"food_preferences": ["vegetarian"]}, headers=owner)
        space = _trip(c, owner)
        r = c.post(f"{API}/ai/chat", json={"message": "Where should we eat on " + (START + timedelta(days=1)).isoformat() + "?",
                                           "travel_space_id": space}, headers=owner).json()
        stored = c.get(f"{API}/ai/conversations/{r['conversation_id']}", headers=owner).json()["messages"][-1]
    assert "FOLLOWUPS" not in r["reply"]
    assert r["follow_ups"] == ["What should we do after?", "Book a table?", "fourth"]
    assert stored["follow_ups"] == r["follow_ups"]
    cards = [x for x in r["cards"] if x["source"] == "discover"]
    assert [x["title"] for x in cards] == ["Place Spot 1", "Place Spot 2"]
    assert cards[0]["tab"] == "food" and cards[0]["listing"]["name"] == "Place Spot 1" and cards[0]["listing"]["tab"] == "food"
    food = next(q for q in queries if q.category == "place")
    assert "vegetarian" in food.query and "Ibiza" in food.query and food.start_date == START + timedelta(days=1)


def test_provider_failure_does_not_break_the_reply_and_no_model_lists_discover(monkeypatch):
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: (_ for _ in ()).throw(RuntimeError("down")))
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-pf@t.test", "Sam Roy")
        space = _trip(c, owner)
        r = c.post(f"{API}/ai/chat", json={"message": "Any ideas for tomorrow?", "travel_space_id": space}, headers=owner)
        assert r.status_code == 200 and r.json()["cards"] == []
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category))
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-pf2@t.test", "Sam Roy")
        space = _trip(c, owner)
        r = c.post(f"{API}/ai/chat", json={"message": "Any ideas for things to do?", "travel_space_id": space}, headers=owner).json()
        assert r["used_model"] is False and "Discover" in r["reply"]
        assert {x["title"] for x in r["cards"]} == {f"Activity Spot {i}" for i in range(6)}
        assert all(x["listing"] and x["source"] == "discover" for x in r["cards"])


def test_follow_up_parsing_and_state_based_fallback():
    text, chips = assistant.split_follow_ups("Try it.\nFOLLOWUPS: - Ideas for Fri 9 | Rainy plan? | Rainy plan? | a very long chip that is clearly over the forty character cap")
    assert text == "Try it." and chips == ["Ideas for Fri 9", "Rainy plan?"]
    assert assistant.split_follow_ups("No chips here.") == ("No chips here.", [])
    assert assistant.derive_follow_ups({}, "hi") == []
    ctx = {"today": "2027-05-01", "travel_space": {"start_date": "2027-05-01", "end_date": "2027-05-03"},
           "itinerary": [{"starts_on": "2027-05-01"}, {"starts_on": "2027-05-02"}, {"starts_on": "2027-05-03"}], "gaps": []}
    assert assistant.derive_follow_ups(ctx, "what's planned") == []  # everything is planned and no gaps: nothing generic
    ctx["itinerary"].pop()
    ctx["gaps"] = [{"start": "2027-05-02", "end": "2027-05-03", "nights": 1}]
    got = assistant.derive_follow_ups(ctx, "what's planned")
    assert got == [f"Ideas for {date(2027, 5, 3).strftime('%a')} 3", "Which nights are open?"]


def test_no_model_chat_returns_state_based_follow_ups(monkeypatch):
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-fu@t.test", "Sam Roy")
        space = _trip(c, owner)
        r = c.post(f"{API}/ai/chat", json={"message": "what's planned", "travel_space_id": space}, headers=owner).json()
        assert r["follow_ups"] and all(len(x) <= 40 for x in r["follow_ups"]) and "Rainy-day backups" not in r["follow_ups"]
        assert r["follow_ups"][0].startswith("Ideas for ")
        # and the chip works: the server parses "Ideas for Tue 9" back into a day inside the trip
        monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category))
        again = c.post(f"{API}/ai/chat", json={"message": r["follow_ups"][0], "travel_space_id": space}, headers=owner).json()
        assert again["cards"]


def test_greeting_chips_follow_the_trip_state():
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-gr@t.test", "Sam Roy")
        space = _trip(c, owner, nights=4)
        g = c.get(f"{API}/ai/greeting", headers=owner, params={"travel_space_id": space}).json()
        assert g["chips"][0] == f"Ideas for {START.strftime('%a')} {START.day}"
        assert not any("Rainy" in x for x in g["chips"])
        # every day planned: no "ideas" chip for a day that is full
        for n in range(5):
            c.post(f"{API}/travel-spaces/{space}/itinerary/items", json={"title": f"Plan {n}", "day": (START + timedelta(days=n)).isoformat()}, headers=owner)
        g2 = c.get(f"{API}/ai/greeting", headers=owner, params={"travel_space_id": space}).json()
        assert not any(x.startswith("Ideas for") or x.startswith("Draft") for x in g2["chips"])
        assert c.get(f"{API}/ai/greeting", headers=owner).json()["chips"] == ["Plan a weekend away", "What can you do?"]
    assert companion_extras  # imported for the module under test


def _draft(c, owner, space, message="Draft a whole itinerary for me", conversation_id=None):
    body = {"message": message, "travel_space_id": space}
    if conversation_id:
        body["conversation_id"] = conversation_id
    return c.post(f"{API}/ai/chat", json=body, headers=owner).json()


def test_redraft_after_items_are_deleted(monkeypatch):
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category))
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-rd@t.test", "Sam Roy")
        space = _trip(c, owner)
        first = _draft(c, owner, space)
        tiles = first["proposal"]["tiles"]
        pushed = c.post(f"{API}/travel-spaces/{space}/planner/push", json={"tiles": tiles}, headers=owner).json()
        # Drafting again straight away leaves the planned days alone and says so.
        busy = _draft(c, owner, space, "plan it again", first["conversation_id"])
        assert busy["proposal"] is None and "already has something" in busy["reply"]
        for item in _items(c, owner, space):
            c.delete(f"{API}/itinerary/plans/{item['id']}", headers=owner)
        assert _items(c, owner, space) == []
        for phrase in ("draft the itinerary again", "do it again", "plan it again"):
            again = _draft(c, owner, space, phrase, first["conversation_id"])
            assert again["proposal"] and again["proposal"]["kind"] == "draft_itinerary", phrase
            assert START.strftime("%-d %b") in again["reply"] and "current dates" in again["reply"]
        # A fresh chat (the old one closed) still understands "again" because a draft was pushed on this trip.
        fresh = _draft(c, owner, space, "do it again")
        assert fresh["proposal"] and pushed["placed"] > 0
        # "do it again" with no draft history is just a question, not a draft.
        other = _trip(c, owner)
        assert _draft(c, owner, other, "do it again")["proposal"] is None


def test_redraft_after_trip_dates_change_uses_new_dates_only(monkeypatch):
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category))
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-dt@t.test", "Sam Roy")
        space = _trip(c, owner, cities=("Ibiza", "Madrid"))
        # Give both stops fixed dates, as the wizard does.
        c.put(f"{API}/travel-spaces/{space}/cities", json={"cities": [
            {"name": "Ibiza", "country_code": "ES", "arrive_on": START.isoformat(), "leave_on": (START + timedelta(days=2)).isoformat()},
            {"name": "Madrid", "country_code": "ES", "arrive_on": (START + timedelta(days=2)).isoformat(), "leave_on": (START + timedelta(days=3)).isoformat()},
        ]}, headers=owner)
        first = _draft(c, owner, space)
        assert first["proposal"]
        old_days = {t["day"] for t in first["proposal"]["tiles"]}
        new_start = START + timedelta(days=30)
        r = c.patch(f"{API}/travel-spaces/{space}", json={"start_date": new_start.isoformat(),
                                                          "end_date": (new_start + timedelta(days=3)).isoformat(), "confirm": True}, headers=owner)
        assert r.status_code == 200, r.text
        again = _draft(c, owner, space, "draft the itinerary again", first["conversation_id"])
        assert again["proposal"], again["reply"]
        days = {t["day"] for t in again["proposal"]["tiles"]}
        assert days and not (days & old_days)
        assert all(new_start.isoformat() <= d <= (new_start + timedelta(days=3)).isoformat() for d in days)
        assert {t["city"] for t in again["proposal"]["tiles"]} == {"Ibiza", "Madrid"}
        assert new_start.strftime("%-d %b") in again["reply"] and START.strftime("%-d %b %Y") not in again["reply"]


def test_draft_respects_food_preferences_and_slow_pace(monkeypatch):
    queries: list = []
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: (queries.append(q), _fake(q.category))[1])
    with TestClient(create_app()) as c:
        owner = _login(c, "owner-pc@t.test", "Sam Roy")
        c.put(f"{API}/preferences", json={"food_preferences": ["vegan"], "pace": "relaxed"}, headers=owner)
        space = _trip(c, owner, nights=3)
        r = _draft(c, owner, space)
    tabs = [t["tab"] for t in r["proposal"]["tiles"]]
    assert tabs.count("activity") == 2 and tabs.count("food") == 4  # 4 days: something to do every other day, dinner daily
    assert all("vegan" in q.query for q in queries if q.category == "place")
    assert "slow" in r["reply"]


def test_again_alone_is_not_a_request_to_redraft():
    from app.services.itinerary_draft import wants_draft, wants_replace

    for text in ("plan it again", "do it again", "try again", "redo it", "start over", "how about you redo it"):
        assert wants_draft(text, had_draft=True), text
        assert not wants_draft(text, had_draft=False), text
    for text in ("When do we land again?", "What was the hotel called again?", "remind me about dinner again", "thanks again"):
        assert not wants_draft(text, had_draft=True), text
    assert wants_replace("plan it again from scratch") and not wants_replace("is everything booked?")


def test_questions_about_saved_plans_are_not_searches():
    from app.services.companion_discover import wants_discover

    for text in ("Where is our dinner tonight?", "Where's my hotel?", "What time is the brunch, and where?"):
        assert wants_discover(text) is None, text
    assert wants_discover("Where should we eat?") == "food"
    assert wants_discover("Where is the best dinner nearby?") == "food"
    assert wants_discover("Find a good hotel") == "stay"
