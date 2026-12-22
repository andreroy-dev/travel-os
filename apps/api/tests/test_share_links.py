import json
import os
import re
import tempfile
import uuid
from datetime import UTC, datetime
from io import BytesIO

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import ShareLink, TripMember, TripRole, User  # noqa: E402
from app.models.entities import Booking, BookingCategory, BookingSourceKind, TravelSpace  # noqa: E402
from app.services import document_files  # noqa: E402
from app.services.share_links import new_share_id  # noqa: E402

API = "/api/v1"
WEB = "https://vyago.app"
COORD = re.compile(r"\d{1,3}\.\d{4,}")
PUBLIC_KEYS = {"shareId", "firstName", "object", "heading", "title", "summary", "altText", "draft", "imageUrl",
               "ogImageUrl", "url", "createdAt"}
BANNED_KEYS = re.compile(r"email|user|hotel|property|address|street|booking|confirmation|seat|flight|provider|"
                         r"lat|lon|coord|ref|space|trip_?id|tripId", re.I)


@pytest.fixture(autouse=True)
def _uploads(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    monkeypatch.setattr(get_settings(), "public_web_url", WEB)


def _login(c: TestClient, email: str, name: str = "Maya Example") -> dict:
    r = c.post(f"{API}/auth/dev-login", json={"email": email, "display_name": name})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _image(kind: str = "JPEG", color=(29, 116, 99), size=(270, 480)) -> bytes:
    mode = "RGBA" if kind == "PNG" else "RGB"
    img = Image.new(mode, size, (*color, 0) if mode == "RGBA" else color)
    out = BytesIO()
    img.save(out, kind)
    return out.getvalue()


def _trip(c: TestClient, h: dict, title: str = "Lisbon to Tokyo", dated: bool = True) -> str:
    body = {"title": title}
    if dated:
        body |= {
            "start_date": "2027-04-03", "end_date": "2027-04-16",
            "cities": [
                {"name": "Lisbon", "country_code": "PT", "nights": 2},
                {"name": "Istanbul", "country_code": "TR", "nights": 2},
                {"name": "Tokyo", "country_code": "JP", "nights": 9},
            ],
        }
    r = c.post(f"{API}/travel-spaces", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _meta(ref: str, obj: str = "trip", template: str = "ledger", **extra) -> str:
    return json.dumps({"object": obj, "refId": ref, "template": template, "format": "story",
                       "background": extra.pop("background", "teal"), "toggles": extra.pop("toggles", {"days": True}),
                       **extra})


def _post(c: TestClient, h: dict, meta: str, raw: bytes | None = None, name: str = "card.jpg", ctype: str = "image/jpeg"):
    return c.post(f"{API}/share-links", data={"meta": meta}, files={"image": (name, raw or _image(), ctype)}, headers=h)


def _stored(key: str) -> bool:
    return (document_files._root() / key).is_file()


def _link(share_id: str) -> ShareLink:
    with Session(get_engine()) as s:
        return s.scalar(select(ShareLink).where(ShareLink.share_id == share_id))


def test_share_id_is_ten_random_base62_characters():
    ids = {new_share_id() for _ in range(2000)}
    assert len(ids) == 2000
    assert all(re.fullmatch(r"[A-Za-z0-9]{10}", i) for i in ids)


def test_create_reuse_refresh_list_and_revoke():
    with TestClient(create_app()) as c:
        h = _login(c, "links-owner@t.test")
        other = _login(c, "links-other@t.test")
        sid = _trip(c, h)

        first = _post(c, h, _meta(sid))
        assert first.status_code == 200, first.text
        body = first.json()
        share_id = body["shareId"]
        assert re.fullmatch(r"[A-Za-z0-9]{10}", share_id)
        assert body["url"] == f"{WEB}/c/{share_id}" and body["reused"] is False
        old = _link(share_id)
        assert old.space_id == uuid.UUID(sid) and old.title == "Lisbon to Tokyo"
        assert _stored(old.image_key) and _stored(old.og_key)
        assert share_id not in old.image_key and sid.replace("-", "") not in old.image_key

        # Same design again (e.g. after a draft is confirmed): same link, new image, old files gone.
        again = _post(c, h, _meta(sid), _image(color=(14, 59, 53)))
        assert again.json() == {"shareId": share_id, "url": body["url"], "reused": True}
        new = _link(share_id)
        assert new.image_key != old.image_key and _stored(new.image_key)
        assert not _stored(old.image_key) and not _stored(old.og_key)
        served = c.get(f"/c/{share_id}/image")
        assert served.content == (document_files._root() / new.image_key).read_bytes()

        # Toggles are part of the design: different toggles, different link.
        third = _post(c, h, _meta(sid, toggles={"days": False}))
        assert third.json()["shareId"] != share_id
        png = _post(c, h, _meta(sid, background="clear"), _image("PNG"), "card.png", "image/png")
        assert png.status_code == 200, png.text

        listed = c.get(f"{API}/share-links", headers=h).json()["links"]
        assert len(listed) == 3
        item = next(x for x in listed if x["shareId"] == share_id)
        assert set(item) == {"shareId", "url", "object", "title", "createdAt", "updatedAt", "thumbnailUrl", "thumbnailPath"}
        assert item["thumbnailUrl"].startswith(f"{WEB}/c/{share_id}/image?v=")
        assert c.get(item["thumbnailPath"]).status_code == 200
        assert c.get(f"{API}/share-links", headers=other).json()["links"] == []

        # Only the owner can stop sharing.
        assert c.delete(f"{API}/share-links/{share_id}", headers=other).status_code == 404
        assert c.delete(f"{API}/share-links/{share_id}", headers=h).status_code == 204
        assert not _stored(new.image_key) and not _stored(new.og_key)
        gone = c.get(f"{API}/public/share-links/{share_id}")
        assert gone.status_code == 410
        page = c.get(f"/c/{share_id}")
        assert page.status_code == 410 and "This card isn't shared any more." in page.text
        assert c.get(f"/c/{share_id}/image").status_code == 410
        assert len(c.get(f"{API}/share-links", headers=h).json()["links"]) == 2

        # Sharing the same design after stopping makes a fresh link.
        fresh = _post(c, h, _meta(sid)).json()
        assert fresh["shareId"] != share_id and fresh["reused"] is False


def test_image_checks_size_and_type():
    with TestClient(create_app()) as c:
        h = _login(c, "links-checks@t.test")
        sid = _trip(c, h)
        big = b"\xff\xd8\xff\xe0" + os.urandom(4 * 1024 * 1024)
        r = _post(c, h, _meta(sid), big)
        assert r.status_code == 413 and "4 MB" in r.json()["detail"]
        gif = _post(c, h, _meta(sid), b"GIF89a" + b"\x00" * 100, "card.gif", "image/gif")
        assert gif.status_code == 415 and "JPEG or PNG" in gif.json()["detail"]
        # Declared as JPEG but the bytes say otherwise.
        webp = _post(c, h, _meta(sid), b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 64)
        assert webp.status_code == 415
        broken = _post(c, h, _meta(sid), b"\xff\xd8\xff\xe0" + b"\x00" * 200)
        assert broken.status_code == 422
        assert _post(c, h, json.dumps({"object": "trip"}), _image()).status_code == 422
        assert _post(c, h, _meta(sid, background="neon")).status_code == 422
        assert _post(c, h, _meta(sid, obj="photo")).status_code == 422
        assert _post(c, h, "not json").status_code == 422


def test_cannot_share_someone_elses_trip_or_unearned_objects():
    with TestClient(create_app()) as c:
        owner = _login(c, "links-trip-owner@t.test")
        stranger = _login(c, "links-stranger@t.test")
        sid = _trip(c, owner)
        assert _post(c, stranger, _meta(sid)).status_code == 404
        assert _post(c, stranger, _meta(sid, obj="map", template="routeLine")).status_code == 404
        assert _post(c, owner, _meta("not-a-uuid")).status_code == 404
        assert _post(c, owner, _meta("countries", obj="milestone", template="medal")).status_code == 404
        assert _post(c, owner, _meta("JP", obj="new_country", template="unlock")).status_code == 404
        assert _post(c, owner, _meta("2027", obj="wrapped", template="bigNumber")).status_code == 404
        # A member of the trip (any role) can share it.
        with Session(get_engine()) as s:
            uid = s.scalar(select(User.id).where(User.email == "links-stranger@t.test"))
            s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=uid, role=TripRole.viewer))
            s.commit()
        assert _post(c, stranger, _meta(sid)).status_code == 200


