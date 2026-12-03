import io
import json
import os
import tempfile
import zipfile
from datetime import date

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services.passes import parse_bcbp, pkpass_to_text, read_pkpass  # noqa: E402

API = "/api/v1"
# IATA sample: DESMARAIS/LUC, PNR ABC123, YUL to FRA, Air Canada 0834, day 226, seat 1A
BCBP = "M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 226F001A0025 100"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "P"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def test_bcbp_is_read_by_code():
    legs = parse_bcbp(BCBP, today=date(2027, 8, 1))
    assert len(legs) == 1
    leg = legs[0]
    assert (leg["pnr"], leg["origin"], leg["destination"], leg["flight_number"]) == ("ABC123", "YUL", "FRA", "AC834")
    assert leg["date"] == "2027-08-14" and leg["passenger"] == "Luc Desmarais" and leg["seat"] == "1A"
    assert parse_bcbp("not a boarding pass at all, just some text that is long enough") == []
    assert parse_bcbp("M1" + "x" * 80) == []


def _pkpass(data):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("pass.json", json.dumps(data))
    return buf.getvalue()


def test_pkpass_reading_and_limits():
    assert read_pkpass(b"nope") is None
    assert read_pkpass(b"x" * 3_000_000) is None
    data = read_pkpass(_pkpass({"organizationName": "Air Canada", "barcodes": [{"message": BCBP}]}))
    subject, body = pkpass_to_text(data, today=date(2027, 8, 1))
    assert "Booking reference: ABC123" in body and subject == "Boarding pass"


def test_barcode_and_pkpass_land_in_one_booking():
    with TestClient(create_app()) as client:
        h = _login(client, "pass-a@travelos.test")
        bad = client.post(f"{API}/documents/barcode", headers=h, json={"text": "x" * 40})
        assert bad.status_code == 422
        a = client.post(f"{API}/documents/barcode", headers=h, json={"text": BCBP})
        assert a.status_code == 200, a.text
        assert a.json()["booking_id"] or a.json()["status"]
        files = {"file": ("trip.pkpass", _pkpass({"organizationName": "Air Canada", "barcodes": [{"message": BCBP}]}))}
        b = client.post(f"{API}/documents", headers=h, files=files)
        assert b.status_code == 200, b.text
        bookings = client.get(f"{API}/bookings", headers=h).json()
        assert len(bookings) == 1, bookings
        assert bookings[0]["confirmation_reference"] == "ABC123" and bookings[0]["provider"] == "Air Canada"
        broken = client.post(f"{API}/documents", headers=h, files={"file": ("x.pkpass", b"junk")})
        assert broken.status_code == 422
