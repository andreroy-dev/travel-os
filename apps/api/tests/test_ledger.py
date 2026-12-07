from decimal import Decimal

from tests.test_trip_members import TestClient, _booking, _setup, create_app, _uid  # noqa: F401


def _url(sid, tail=""):
    return f"/api/v1/travel-spaces/{sid}/ledger{tail}"


def _expense(client, h, sid, **kw):
    body = {"name": "Dinner", "amount": "90.00", "currency": "EUR", "spent_on": "2099-03-12"} | kw
    return client.post(_url(sid, "/expenses"), json=body, headers=h)


def _bal(view, currency="EUR"):
    for b in view["balances"]:
        if b["currency"] == currency:
            return b
    return None


def _owes(view, other_id, currency="EUR"):
    """Positive: they owe me. Negative: I owe them."""
    b = _bal(view, currency)
    if b is None:
        return Decimal("0")
    for p in b["people"]:
        if p["user_id"] == str(other_id):
            return Decimal(p["amount"])
    return Decimal("0")


def test_each_person_sees_only_their_own_position():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led1")
        _expense(client, h["owner"], sid, amount="100.00")
        owner_view = client.get(_url(sid), headers=h["owner"]).json()
        editor_view = client.get(_url(sid), headers=h["editor"]).json()
        # 4 members, owner paid 100: each other owes 25, owner is owed 75
        assert _bal(owner_view)["owed_to_you"] == "75.00" and _bal(owner_view)["you_owe"] == "0.00"
        assert _bal(editor_view)["you_owe"] == "25.00"
        assert len(_bal(editor_view)["people"]) == 1  # the editor only sees their debt to the owner
        assert _owes(editor_view, _uid(emails["owner"])) == Decimal("-25.00")


def test_cents_never_leak_on_uneven_splits():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led2")
        _expense(client, h["owner"], sid, amount="100.00")
        _expense(
            client, h["editor"], sid, amount="10.00",
            split_member_ids=[str(_uid(emails["owner"])), str(_uid(emails["editor"])), str(_uid(emails["viewer"]))],
        )
        total = Decimal("0")
        for who in ("owner", "editor", "contrib", "viewer"):
            b = _bal(client.get(_url(sid), headers=h[who]).json())
            total += Decimal(b["net"]) if b else Decimal("0")
        assert total == 0


def test_balances_are_kept_per_currency():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led3")
        eid = str(_uid(emails["editor"]))
        oid = str(_uid(emails["owner"]))
        _expense(client, h["owner"], sid, amount="200.00", currency="EUR", split_member_ids=[oid, eid])
        _expense(client, h["owner"], sid, amount="2009.00", currency="ZAR", split_member_ids=[oid, eid], spent_on="2099-03-13")
        v = client.get(_url(sid), headers=h["editor"]).json()
        assert [b["currency"] for b in v["balances"]] == ["EUR", "ZAR"]
        assert _owes(v, oid, "EUR") == Decimal("-100.00")
        assert _owes(v, oid, "ZAR") == Decimal("-1004.50")
        # paying in one currency does not clear the other
        r = client.post(
            _url(sid, "/payments"),
            json={"from_user_id": eid, "to_user_id": oid, "amount": "100.00", "currency": "EUR"},
            headers=h["editor"],
        )
        assert r.status_code == 201
        v = r.json()
        assert _bal(v, "EUR") is None and _bal(v, "ZAR")["you_owe"] == "1004.50"


def test_expense_without_you_still_shows_but_is_flagged():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led4")
        oid, eid = str(_uid(emails["owner"])), str(_uid(emails["editor"]))
        _expense(client, h["owner"], sid, name="Owner and editor only", split_member_ids=[oid, eid])
        v = client.get(_url(sid), headers=h["viewer"]).json()
        row = v["expenses"][0]
        assert row["involved"] is False and row["your_share"] is None and row["splits"] == []
        assert v["balances"] == []
        assert v["timeline"][0]["involved"] is False
        mine = client.get(_url(sid), headers=h["editor"]).json()["expenses"][0]
        assert mine["involved"] is True and mine["your_share"] == "45.00" and len(mine["splits"]) == 2