def test_public_json_and_page_are_allowlisted():
    with TestClient(create_app()) as c:
        h = _login(c, "maya.private@t.test", "Maya Example")
        sid = _trip(c, h)
        with Session(get_engine()) as s:
            space = s.get(TravelSpace, uuid.UUID(sid))
            s.add(Booking(
                id=uuid.uuid4(), user_id=space.user_id, travel_space_id=space.id,
                category=BookingCategory.flight, provider="Secret Air", source=BookingSourceKind.gmail,
                confirmation_reference="ZX9Q2K", starts_at=datetime(2027, 4, 5, 9, 15, tzinfo=UTC),
                location_label="Hotel Avenida, Rua Augusta 12, Lisbon", latitude=38.711234, longitude=-9.139876,
                details={"segments": [{"flight_number": "TK1760"}]}, seats=["14C"],
            ))
            s.commit()
            user_id = str(space.user_id)
        share_id = _post(c, h, _meta(sid)).json()["shareId"]

        r = c.get(f"{API}/public/share-links/{share_id}")
        assert r.status_code == 200
        data = r.json()
        assert set(data) == PUBLIC_KEYS
        assert data["firstName"] == "Maya" and data["heading"] == "Maya's trip"
        assert data["title"] == "Lisbon to Tokyo" and data["draft"] is False
        assert data["altText"] == "Trip card: Lisbon to Tokyo, 14 days, 3 countries, 3 cities, " \
            + data["summary"].split(" · ")[3] + ", April 2027."
        assert data["imageUrl"].startswith(f"{WEB}/c/{share_id}/image?v=")
        assert data["ogImageUrl"].startswith(f"{WEB}/c/{share_id}/og.png?v=")
        assert r.headers["x-robots-tag"] == "noindex"

        page = c.get(f"/c/{share_id}")
        assert page.status_code == 200 and page.headers["content-type"].startswith("text/html")
        sources = {"json": json.dumps(data), "html": page.text,
                   "list": json.dumps(c.get(f"{API}/share-links", headers=h).json())}
        forbidden = ("maya.private", "@t.test", "Example", user_id, user_id.replace("-", ""), sid, sid.replace("-", ""),
                     "Secret Air", "Avenida", "Augusta", "TK1760", "ZX9Q2K", "14C", "38.71", "-9.13")
        for where, text in sources.items():
            if where == "list":
                continue  # the owner's own list is signed in; it is checked for ids only below
            for value in forbidden:
                assert value not in text, (where, value)
            assert not COORD.search(text), where
        assert not [k for k in data if BANNED_KEYS.search(k)]
        for value in (user_id, "Secret Air", "Avenida", "TK1760", "ZX9Q2K"):
            assert value not in sources["list"]

        with Session(get_engine()) as s:
            assert s.scalar(select(ShareLink.view_count).where(ShareLink.share_id == share_id)) == 2


