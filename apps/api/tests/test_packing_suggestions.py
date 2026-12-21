import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/packing_suggest.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"


def test_suggestions_come_from_other_trips_and_skip_what_is_listed():
    with TestClient(create_app()) as c:
        tok = c.post(f"{API}/auth/dev-login", json={"email": "pack@travelos.test", "display_name": "Pa"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}

        def trip(title, start, end):
            return c.post(f"{API}/travel-spaces", json={"title": title, "start_date": start, "end_date": end}, headers=h).json()["id"]

        def pack(space, label, packed=True):
            item = c.post(f"{API}/packing", json={"travel_space_id": space, "label": label}, headers=h).json()
            if packed:
                c.patch(f"{API}/packing/{item['id']}", json={"packed": True}, headers=h)

        short = trip("Weekend", "2099-03-01", "2099-03-03")
        long = trip("Spain and Jan", "2099-01-01", "2099-01-30")
        now = trip("Lisbon", "2099-05-01", "2099-05-04")
        for label in ("Passport", "Sunscreen", "Charger"):
            pack(short, label)
        pack(short, "Never packed", packed=False)
        for label in ("Passport", "Thermals"):
            pack(long, label)
        pack(now, "charger")  # already on this list, different case

        got = c.get(f"{API}/packing/suggestions?travel_space_id={now}", headers=h).json()
        labels = [g["label"] for g in got]
        assert "Charger" not in labels and "Never packed" not in labels
        assert labels[0] == "Passport"  # on two trips, one of similar length
        assert set(labels) == {"Passport", "Sunscreen", "Thermals"}
        assert got[0]["trips"] == 2
        # Passport and Charger are already on the weekend list, so only Thermals is left to suggest.
        assert [g["label"] for g in c.get(f"{API}/packing/suggestions?travel_space_id={short}", headers=h).json()] == ["Thermals"]