def test_payments_clear_debt_and_are_private_to_the_two_people():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led5")
        oid, eid = str(_uid(emails["owner"])), str(_uid(emails["editor"]))
        _expense(client, h["owner"], sid, amount="60.00", split_member_ids=[oid, eid])
        body = {"from_user_id": eid, "to_user_id": oid, "amount": "30.00", "currency": "EUR"}
        # a third person cannot record someone else's payment
        assert client.post(_url(sid, "/payments"), json=body, headers=h["viewer"]).status_code == 403
        # the person who is owed can mark it paid too
        r = client.post(_url(sid, "/payments"), json=body, headers=h["owner"])
        assert r.status_code == 201 and r.json()["balances"] == []
        assert client.get(_url(sid), headers=h["viewer"]).json()["payments"] == []
        pid = r.json()["payments"][0]["id"]
        assert client.delete(_url(sid, f"/payments/{pid}"), headers=h["viewer"]).status_code == 403
        v = client.delete(_url(sid, f"/payments/{pid}"), headers=h["editor"]).json()
        assert _bal(v)["owed_to_you"] == "0.00" and _bal(v)["you_owe"] == "30.00"


def test_roles_and_strangers():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led6")
        assert _expense(client, h["owner"], sid).status_code == 201
        assert client.get(_url(sid), headers=h["viewer"]).status_code == 200
        assert _expense(client, h["viewer"], sid).status_code == 403
        assert _expense(client, h["contrib"], sid).status_code == 403
        assert client.get(_url(sid), headers=h["stranger"]).status_code == 404
        assert _expense(client, h["stranger"], sid).status_code == 404
        outsider = str(_uid(emails["stranger"]))
        assert _expense(client, h["owner"], sid, paid_by_user_id=outsider).status_code == 422
        assert _expense(client, h["owner"], sid, split_member_ids=[outsider]).status_code == 422


def test_only_the_adder_or_owner_deletes_an_expense():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led7")
        eid = _expense(client, h["editor"], sid).json()["expenses"][0]["id"]
        assert client.delete(_url(sid, f"/expenses/{eid}"), headers=h["viewer"]).status_code == 403
        assert client.delete(_url(sid, f"/expenses/{eid}"), headers=h["owner"]).json()["expenses"] == []


def test_inviting_marks_the_trip_as_group():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led8")
        solo = client.post("/api/v1/travel-spaces", json={"title": "Solo"}, headers=h["owner"]).json()
        assert solo["is_group"] is False
        client.post(f"/api/v1/travel-spaces/{solo['id']}/invites", json={"invitee_name": "Pat"}, headers=h["owner"])
        assert client.get(f"/api/v1/travel-spaces/{solo['id']}", headers=h["owner"]).json()["is_group"] is True
        made = client.post("/api/v1/travel-spaces", json={"title": "Group", "is_group": True}, headers=h["owner"]).json()
        assert made["is_group"] is True


def _my_share(view, name):
    return next(e for e in view["expenses"] if e["name"] == name)["your_share"]


def test_split_by_percent_exact_and_shares():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-modes")
        o, e, c = (str(_uid(emails[k])) for k in ("owner", "editor", "contrib"))
        r = _expense(client, h["owner"], sid, name="Villa", amount="100.00",
                     split_mode="percent", split_values={o: "50", e: "30", c: "20"})
        assert r.status_code == 201, r.text
        assert _my_share(client.get(_url(sid), headers=h["editor"]).json(), "Villa") == "30.00"
        bad = _expense(client, h["owner"], sid, amount="100.00", split_mode="percent",
                       split_values={o: "50", e: "30"})
        assert bad.status_code == 422 and "80" in bad.text
        r = _expense(client, h["owner"], sid, name="Taxi", amount="45.50",
                     split_mode="exact", split_values={o: "20.00", e: "25.50"})
        assert r.status_code == 201, r.text
        assert _expense(client, h["owner"], sid, amount="45.50", split_mode="exact",
                        split_values={o: "20.00", e: "20.00"}).status_code == 422
        # a couple counts as 2 shares: 100 split 2:1 is 66.67 / 33.33, nothing lost
        r = _expense(client, h["owner"], sid, name="Boat", amount="100.00",
                     split_mode="shares", split_values={o: "2", e: "1", c: "0"})
        assert r.status_code == 201, r.text
        ev = client.get(_url(sid), headers=h["editor"]).json()
        assert _my_share(ev, "Boat") == "33.33"
        assert _my_share(client.get(_url(sid), headers=h["contrib"]).json(), "Boat") is None
        boat = next(x for x in client.get(_url(sid), headers=h["owner"]).json()["expenses"] if x["name"] == "Boat")
        assert sum(Decimal(s["amount"]) for s in boat["splits"]) == Decimal("100.00")


def test_activity_marks_expenses_you_are_not_in():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-act")
        o, e = (str(_uid(emails[k])) for k in ("owner", "editor"))
        r = _expense(client, h["owner"], sid, name="Spa", split_member_ids=[o, e])
        assert r.status_code == 201, r.text
        feed = client.get(f"/api/v1/travel-spaces/{sid}/activity", headers=h["contrib"]).json()
        spa = next(x for x in feed if x["entity_type"] == "expense")
        assert spa["involved"] is False
        feed = client.get(f"/api/v1/travel-spaces/{sid}/activity", headers=h["editor"]).json()
        assert next(x for x in feed if x["entity_type"] == "expense")["involved"] is True


