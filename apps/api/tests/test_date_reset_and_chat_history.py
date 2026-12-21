import os
import tempfile
import uuid
from datetime import date

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import (  # noqa: E402
    Conversation, ItineraryItem, ItineraryKind, ItineraryStatus, Journey, Stay,
)
from app.services.assistant import cards_for, plain_text  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "D"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _space(client, h, **kw):
    body = {"title": "Lisbon", "kind": "holiday", "start_date": "2027-05-01", "end_date": "2027-05-07", **kw}
    r = client.post(f"{API}/travel-spaces", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _plan(client, h, space, title, day="2027-05-02"):
    r = client.post(f"{API}/travel-spaces/{space}/itinerary/items", json={"title": title, "day": day}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _items(client, h, space):
    return client.get(f"{API}/itinerary?travel_space_id={space}", headers=h).json()["items"]


def _chat(client, h, message, space=None, conversation_id=None):
    body = {"message": message, "travel_space_id": space}
    if conversation_id:
        body["conversation_id"] = conversation_id
    r = client.post(f"{API}/ai/chat", json=body, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _linked_items(client, h, space):
    """A booking-linked item (through the API) plus stay- and journey-linked items (direct rows)."""
    b = client.post(f"{API}/bookings", json={
        "category": "accommodation", "provider": "Casa Azul", "starts_at": "2027-05-01T14:00:00Z",
        "ends_at": "2027-05-04T10:00:00Z", "travel_space_id": space}, headers=h).json()
    assert client.post(f"{API}/bookings/{b['id']}/add-to-itinerary", json={"travel_space_id": space}, headers=h).status_code == 200
    db = next(get_db())
    try:
        mine = db.query(ItineraryItem).filter(ItineraryItem.travel_space_id == uuid.UUID(space)).first()
        uid, sid = mine.user_id, uuid.UUID(space)
        stay = Stay(user_id=uid, travel_space_id=sid, title="Flat")
        journey = Journey(user_id=uid, travel_space_id=sid, origin_label="A", destination_label="B")
        db.add_all([stay, journey])
        db.flush()
        for title, link in (("Stay item", {"stay_id": stay.id}), ("Journey item", {"journey_id": journey.id})):
            db.add(ItineraryItem(user_id=uid, travel_space_id=sid, kind=ItineraryKind.stay if "Stay" in title else ItineraryKind.transport,
                                 status=ItineraryStatus.planned, title=title, starts_on=date(2027, 5, 3), **link))
        db.commit()
    finally:
        db.close()


def test_date_change_with_plan_needs_confirmation():
    with TestClient(create_app()) as c:
        h = _login(c, "dr-409@travelos.test")
        space = _space(c, h)
        _plan(c, h, space, "Pastel de nata tour")
        r = c.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2027-06-01", "end_date": "2027-06-07"}, headers=h)
        assert r.status_code == 409
        assert r.json()["code"] == "itinerary_exists"
        assert "already have an itinerary" in r.json()["detail"]
        # Nothing changed.
        assert len(_items(c, h, space)) == 1
        assert c.get(f"{API}/travel-spaces/{space}", headers=h).json()["start_date"] == "2027-05-01"
        # Same dates re-sent are not a change.
        same = c.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2027-05-01", "end_date": "2027-05-07"}, headers=h)
        assert same.status_code == 200
        # A non-date edit never asks.
        assert c.patch(f"{API}/travel-spaces/{space}", json={"title": "Lisbon 2"}, headers=h).status_code == 200


def test_clear_itinerary_removes_planned_keeps_linked_and_closes_chats():
    with TestClient(create_app()) as c:
        h = _login(c, "dr-clear@travelos.test")
        space = _space(c, h)
        _plan(c, h, space, "Pastel de nata tour")
        _plan(c, h, space, "Tram 28 ride", "2027-05-03")
        _linked_items(c, h, space)
        chat = _chat(c, h, "What is planned?", space)
        r = c.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2027-06-01", "end_date": "2027-06-07", "clear_itinerary": True}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["start_date"] == "2027-06-01"
        titles = {i["title"] for i in _items(c, h, space)}
        assert "Pastel de nata tour" not in titles and "Tram 28 ride" not in titles
        assert {"Stay item", "Journey item"} <= titles
        assert any("Casa Azul" in t for t in titles)
        detail = c.get(f"{API}/ai/conversations/{chat['conversation_id']}", headers=h).json()
        assert detail["closed"] is True and detail["closed_reason"] == "dates_changed"


def test_date_change_without_planned_items_needs_no_confirmation():
    with TestClient(create_app()) as c:
        h = _login(c, "dr-free@travelos.test")
        space = _space(c, h)
        r = c.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2027-06-01", "end_date": "2027-06-07"}, headers=h)
        assert r.status_code == 200
        # Only booking-linked items: still no confirmation.
        _linked_items(c, h, space)
        db = next(get_db())
        try:
            for it in db.query(ItineraryItem).filter(ItineraryItem.travel_space_id == uuid.UUID(space), ItineraryItem.booking_id.is_(None)):
                db.delete(it)
            db.commit()
        finally:
            db.close()
        r = c.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2027-07-01", "end_date": "2027-07-07"}, headers=h)
        assert r.status_code == 200


def test_plain_text_strips_markdown():
    out = plain_text("## Plan\n\n**Day 1** is __great__ and *calm*.\n- Eat at `Time Out`\n* See [the tower](https://x.io/a)\n\n\n\nDone")
    assert "**" not in out and "__" not in out and "#" not in out and "`" not in out and "](" not in out
    assert "Day 1 is great and calm." in out
    assert "• Eat at Time Out" in out and "• See the tower" in out
    assert "\n\n\n" not in out
    assert plain_text("2 * 3 = 6") == "2 * 3 = 6"


def test_cards_for_builds_cards_from_records_only():
    context = {
        "itinerary": [
            {"id": "i1", "title": "Pastel de nata tour", "kind": "activity", "status": "planned", "starts_on": "2027-05-03", "time": "10:00", "city": "Lisbon", "location_label": None},
            {"id": "i2", "title": "Hidden item", "kind": "activity", "status": "planned", "starts_on": "2027-05-01"},
            {"id": "i3", "title": "Ab", "kind": "activity", "starts_on": "2027-05-01"},
        ],
        "bookings": [{"provider": "Casa Azul", "category": "accommodation", "starts_at": "2027-05-01T14:00:00Z", "ends_at": "2027-05-04T10:00:00Z", "status": "confirmed", "confirmation_reference": "ABC1"}],
        "saved_places": [{"name": "Miradouro da Graca", "category": "viewpoint"}],
    }
    cards = cards_for("You have the Pastel de nata tour, Casa Azul and Ab. Maybe Miradouro da Graca.", context)
    assert [c["title"] for c in cards] == ["Casa Azul", "Pastel de nata tour", "Miradouro da Graca"] or {c["title"] for c in cards} == {"Casa Azul", "Pastel de nata tour", "Miradouro da Graca"}
    by = {c["title"]: c for c in cards}
    assert by["Pastel de nata tour"]["place"] == "Lisbon" and by["Pastel de nata tour"]["day"] == "2027-05-03"
    assert by["Casa Azul"]["source"] == "booking" and "ABC1" in by["Casa Azul"]["detail"]
    assert by["Miradouro da Graca"]["status"] == "saved"
    assert cards_for("Nothing relevant here", context) == []
    many = {"itinerary": [{"id": str(n), "title": f"Place number {n}", "starts_on": "2027-05-01"} for n in range(12)]}
    assert len(cards_for(" ".join(f"Place number {n}" for n in range(12)), many)) == 8


def test_conversation_list_detail_delete_and_ownership():
    with TestClient(create_app()) as c:
        a = _login(c, "ch-a@travelos.test")
        b = _login(c, "ch-b@travelos.test")
        space = _space(c, a)
        _plan(c, a, space, "Pastel de nata tour")
        out = _chat(c, a, "What is planned for my Lisbon trip?", space)
        assert out["title"].startswith("What is planned") and isinstance(out["cards"], list)
        cid = out["conversation_id"]
        general = _chat(c, a, "Hello there")
        listed = c.get(f"{API}/ai/conversations?travel_space_id={space}", headers=a).json()
        assert [x["id"] for x in listed] == [cid] and listed[0]["closed"] is False
        assert general["conversation_id"] not in [x["id"] for x in listed]
        assert [x["id"] for x in c.get(f"{API}/ai/conversations", headers=a).json()] == [general["conversation_id"]]
        detail = c.get(f"{API}/ai/conversations/{cid}", headers=a).json()
        assert [m["role"] for m in detail["messages"]] == ["user", "assistant"]
        assert detail["messages"][1]["cards"] == out["cards"]
        # Another user: 404 on read and delete; trip list is blocked.
        assert c.get(f"{API}/ai/conversations/{cid}", headers=b).status_code == 404
        assert c.delete(f"{API}/ai/conversations/{cid}", headers=b).status_code == 404
        assert c.get(f"{API}/ai/conversations?travel_space_id={space}", headers=b).status_code == 404
        assert c.get(f"{API}/ai/conversations/{uuid.uuid4()}", headers=a).status_code == 404
        assert c.delete(f"{API}/ai/conversations/{cid}", headers=a).status_code == 204
        assert c.get(f"{API}/ai/conversations/{cid}", headers=a).status_code == 404
        assert c.get(f"{API}/ai/conversations?travel_space_id={space}", headers=a).json() == []


def test_chat_reuses_open_conversation_and_starts_new_after_close_or_other_trip():
    with TestClient(create_app()) as c:
        h = _login(c, "ch-new@travelos.test")
        space = _space(c, h)
        other = _space(c, h, title="Porto")
        _plan(c, h, space, "Pastel de nata tour")
        first = _chat(c, h, "What is planned?", space)
        again = _chat(c, h, "And tomorrow?", space, first["conversation_id"])
        assert again["conversation_id"] == first["conversation_id"]
        elsewhere = _chat(c, h, "Anything here?", other, first["conversation_id"])
        assert elsewhere["conversation_id"] != first["conversation_id"]
        assert c.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2027-06-01", "end_date": "2027-06-07", "clear_itinerary": True}, headers=h).status_code == 200
        after = _chat(c, h, "What is planned now?", space, first["conversation_id"])
        assert after["conversation_id"] != first["conversation_id"]
        old = c.get(f"{API}/ai/conversations/{first['conversation_id']}", headers=h).json()
        assert old["closed"] is True and len(old["messages"]) == 4
        db = next(get_db())
        try:
            assert db.get(Conversation, uuid.UUID(after["conversation_id"])).closed_at is None
        finally:
            db.close()
