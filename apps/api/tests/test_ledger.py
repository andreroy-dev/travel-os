from decimal import Decimal

from tests.test_trip_members import TestClient, _setup, create_app, _uid  # noqa: F401


def _url(sid, tail=""):
    return f"/api/v1/travel-spaces/{sid}/ledger{tail}"


def _expense(client, h, sid, **kw):
    body = {"name": "Dinner", "amount": "90.00", "currency": "EUR", "spent_on": "2099-03-12"} | kw
    return client.post(_url(sid, "/expenses"), json=body, headers=h)


def _net(view):
    return {b["display_name"].split("-")[0]: Decimal(b["net"]) for b in view["balances"]}


def test_same_currency_even_split_balances_to_zero():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led1")
        r = _expense(client, h["owner"], sid, amount="100.00")
        assert r.status_code == 201
        view = r.json()
        assert view["currency"] == "EUR"
        assert view["expenses"][0]["fx_rate"] == "1"
        net = _net(view)
        assert sum(net.values()) == 0
        assert net["owner"] == Decimal("100.00") - Decimal("25.00")  # 4 members, owner paid
        assert all(v == Decimal("-25.00") for k, v in net.items() if k != "owner")


def test_cents_never_leak_on_uneven_splits():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led2")
        view = _expense(client, h["owner"], sid, amount="100.00").json()
        assert sum(_net(view).values()) == 0
        view = _expense(client, h["editor"], sid, amount="10.00", split_member_ids=[str(_uid(emails["owner"])), str(_uid(emails["editor"])), str(_uid(emails["viewer"]))]).json()
        assert sum(_net(view).values()) == 0


def test_rate_is_fixed_at_entry_and_missing_rate_needs_manual():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led3")
        _expense(client, h["owner"], sid, amount="10.00", currency="EUR")
        # manual rate converts into the trip currency and is stored on the row
        r = _expense(client, h["owner"], sid, amount="100.00", currency="XYZ", rate="0.5", spent_on="2099-03-13")
        assert r.status_code == 201
        row = r.json()["expenses"][0]
        assert row["ledger_amount"] == "50.00" and row["fx_date"] == "manual"
        # a currency with no published rate and no manual rate is refused
        refused = _expense(client, h["owner"], sid, amount="5.00", currency="QQQ")
        assert refused.status_code == 422


def test_payments_settle_balances_and_suggest_transfers():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led4")
        view = _expense(
            client, h["owner"], sid, amount="60.00",
            split_member_ids=[str(_uid(emails["owner"])), str(_uid(emails["editor"]))],
        ).json()
        assert len(view["transfers"]) == 1
        t = view["transfers"][0]
        assert t["amount"] == "30.00" and t["to_user_id"] == str(_uid(emails["owner"]))
        view = client.post(
            _url(sid, "/payments"),
            json={"from_user_id": t["from_user_id"], "to_user_id": t["to_user_id"], "amount": "30.00"},
            headers=h["editor"],
        ).json()
        assert view["transfers"] == []
        assert all(Decimal(b["net"]) == 0 for b in view["balances"])
        pid = view["payments"][0]["id"]
        view = client.delete(_url(sid, f"/payments/{pid}"), headers=h["editor"]).json()
        assert len(view["transfers"]) == 1


def test_roles_and_strangers():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led5")
        assert _expense(client, h["owner"], sid).status_code == 201
        assert client.get(_url(sid), headers=h["viewer"]).status_code == 200
        assert _expense(client, h["viewer"], sid).status_code == 403
        assert _expense(client, h["contrib"], sid).status_code == 403
        assert client.get(_url(sid), headers=h["stranger"]).status_code == 404
        assert _expense(client, h["stranger"], sid).status_code == 404
        # paying person and split people must be on the trip
        outsider = str(_uid(emails["stranger"]))
        assert _expense(client, h["owner"], sid, paid_by_user_id=outsider).status_code == 422
        assert _expense(client, h["owner"], sid, split_member_ids=[outsider]).status_code == 422


def test_currency_is_owner_only_and_locks_after_first_expense():
    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "led6")
        assert client.put(_url(sid, "/currency"), json={"currency": "USD"}, headers=h["editor"]).status_code == 403
        assert client.put(_url(sid, "/currency"), json={"currency": "usd"}, headers=h["owner"]).json()["currency"] == "USD"
        r = _expense(client, h["owner"], sid, amount="10.00", currency="USD")
        eid = r.json()["expenses"][0]["id"]
        assert client.put(_url(sid, "/currency"), json={"currency": "GBP"}, headers=h["owner"]).status_code == 409
        view = client.delete(_url(sid, f"/expenses/{eid}"), headers=h["editor"]).json()
        assert view["expenses"] == [] and view["can_change_currency"] is True
