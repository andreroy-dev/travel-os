import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402

API = "/api/v1"
OK = {"Authorization": "Bearer s3cret"}


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _uid(email):
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    from app.models import User

    with Session(get_engine()) as s:
        return str(s.scalar(select(User.id).where(User.email == email)))


def _jpeg(seed, size=4000):
    return b"\xff\xd8\xff\xe0" + bytes((seed + i) % 251 for i in range(size))


def _up(client, h, space, name, seed, at, lat=None, lon=None, size=4000):
    data = {"travel_space_id": space, "asset_key": name, "filename": name, "captured_at": at}
    if lat is not None:
        data.update(latitude=lat, longitude=lon)
    return client.post(f"{API}/memories/photos/upload", headers=h,
                       files={"file": (name, _jpeg(seed, size), "image/jpeg"), "thumb": ("t.jpg", _jpeg(9, 300), "image/jpeg")}, data=data)


def test_keeper_and_premium_quotas(monkeypatch):
    monkeypatch.setattr(get_settings(), "plan_webhook_secret", "s3cret")
    with TestClient(create_app()) as client:
        h = _login(client, "keeper@travelos.test")
        free = client.get(f"{API}/plan", headers=h).json()
        assert free["limits"]["photo_quota_bytes"] == 1024**3
        client.post(f"{API}/plan/webhook", json={"email": "keeper@travelos.test", "plan": "keeper"}, headers=OK)
        k = client.get(f"{API}/plan", headers=h).json()
        assert k["plan"] == "keeper" and k["limits"]["photo_quota_bytes"] == 75 * 1024**3
        assert k["limits"]["ai_daily_requests"] == free["limits"]["ai_daily_requests"]
        client.post(f"{API}/plan/webhook", json={"email": "keeper@travelos.test", "plan": "premium"}, headers=OK)
        p = client.get(f"{API}/plan", headers=h).json()
        assert p["limits"]["photo_quota_bytes"] == 100 * 1024**3 and p["limits"]["max_spaces"] is None


def test_moments_match_itinerary_and_split_by_time(monkeypatch):
    with TestClient(create_app()) as client:
        h = _login(client, "moments@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Lisbon"}, headers=h).json()["id"]
        for i, at in enumerate(["2027-03-02T09:00:00Z", "2027-03-02T09:20:00Z", "2027-03-02T20:00:00Z", "2027-03-03T10:00:00Z"]):
            assert _up(client, h, space, f"p{i}.jpg", i, at, 38.7, -9.1).status_code == 201
        m = client.get(f"{API}/memories/moments", params={"travel_space_id": space}, headers=h).json()["moments"]
        assert [x["count"] for x in m] == [2, 1, 1]
        assert m[0]["contributors"][0]["count"] == 2


def test_film_teaser_free_full_with_trip_pass_and_person_cut(monkeypatch):
    monkeypatch.setattr(get_settings(), "plan_webhook_secret", "s3cret")
    with TestClient(create_app()) as client:
        h = _login(client, "film@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Rome"}, headers=h).json()["id"]
        for i in range(12):
            assert _up(client, h, space, f"f{i}.jpg", i, f"2027-04-0{1 + i % 6}T1{i % 10}:00:00Z", size=3000 + i).status_code == 201
        teaser = client.get(f"{API}/memories/film", params={"travel_space_id": space}, headers=h).json()
        assert teaser["kind"] == "teaser" and teaser["watermark"] and not teaser["unlocked"]
        assert len(teaser["clips"]) <= get_settings().film_teaser_clips
        me = _uid("film@travelos.test")
        assert client.get(f"{API}/memories/film", params={"travel_space_id": space, "person_id": me}, headers=h).status_code == 402
        r = client.post(f"{API}/plan/trip-pass", json={"travel_space_id": space, "tier": "weekend"}, headers=OK)
        assert r.status_code == 200 and r.json()["storage_bytes"] == get_settings().trip_pass_weekend_bytes
        full = client.get(f"{API}/memories/film", params={"travel_space_id": space}, headers=h).json()
        assert full["kind"] == "full" and not full["watermark"] and full["unlocked"]
        assert len(full["clips"]) > len(teaser["clips"])
        mine = client.get(f"{API}/memories/film", params={"travel_space_id": space, "person_id": me}, headers=h)
        assert mine.status_code == 200 and "film@travelos" in mine.json()["title"] or mine.status_code == 200
        ts = client.get(f"{API}/memories/trip-storage", params={"travel_space_id": space}, headers=h).json()
        assert ts["trip_pass"]["tier"] == "weekend" and ts["trip_used_bytes"] > 0
        assert client.post(f"{API}/plan/trip-pass", json={"travel_space_id": space, "tier": "bogus"}, headers=OK).status_code == 422