def test_edit_replaces_amount_split_and_category():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-edit")
        view = _expense(client, h["owner"], sid, amount="100.00").json()
        eid = view["expenses"][0]["id"]
        assert view["expenses"][0]["can_edit"] is True
        owner, editor = str(_uid(emails["owner"])), str(_uid(emails["editor"]))
        body = {
            "name": "Tapas", "category": "eating_out", "amount": "60.00", "currency": "EUR",
            "spent_on": "2099-03-13", "split_member_ids": [owner, editor],
        }
        res = client.patch(_url(sid, f"/expenses/{eid}"), json=body, headers=h["owner"])
        assert res.status_code == 200, res.text
        row = res.json()["expenses"][0]
        assert row["name"] == "Tapas" and row["category"] == "eating_out" and row["amount"] == "60.00"
        assert row["split_count"] == 2
        assert _owes(client.get(_url(sid), headers=h["editor"]).json(), _uid(emails["owner"])) == Decimal("-30.00")
        # the viewer was taken off the expense, so owes nothing
        assert _bal(client.get(_url(sid), headers=h["viewer"]).json()) is None


def test_only_the_adder_or_owner_edits_and_shares_must_add_up():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-edit2")
        eid = _expense(client, h["owner"], sid).json()["expenses"][0]["id"]
        body = {"name": "Dinner", "amount": "90.00", "currency": "EUR", "spent_on": "2099-03-12"}
        assert client.patch(_url(sid, f"/expenses/{eid}"), json=body, headers=h["editor"]).status_code == 403
        bad = body | {"split_mode": "exact", "split_values": {str(_uid(emails["owner"])): "10.00"}}
        res = client.patch(_url(sid, f"/expenses/{eid}"), json=bad, headers=h["owner"])
        assert res.status_code == 422 and "add up" in res.text


def test_trip_categories_are_accepted():
    with TestClient(create_app()) as client:
        h, _emails, sid = _setup(client, "led-cat")
        for category in ("eating_out", "accommodation", "activities", "flights", "local_transport", "shopping", "fees"):
            assert _expense(client, h["owner"], sid, category=category).status_code == 201


def test_a_booking_is_split_once_and_only_by_its_owner():
    with TestClient(create_app()) as client:
        h, _, sid = _setup(client, "led-split")
        bid = _booking(client, h["owner"], sid).json()["id"]
        # only the owner is on it: nothing to split until others are added
        assert client.get(_url(sid, f"/bookings/{bid}"), headers=h["owner"]).json()["can_split"] is False
        assert _expense(client, h["owner"], sid, booking_id=bid).status_code == 422
        everyone = [str(_uid(f"{r}-led-split@travelos.test")) for r in ("owner", "editor")]
        client.patch(f"/api/v1/bookings/{bid}", json={"traveller_ids": everyone}, headers=h["owner"])
        state = lambda who: client.get(_url(sid, f"/bookings/{bid}"), headers=h[who]).json()  # noqa: E731
        assert state("owner")["split"] is False and state("owner")["can_split"] is True
        assert state("editor")["can_split"] is False
        # an editor cannot split someone else's booking
        assert _expense(client, h["editor"], sid, booking_id=bid).status_code == 403
        assert _expense(client, h["owner"], sid, booking_id=bid).status_code == 201
        assert state("owner")["split"] is True and state("owner")["can_split"] is False
        # a second split, even by the owner, is refused
        assert _expense(client, h["owner"], sid, booking_id=bid).status_code == 409


def test_a_booking_for_some_people_is_split_only_between_them():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-subset")
        owner, editor, contrib = (str(_uid(emails[r])) for r in ("owner", "editor", "contrib"))
        resp = client.post(
            "/api/v1/bookings",
            json={"travel_space_id": sid, "category": "accommodation", "provider": "Hotel", "traveller_ids": [owner, editor]},
            headers=h["owner"],
        )
        assert resp.status_code == 201, resp.text
        bid = resp.json()["id"]
        state = client.get(_url(sid, f"/bookings/{bid}"), headers=h["owner"]).json()
        assert set(state["member_ids"]) == {owner, editor}
        # someone the booking is not for cannot be in the split
        assert _expense(client, h["owner"], sid, booking_id=bid, split_member_ids=[owner, contrib]).status_code == 422
        # no explicit list: the split defaults to the booking's travellers only
        view = _expense(client, h["owner"], sid, booking_id=bid)
        assert view.status_code == 201
        split = client.get(_url(sid, ""), headers=h["owner"]).json()["expenses"][0]["splits"]
        assert {s["user_id"] for s in split} == {owner, editor}


