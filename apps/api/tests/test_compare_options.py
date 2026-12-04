import os
import tempfile
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services.compare import rank  # noqa: E402

API = "/api/v1"


def _opt(cost, rating=None, cancel=None, breakfast=None, currency="USD"):
    return SimpleNamespace(
        id=uuid4(), estimated_cost=Decimal(cost) if cost else None, currency=currency,
        rating=Decimal(rating) if rating else None, free_cancellation=cancel, breakfast_included=breakfast,
    )


def test_rank_orders():
    cheap = _opt("119", "8.7", False)
    flex = _opt("128", "8.9", True, True)
    blank = _opt(None)
    opts = [cheap, flex, blank]
    assert rank(opts, {}, "price")[0][0] is cheap
    assert rank(opts, {}, "price")[-1][0] is blank
    assert rank(opts, {}, "cancellation")[0][0] is flex
    assert rank(opts, {}, "best")[0][0] is flex
    assert rank(opts, {cheap.id: 5}, "best")[0][1] > 0


def test_compare_endpoint():
    with TestClient(create_app()) as client:
        r = client.post(f"{API}/auth/dev-login", json={"email": "cmp-a@t.test", "display_name": "C"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        space = client.post(f"{API}/travel-spaces", json={"title": "Ubud"}, headers=h).json()["id"]
        slot = client.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Where to stay", "kind": "stay"}, headers=h).json()["id"]
        base = {"currency": "USD", "provider": "Booking.com", "url": "https://example.com/a"}
        client.post(f"{API}/slots/{slot}/options", json={**base, "title": "Villa", "estimated_cost": "128", "free_cancellation": True, "breakfast_included": True, "rating": "8.9"}, headers=h)
        client.post(f"{API}/slots/{slot}/options", json={**base, "title": "Villa", "provider": "Agoda", "estimated_cost": "119", "free_cancellation": False, "rating": "8.7"}, headers=h)
        price = client.get(f"{API}/slots/{slot}/compare", params={"sort": "price"}, headers=h).json()
        assert price["options"][0]["provider"] == "Agoda"
        assert price["options"][1]["free_cancellation"] is True
        best = client.get(f"{API}/slots/{slot}/compare", headers=h).json()
        assert best["options"][0]["provider"] == "Booking.com" and best["disclosure"]
        assert client.get(f"{API}/slots/{slot}/compare", params={"sort": "x"}, headers=h).status_code == 422
        bad = client.post(f"{API}/slots/{slot}/options", json={"title": "x", "rating": "11"}, headers=h)
        assert bad.status_code == 422