def test_no_display_name_means_a_vyago_traveller():
    with TestClient(create_app()) as c:
        h = _login(c, "quiet.person@t.test", "quiet.person")
        sid = _trip(c, h)
        share_id = _post(c, h, _meta(sid)).json()["shareId"]
        data = c.get(f"{API}/public/share-links/{share_id}").json()
        assert data["firstName"] == "A Vyago traveller"
        assert "quiet" not in json.dumps(data) and "quiet" not in c.get(f"/c/{share_id}").text


def test_page_escapes_the_title_and_has_preview_tags():
    with TestClient(create_app()) as c:
        h = _login(c, "links-xss@t.test", '<b>Eve</b> "Q"')
        evil = '<script>alert("x")</script> & "Tokyo" \'nights\''
        sid = _trip(c, h, title=evil, dated=False)
        share_id = _post(c, h, _meta(sid)).json()["shareId"]
        page = c.get(f"/c/{share_id}")
        html = page.text
        assert page.status_code == 200
        assert "<script" not in html and "<b>Eve" not in html
        assert "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;Tokyo&quot;" in html
        assert '<meta name="robots" content="noindex">' in html
        assert "Draft trip" in html
        for tag in ("og:title", "og:description", "og:image", "og:url", "twitter:card"):
            assert f'"{tag}"' in html
        assert '<meta property="og:image:width" content="1200">' in html
        assert '<meta property="og:image:height" content="630">' in html
        assert '<meta name="twitter:card" content="summary_large_image">' in html
        og = re.search(r'<meta property="og:image" content="([^"]+)"', html).group(1)
        assert og.startswith(f"{WEB}/c/{share_id}/og.png?v=")
        assert "Make yours" in html and f'href="{WEB}/#beta"' in html
        assert "noindex" in page.headers["x-robots-tag"]
        assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
        assert "script-src" not in page.headers["content-security-policy"]