def test_spending_overview_shows_only_my_own_part_per_currency():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-mine")
        oid, eid = str(_uid(emails["owner"])), str(_uid(emails["editor"]))
        # Owner pays 200 EUR for owner + editor (100 each), and 90 EUR for all four (not including the viewer check below).
        _expense(client, h["owner"], sid, amount="200.00", split_member_ids=[oid, eid])
        _expense(client, h["owner"], sid, amount="2009.00", currency="ZAR", split_member_ids=[oid, eid], spent_on="2099-03-13")
        # A personal expense by the editor, and one by the owner.
        for who, amount in (("editor", "30.00"), ("owner", "12.00")):
            client.post("/api/v1/living/expenses", json={
                "travel_space_id": sid, "name": "Coffee", "category": "other", "amount": amount, "currency": "EUR", "spent_on": "2099-03-14",
            }, headers=h[who])

        def mine(who):
            rows = client.get(f"/api/v1/living/expenses?travel_space_id={sid}", headers=h[who]).json()
            out = {}
            for r in rows:
                out[r["currency"]] = out.get(r["currency"], Decimal("0")) + Decimal(r["amount"])
            return out

        assert mine("editor") == {"EUR": Decimal("130.00"), "ZAR": Decimal("1004.50")}
        assert mine("owner") == {"EUR": Decimal("112.00"), "ZAR": Decimal("1004.50")}
        assert mine("viewer") == {}


def test_group_total_counts_every_split_and_no_personal_expenses():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-total")
        oid, eid = str(_uid(emails["owner"])), str(_uid(emails["editor"]))
        _expense(client, h["owner"], sid, amount="200.00", split_member_ids=[oid, eid])
        _expense(client, h["editor"], sid, amount="50.00", currency="ZAR", split_member_ids=[oid, eid], spent_on="2099-03-13")
        for who in ("owner", "editor"):
            client.post("/api/v1/living/expenses", json={
                "travel_space_id": sid, "name": "Coffee", "category": "other", "amount": "12.00", "currency": "EUR", "spent_on": "2099-03-14",
            }, headers=h[who])
        for who in ("owner", "viewer"):
            total = client.get(_url(sid), headers=h[who]).json()["group_total"]
            assert total == [{"currency": "EUR", "amount": "200.00"}, {"currency": "ZAR", "amount": "50.00"}]


def test_unsplit_own_booking_counts_as_my_spending_and_budgets_are_per_person():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led-unsplit")
        assert client.patch(f"/api/v1/travel-spaces/{sid}", json={"is_group": True}, headers=h["owner"]).status_code == 200
        oid, eid = str(_uid(emails["owner"])), str(_uid(emails["editor"]))
        post = lambda body: client.post("/api/v1/bookings", json={"travel_space_id": sid, **body}, headers=h["owner"])  # noqa: E731
        flight = post({"category": "flight", "provider": "HKG-MUC", "price_amount": "500.00", "price_currency": "EUR", "traveller_ids": [oid]})
        hotel = post({"category": "accommodation", "provider": "Hotel", "price_amount": "300.00", "price_currency": "EUR", "traveller_ids": [oid, eid]})
        assert flight.status_code == 201 and hotel.status_code == 201
        # The hotel is split: it counts once, as each person's half. The flight is the owner's alone.
        assert _expense(client, h["owner"], sid, amount="300.00", booking_id=hotel.json()["id"], split_member_ids=[oid, eid]).status_code == 201

        def mine(who):
            rows = client.get(f"/api/v1/living/expenses?travel_space_id={sid}", headers=h[who]).json()
            return sorted((r["name"], Decimal(r["amount"])) for r in rows)

        assert ("HKG-MUC", Decimal("500.00")) in mine("owner")
        assert sum(a for _, a in mine("owner")) == Decimal("650.00")
        assert sum(a for _, a in mine("editor")) == Decimal("150.00")
        totals = client.get(f"/api/v1/living/exchange?travel_space_id={sid}", headers=h["owner"]).json()
        assert "650" in str(totals)

        for who, amount in (("owner", "200000"), ("editor", "150000")):
            client.put("/api/v1/trip-budgets", json={"travel_space_id": sid, "amount": amount, "currency": "INR"}, headers=h[who])
        for who, amount in (("owner", "200000"), ("editor", "150000")):
            got = client.get(f"/api/v1/trip-budgets?travel_space_id={sid}", headers=h[who]).json()
            assert Decimal(got["amount"]) == Decimal(amount)