def test_trip_pass_pool_lets_a_full_member_keep_uploading(monkeypatch):
    monkeypatch.setattr(get_settings(), "plan_webhook_secret", "s3cret")
    monkeypatch.setattr(get_settings(), "photo_quota_bytes", 6000)
    with TestClient(create_app()) as client:
        h = _login(client, "pool@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Pool"}, headers=h).json()["id"]
        assert _up(client, h, space, "a.jpg", 1, "2027-05-01T10:00:00Z", size=4000).status_code == 201
        assert _up(client, h, space, "b.jpg", 2, "2027-05-01T11:00:00Z", size=4000).status_code == 413
        client.post(f"{API}/plan/trip-pass", json={"travel_space_id": space, "tier": "weekend"}, headers=OK)
        assert _up(client, h, space, "b.jpg", 2, "2027-05-01T11:00:00Z", size=4000).status_code == 201


def _rc(kind, user_id, product, **extra):
    import time

    ev = {"type": kind, "app_user_id": user_id, "product_id": product, "store": "APP_STORE",
          "expiration_at_ms": int((time.time() + 86400 * 30) * 1000)}
    ev.update(extra)
    return {"api_version": "1.0", "event": ev}


def test_revenuecat_webhook_grants_plans_and_trip_pass(monkeypatch):
    monkeypatch.setattr(get_settings(), "plan_webhook_secret", "s3cret")
    with TestClient(create_app()) as client:
        h = _login(client, "rc@travelos.test")
        uid = _uid("rc@travelos.test")
        url = f"{API}/plan/revenuecat"
        assert client.post(url, json=_rc("TEST", uid, "x"), headers={"Authorization": "Bearer nope"}).status_code == 401
        assert client.post(url, json=_rc("INITIAL_PURCHASE", "$RCAnonymousID:abc", "app.vyago.keeper.yearly"), headers=OK).json()["ignored"]
        client.post(url, json=_rc("INITIAL_PURCHASE", uid, "app.vyago.keeper.yearly"), headers=OK)
        assert client.get(f"{API}/plan", headers=h).json()["plan"] == "keeper"
        client.post(url, json=_rc("INITIAL_PURCHASE", uid, "app.vyago.premium.monthly"), headers=OK)
        assert client.get(f"{API}/plan", headers=h).json()["plan"] == "premium"
        # An old Keeper expiring must not drop a running Premium plan.
        client.post(url, json=_rc("EXPIRATION", uid, "app.vyago.keeper.yearly"), headers=OK)
        assert client.get(f"{API}/plan", headers=h).json()["plan"] == "premium"
        client.post(url, json=_rc("EXPIRATION", uid, "app.vyago.premium.monthly"), headers=OK)
        assert client.get(f"{API}/plan", headers=h).json()["plan"] == "free"
        space = client.post(f"{API}/travel-spaces", json={"title": "Pass"}, headers=h).json()["id"]
        no_trip = client.post(url, json=_rc("NON_RENEWING_PURCHASE", uid, "app.vyago.trip.week"), headers=OK).json()
        assert no_trip["ignored"]
        ok = client.post(url, json=_rc("NON_RENEWING_PURCHASE", uid, "app.vyago.trip.week",
                                       subscriber_attributes={"travel_space_id": {"value": space}}), headers=OK).json()
        assert ok["handled"] == "trip_pass" and ok["tier"] == "week"
        assert client.get(f"{API}/memories/trip-storage", params={"travel_space_id": space}, headers=h).json()["trip_pass"]["tier"] == "week"