def test_og_image_is_a_1200_by_630_png_and_images_cache_briefly():
    with TestClient(create_app()) as c:
        h = _login(c, "links-og@t.test")
        sid = _trip(c, h)
        share_id = _post(c, h, _meta(sid), _image(size=(1080, 1920))).json()["shareId"]
        for path in (f"/c/{share_id}/og.png", f"{API}/public/share-links/{share_id}/og.png"):
            r = c.get(path)
            assert r.status_code == 200 and r.headers["content-type"] == "image/png"
            assert r.headers["cache-control"] == "public, max-age=300"
            img = Image.open(BytesIO(r.content))
            assert img.format == "PNG" and img.size == (1200, 630)
        card = c.get(f"{API}/public/share-links/{share_id}/image")
        assert card.headers["content-type"] == "image/jpeg" and card.headers["cache-control"] == "public, max-age=300"


def test_unknown_links_are_404():
    with TestClient(create_app()) as c:
        assert c.get(f"{API}/public/share-links/AAAAAAAAAA").status_code == 404
        assert c.get(f"{API}/public/share-links/bad").status_code == 404
        assert c.get(f"{API}/public/share-links/AAAAAAAAAA/og.png").status_code == 404
        page = c.get("/c/AAAAAAAAAA")
        assert page.status_code == 404 and "find this card" in page.text and "noindex" in page.text
        assert c.get("/c/AAAAAAAAAA/image").status_code == 404


def test_the_31st_link_in_an_hour_is_refused():
    with TestClient(create_app()) as c:
        h = _login(c, "links-limit@t.test")
        sid = _trip(c, h)
        small = _image(size=(54, 96))
        for i in range(30):
            assert _post(c, h, _meta(sid, template=f"t{i}"), small).status_code == 200
        r = _post(c, h, _meta(sid, template="t30"), small)
        assert r.status_code == 429 and r.json()["code"] == "rate_limited"
        # Someone else is not affected.
        other = _login(c, "links-limit-2@t.test")
        assert _post(c, other, _meta(_trip(c, other)), small).status_code == 200


def test_public_routes_are_rate_limited_per_address(monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_public_share_per_minute", 3)
    with TestClient(create_app()) as c:
        codes = [c.get("/c/AAAAAAAAAA").status_code for _ in range(4)]
        assert codes == [404, 404, 404, 429]


def test_deleting_the_trip_revokes_its_links():
    with TestClient(create_app()) as c:
        owner = _login(c, "links-del-owner@t.test")
        member = _login(c, "links-del-member@t.test")
        sid = _trip(c, owner)
        keep_sid = _trip(c, owner, title="Other trip")
        with Session(get_engine()) as s:
            uid = s.scalar(select(User.id).where(User.email == "links-del-member@t.test"))
            s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=uid, role=TripRole.viewer))
            s.commit()
        mine = _post(c, owner, _meta(sid)).json()["shareId"]
        theirs = _post(c, member, _meta(sid, obj="map", template="routeLine")).json()["shareId"]
        kept = _post(c, owner, _meta(keep_sid)).json()["shareId"]
        keys = [_link(mine).image_key, _link(theirs).og_key]

        assert c.delete(f"{API}/travel-spaces/{sid}", headers=owner).status_code == 204
        assert c.get(f"{API}/public/share-links/{mine}").status_code == 410
        assert c.get(f"{API}/public/share-links/{theirs}").status_code == 410
        assert c.get(f"{API}/public/share-links/{kept}").status_code == 200
        assert not any(_stored(k) for k in keys)
        assert [x["shareId"] for x in c.get(f"{API}/share-links", headers=member).json()["links"]] == []


