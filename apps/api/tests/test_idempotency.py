import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "Idem"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def test_retried_expense_is_applied_once():
    with TestClient(create_app()) as client:
        h = _login(client, "idem-a@t.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Retry"}, headers=h).json()["id"]
        url = f"{API}/travel-spaces/{space}/ledger/expenses"
        body = {"name": "Dinner", "amount": "40.00", "currency": "EUR", "spent_on": "2026-12-01"}
        first = client.post(url, json=body, headers={**h, "Idempotency-Key": "k-1"})
        again = client.post(url, json=body, headers={**h, "Idempotency-Key": "k-1"})
        assert first.status_code == 201 and again.status_code == 201
        assert first.json() == again.json()
        # A different key is a different expense.
        client.post(url, json=body, headers={**h, "Idempotency-Key": "k-2"})
        # No key: never deduplicated.
        client.post(url, json=body, headers=h)
        view = client.get(f"{API}/travel-spaces/{space}/ledger", headers=h).json()
        assert len(view["expenses"]) == 3


def test_key_reused_for_another_change_is_refused():
    with TestClient(create_app()) as client:
        h = _login(client, "idem-b@t.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Retry2"}, headers=h).json()["id"]
        url = f"{API}/travel-spaces/{space}/ledger/expenses"
        body = {"name": "Taxi", "amount": "10.00", "currency": "EUR", "spent_on": "2026-12-01"}
        assert client.post(url, json=body, headers={**h, "Idempotency-Key": "shared"}).status_code == 201
        me = "00000000-0000-0000-0000-000000000001"
        pay = {"from_user_id": me, "to_user_id": me, "amount": "1", "currency": "EUR"}
        r = client.post(f"{API}/travel-spaces/{space}/ledger/payments", json=pay, headers={**h, "Idempotency-Key": "shared"})
        assert r.status_code == 409
