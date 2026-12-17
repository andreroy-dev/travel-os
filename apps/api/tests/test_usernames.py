import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"


def _login(client, email, name):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": name}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def test_pick_check_and_clash():
    with TestClient(create_app()) as c:
        a = _login(c, "ana-un@t.test", "Ana Silva")
        b = _login(c, "ben-un@t.test", "Ben")
        assert c.get(f"{API}/users/me", headers=a).json()["username"] is None
        # with no name the check offers a suggestion from the display name
        hint = c.get(f"{API}/users/username-check", headers=a).json()
        assert hint["username"] == "ana.silva" and hint["available"] is True
        r = c.patch(f"{API}/users/me", json={"username": "@Ana.Silva"}, headers=a)
        assert r.status_code == 200 and r.json()["username"] == "ana.silva"
        # taken for someone else, case-insensitively, but fine for its owner
        assert c.patch(f"{API}/users/me", json={"username": "ANA.SILVA"}, headers=b).status_code == 409
        check = c.get(f"{API}/users/username-check", params={"name": "ana.silva"}, headers=b).json()
        assert check["available"] is False and "taken" in check["reason"]
        assert c.get(f"{API}/users/username-check", params={"name": "ana.silva"}, headers=a).json()["available"]
        # the suggestion skips taken names
        assert c.get(f"{API}/users/username-check", headers=b).json()["username"] == "ben"


def test_invalid_and_reserved_names_refused():
    with TestClient(create_app()) as c:
        a = _login(c, "cara-un@t.test", "Cara")
        for bad in ("ab", "1abc", "has space", "dots..twice", "ends.", "admin", "x" * 31):
            r = c.patch(f"{API}/users/me", json={"username": bad}, headers=a)
            assert r.status_code == 422, (bad, r.text)
        assert c.patch(f"{API}/users/me", json={"display_name": "   "}, headers=a).status_code == 422
        # once picked it can be changed, not removed
        assert c.patch(f"{API}/users/me", json={"username": ""}, headers=a).status_code == 200
        c.patch(f"{API}/users/me", json={"username": "cara_t"}, headers=a)
        assert c.patch(f"{API}/users/me", json={"username": ""}, headers=a).status_code == 422
        assert c.get(f"{API}/users/me", headers=a).json()["username"] == "cara_t"


def test_name_email_and_username_saved_together():
    with TestClient(create_app()) as c:
        a = _login(c, "eli-un@t.test", "Traveller")
        assert c.get(f"{API}/users/me", headers=a).json()["contact_email"] is None
        for bad in ("eli", "eli@", "eli@host", "e li@t.test", "eli@t..test"):
            assert c.patch(f"{API}/users/me", json={"contact_email": bad}, headers=a).status_code == 422, bad
        body = {"display_name": "Eli Moss", "contact_email": " Eli.Real@T.test ", "username": "eli.moss"}
        me = c.patch(f"{API}/users/me", json=body, headers=a).json()
        assert (me["display_name"], me["contact_email"], me["username"]) == ("Eli Moss", "eli.real@t.test", "eli.moss")
        # the sign-in address is untouched, and two people may type the same contact address
        assert me["email"] == "eli-un@t.test"
        b = _login(c, "fay-un@t.test", "Fay")
        assert c.patch(f"{API}/users/me", json={"contact_email": "eli.real@t.test"}, headers=b).status_code == 200


def test_username_lost_to_someone_else_while_saving(monkeypatch):
    with TestClient(create_app()) as c:
        a = _login(c, "gus-un@t.test", "Gus")
        b = _login(c, "hal-un@t.test", "Hal")
        c.patch(f"{API}/users/me", json={"username": "race.name"}, headers=a)
        monkeypatch.setattr("app.services.usernames.taken", lambda *args, **kwargs: False)
        r = c.patch(f"{API}/users/me", json={"username": "race.name"}, headers=b)
        assert r.status_code == 409, r.text


def test_members_show_username():
    with TestClient(create_app()) as c:
        a = _login(c, "dee-un@t.test", "Dee")
        c.patch(f"{API}/users/me", json={"username": "dee.travels"}, headers=a)
        space = c.post(f"{API}/travel-spaces", json={"title": "Oslo", "kind": "holiday"}, headers=a).json()["id"]
        members = c.get(f"{API}/travel-spaces/{space}/members", headers=a).json()
        assert members[0]["username"] == "dee.travels"