def test_deleting_the_account_removes_every_link_and_image():
    with TestClient(create_app()) as c:
        h = _login(c, "links-leaver@t.test")
        member = _login(c, "links-leaver-friend@t.test")
        sid = _trip(c, h)
        with Session(get_engine()) as s:
            uid = s.scalar(select(User.id).where(User.email == "links-leaver-friend@t.test"))
            s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=uid, role=TripRole.viewer))
            s.commit()
        own = _post(c, h, _meta(sid)).json()["shareId"]
        friends = _post(c, member, _meta(sid, template="stopline")).json()["shareId"]
        keys = [k for sh in (own, friends) for k in (_link(sh).image_key, _link(sh).og_key)]
        assert all(_stored(k) for k in keys)

        assert c.delete(f"{API}/users/me", headers=h).status_code == 204
        with Session(get_engine()) as s:
            assert s.scalars(select(ShareLink).where(ShareLink.share_id.in_([own, friends]))).all() == []
        assert not any(_stored(k) for k in keys)
        assert c.get(f"{API}/public/share-links/{own}").status_code == 404
        assert c.get(f"/c/{friends}").status_code == 404


def test_links_and_the_public_page_log_object_only_events(caplog):
    with TestClient(create_app()) as c:
        h = _login(c, "links-events@t.test")
        sid = _trip(c, h)
        with caplog.at_level("INFO", logger="travel_os"):
            share_id = _post(c, h, _meta(sid)).json()["shareId"]
            _post(c, h, _meta(sid))  # same design: reused, not a new link
            page = c.get(f"/c/{share_id}")
            assert f'href="/c/{share_id}/make"' in page.text
            made = c.get(f"/c/{share_id}/make", follow_redirects=False)
            assert made.status_code == 302 and made.headers["location"] == f"{WEB}/#beta"
            assert c.get("/c/zzzzzzzzzz/make", follow_redirects=False).status_code == 302
            assert c.delete(f"{API}/share-links/{share_id}", headers=h).status_code == 204
        lines = [json.loads(r.getMessage()[len("share_event "):]) for r in caplog.records
                 if r.getMessage().startswith("share_event ")]
        assert [(x["event"], x["props"]) for x in lines] == [
            ("share_link_created", {"object": "trip"}),
            ("web_card_viewed", {"object": "trip"}),
            ("web_make_yours_clicked", {"object": "trip"}),
            ("share_link_revoked", {"object": "trip"}),
        ]
        assert "Lisbon" not in "".join(r.getMessage() for r in caplog.records if r.getMessage().startswith("share_event"))


def test_stats_switched_off_on_the_card_stay_off_the_public_page():
    with TestClient(create_app()) as c:
        h = _login(c, "links-toggles@t.test")
        sid = _trip(c, h)
        full = _post(c, h, _meta(sid)).json()["shareId"]
        assert "day" in _link(full).summary and re.search(r"20\d\d", _link(full).summary)
        off = {"days": False, "countries": False, "cities": False, "distance": False, "dates": False}
        bare = _post(c, h, _meta(sid, toggles=off)).json()["shareId"]
        assert _link(bare).summary == ""
        page = c.get(f"/c/{bare}")
        assert page.status_code == 200
        assert c.get(f"/c/{bare}/og.png").status_code == 200


def test_a_cut_off_image_is_refused():
    with TestClient(create_app()) as c:
        h = _login(c, "links-cut@t.test")
        sid = _trip(c, h)
        whole = _image(size=(1080, 1920))
        assert _post(c, h, _meta(sid), whole[: len(whole) // 2]).status_code == 422


def test_leaving_or_being_removed_revokes_only_that_persons_links():
    with TestClient(create_app()) as c:
        owner = _login(c, "links-leave-owner@t.test")
        sid = _trip(c, owner)
        people = {}
        for name in ("stay", "leave", "removed"):
            people[name] = _login(c, f"links-{name}@t.test")
            with Session(get_engine()) as s:
                uid = s.scalar(select(User.id).where(User.email == f"links-{name}@t.test"))
                s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=uid, role=TripRole.viewer))
                s.commit()
        removed_id = uid
        links = {n: _post(c, h, _meta(sid)).json()["shareId"] for n, h in {**people, "owner": owner}.items()}
        key = _link(links["leave"]).image_key

        assert c.post(f"{API}/travel-spaces/{sid}/leave", headers=people["leave"]).status_code == 204
        assert c.delete(f"{API}/travel-spaces/{sid}/members/{removed_id}", headers=owner).status_code == 204
        status = {n: c.get(f"{API}/public/share-links/{x}").status_code for n, x in links.items()}
        assert status == {"stay": 200, "owner": 200, "leave": 410, "removed": 410}
        assert not _stored(key)
