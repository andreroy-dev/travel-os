import base64
import os
import tempfile
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import ForwardSender  # noqa: E402
from app.services import forwarding  # noqa: E402

SECRET = {"X-Inbound-Secret": "inbound-test-secret"}
INBOUND = "/api/v1/emails/inbound"


def confirmation(ref: str) -> str:
    return (
        "Booking confirmation\n"
        f"Confirmation number: {ref}\n"
        "Check-in January 4, 2027\nCheck-out January 6, 2027\nMEININGER Hotel\n"
    )


def _on(monkeypatch, authserv: str | None = None) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "inbound_email_domain", "in.example.test")
    monkeypatch.setattr(get_settings(), "inbound_email_secret", "inbound-test-secret")
    monkeypatch.setattr(get_settings(), "inbound_authserv_id", authserv)


def _login(client, email):
    token = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "T"}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _address(client, headers) -> str:
    return client.get("/api/v1/users/me/forwarding", headers=headers).json()["address"]


def _pdf(text: str) -> bytes:
    """A one-page PDF holding a few lines of text."""
    lines = " ".join(f"({line}) Tj T*" for line in text.strip().splitlines())
    stream = f"BT /F1 12 Tf 14 TL 50 750 Td {lines} ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{offset:010d} 00000 n \n".encode() for offset in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return out


def test_mail_that_fails_authentication_is_refused(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "spoofed@travelos.test")
        address = _address(client, h)
        # A forged From with no verdicts at all.
        bare = client.post(INBOUND, json={"to": address, "from": "spoofed@travelos.test", "text": confirmation("1001")},
                           headers=SECRET)
        assert bare.status_code == 200 and bare.json()["status"] == "rejected"
        # DKIM passes, but for somebody else's domain.
        other = client.post(
            INBOUND,
            json={"to": address, "from": "spoofed@travelos.test", "text": confirmation("1002"),
                  "headers": {"Authentication-Results": "mx.in.example.test; spf=fail smtp.mailfrom=evil.test; "
                                                        "dkim=pass header.d=evil.test; dmarc=fail header.from=travelos.test"}},
            headers=SECRET,
        )
        assert other.json()["status"] == "rejected"
        # A bare SPF pass names no domain, so proves nothing.
        assert client.post(INBOUND, json={"to": address, "from": "spoofed@travelos.test", "spf": "pass",
                                          "text": confirmation("1003")}, headers=SECRET).json()["status"] == "rejected"
        notes = client.get("/api/v1/notifications", headers=h).json()
        assert sum(n["kind"] == "forward_rejected" for n in notes) == 1  # told once, not three times
        assert client.get("/api/v1/bookings", headers=h).json() == []


def test_aligned_dkim_or_spf_is_accepted_and_only_the_trusted_header_counts(monkeypatch):
    _on(monkeypatch, authserv="mx.in.example.test")
    with TestClient(create_app()) as client:
        h = _login(client, "aligned@mail.travelos.test")
        address = _address(client, h)
        dkim = client.post(
            INBOUND,
            json={"to": address, "from": "Aligned <aligned@mail.travelos.test>", "text": confirmation("2001"),
                  "headers": {"Authentication-Results": "mx.in.example.test; dkim=pass header.d=travelos.test"}},
            headers=SECRET,
        )
        assert dkim.json()["status"] == "imported"
        # The sender wrote its own "pass" header; ours says nothing passed.
        forged = (
            b"Authentication-Results: mx.in.example.test; spf=fail smtp.mailfrom=travelos.test\r\n"
            b"Authentication-Results: fake.example; dmarc=pass\r\n"
            b"From: aligned@mail.travelos.test\r\nTo: " + address.encode() + b"\r\nSubject: Booking\r\n"
            b"Message-ID: <forged@x>\r\n\r\n" + confirmation("2002").encode()
        )
        refused = client.post(INBOUND, json={"to": address, "raw": base64.b64encode(forged).decode()}, headers=SECRET)
        assert refused.json()["status"] == "rejected"


def test_unknown_sender_is_held_until_confirmed_and_blocked_senders_are_ignored(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "owner@travelos.test")
        address = _address(client, h)
        held = client.post(INBOUND, json={"to": address, "from": "Owner.Work+trips@googlemail.com", "dmarc": "pass",
                                          "subject": "Booking", "text": confirmation("3001")}, headers=SECRET)
        assert held.json()["status"] == "held"
        assert client.get("/api/v1/bookings", headers=h).json() == []
        state = client.get("/api/v1/users/me/forwarding", headers=h).json()
        pending = next(s for s in state["senders"] if s["status"] == "pending")
        assert pending["email"] == "ownerwork@gmail.com" and pending["held"] == 1
        assert any(n["kind"] == "forward_sender" for n in client.get("/api/v1/notifications", headers=h).json())

        # Nobody else can confirm it.
        stranger = _login(client, "stranger@travelos.test")
        assert client.post(f"/api/v1/users/me/forwarding/senders/{pending['id']}/confirm",
                           headers=stranger).status_code == 404

        confirmed = client.post(f"/api/v1/users/me/forwarding/senders/{pending['id']}/confirm", headers=h)
        assert confirmed.status_code == 200 and confirmed.json()[0]["status"] == "imported"
        assert len(client.get("/api/v1/bookings", headers=h).json()) == 1
        # Now trusted: the next one imports directly.
        direct = client.post(INBOUND, json={"to": address, "from": "ownerwork@gmail.com", "dmarc": "pass",
                                            "subject": "Booking", "text": confirmation("3002")}, headers=SECRET)
        assert direct.json()["status"] == "imported"

        client.post(INBOUND, json={"to": address, "from": "someone@else.test", "dmarc": "pass",
                                   "text": confirmation("3003")}, headers=SECRET)
        other = next(s for s in client.get("/api/v1/users/me/forwarding", headers=h).json()["senders"]
                     if s["email"] == "someone@else.test")
        client.post(f"/api/v1/users/me/forwarding/senders/{other['id']}/reject", headers=h)
        again = client.post(INBOUND, json={"to": address, "from": "someone@else.test", "dmarc": "pass",
                                           "text": confirmation("3004")}, headers=SECRET)
        assert again.json()["status"] == "blocked"
        assert len(client.get("/api/v1/bookings", headers=h).json()) == 2


def test_rotating_retires_the_old_address(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "rotate@travelos.test")
        old = _address(client, h)
        assert _address(client, h) == old  # stable until rotated
        new = client.post("/api/v1/users/me/forwarding/rotate", headers=h).json()["address"]
        assert new != old
        mail = {"from": "rotate@travelos.test", "dmarc": "pass", "text": confirmation("4001")}
        assert client.post(INBOUND, json={"to": old, **mail}, headers=SECRET).status_code == 404
        # A +tag on the new address still reaches it; so does a list of recipients.
        tagged = new.replace("@", "+hotels@")
        ok = client.post(INBOUND, json={"to": f"friend@else.test, {tagged}", **mail}, headers=SECRET)
        assert ok.json()["status"] == "imported"


def test_gmail_forwarding_confirmation_is_passed_on(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "gmailfwd@travelos.test")
        address = _address(client, h)
        result = client.post(
            INBOUND,
            json={"to": address, "from": "Gmail Team <forwarding-noreply@google.com>", "dkim": "{@google.com : pass}",
                  "subject": "(#123) Gmail Forwarding Confirmation",
                  "text": "someone has requested to automatically forward mail.\nConfirmation code: 845123907\n"},
            headers=SECRET,
        ).json()
        assert result["status"] == "gmail_confirmation"
        note = next(n for n in client.get("/api/v1/notifications", headers=h).json()
                    if n["kind"] == "forward_gmail_confirm")
        assert "845123907" in note["body"]


def test_pdf_and_forwarded_message_attachments_are_read(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "attach@travelos.test")
        address = _address(client, h)
        pdf = base64.b64encode(_pdf(confirmation("5001"))).decode()
        parsed = client.post(
            INBOUND,
            json={"to": address, "from": "attach@travelos.test", "dmarc": "pass", "subject": "Fwd: your stay",
                  "text": "see attached", "attachments": [{"filename": "stay.pdf", "content_type": "application/pdf",
                                                            "content_base64": pdf}]},
            headers=SECRET,
        ).json()
        refs = [p for p in parsed["parts"] if p["status"] == "imported"]
        assert len(refs) == 1

        # "Forward as attachment" in a raw MIME message.
        inner = EmailMessage()
        inner["From"] = "bookings@hotel.example"
        inner["Subject"] = "Booking confirmation"
        inner.set_content(confirmation("5002"))
        outer = EmailMessage()
        outer["From"] = "attach@travelos.test"
        outer["To"] = address
        outer["Subject"] = "Fwd: Booking confirmation"
        outer["Message-ID"] = "<outer-5002@travelos.test>"
        outer["Authentication-Results"] = "mx.in.example.test; dmarc=pass header.from=travelos.test"
        outer.set_content("forwarding this")
        outer.add_attachment(inner)
        raw = client.post(INBOUND, json={"to": address, "raw": base64.b64encode(outer.as_bytes()).decode()},
                          headers=SECRET).json()
        assert any(p["status"] == "imported" for p in raw["parts"])
        refs = {b["confirmation_reference"] for b in client.get("/api/v1/bookings", headers=h).json()}
        assert {"5001", "5002"} <= refs
        # The same message again is a duplicate, not a second booking.
        again = client.post(INBOUND, json={"to": address, "raw": base64.b64encode(outer.as_bytes()).decode()},
                            headers=SECRET).json()
        assert all(p["status"] != "imported" for p in again["parts"])


def test_gmail_auto_forward_trusts_the_forwarding_mailbox_only_when_authenticated(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "auto@gmail.com")
        address = _address(client, h)
        # Gmail keeps the hotel's From and signs the hop as gmail.com.
        ok = client.post(
            INBOUND,
            json={"to": address, "from": "reservations@hotel.example", "text": confirmation("6001"),
                  "headers": {"X-Forwarded-For": "auto@gmail.com " + address,
                              "Authentication-Results": "mx.in.example.test; spf=pass smtp.mailfrom=auto+caf_=x@gmail.com; "
                                                        "dkim=pass header.d=hotel.example; dmarc=fail"}},
            headers=SECRET,
        ).json()
        assert ok["status"] == "imported"
        # The header alone, from a server that is not Gmail, proves nothing.
        forged = client.post(
            INBOUND,
            json={"to": address, "from": "reservations@hotel.example", "text": confirmation("6002"),
                  "headers": {"X-Forwarded-For": "auto@gmail.com " + address,
                              "Authentication-Results": "mx.in.example.test; spf=pass smtp.mailfrom=bounce@hotel.example; "
                                                        "dkim=pass header.d=hotel.example"}},
            headers=SECRET,
        ).json()
        # Authenticated as the hotel, which is not this person's mailbox: held, not imported.
        assert forged["status"] == "held"


def test_held_text_is_cleared_after_a_week(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "purge@travelos.test")
        address = _address(client, h)
        client.post(INBOUND, json={"to": address, "from": "old@else.test", "dmarc": "pass",
                                   "text": confirmation("7001")}, headers=SECRET)
        with Session(get_engine()) as s:
            assert forwarding.purge_held(s, datetime.now(UTC)) == 0
            assert forwarding.purge_held(s, datetime.now(UTC) + timedelta(days=8)) >= 1
            row = s.scalar(select(ForwardSender).where(ForwardSender.email == "old@else.test"))
            assert row.held is None and row.status == "pending"


def test_org_domain_and_address_normalising():
    assert forwarding.org_domain("mail.airline.co.uk") == "airline.co.uk"
    assert forwarding.org_domain("em.booking.com") == "booking.com"
    assert forwarding.normalize_address("A.B+x@GoogleMail.com") == "ab@gmail.com"
    assert forwarding.normalize_address("A.B+x@example.com") == "a.b+x@example.com"


def test_gmail_confirmation_code_is_found_in_subject_and_link_is_included(monkeypatch):
    _on(monkeypatch)
    with TestClient(create_app()) as client:
        h = _login(client, "gmailfwd2@travelos.test")
        address = _address(client, h)
        client.post(
            INBOUND,
            json={"to": address, "from": "Gmail Team <forwarding-noreply@google.com>", "dkim": "{@google.com : pass}",
                  "subject": "(#612345678) Gmail Forwarding Confirmation - Receive Mail from a@gmail.com",
                  "text": "Please confirm.\nhttps://mail-settings.google.com/mail/vf-abc123-xyz\n"},
            headers=SECRET,
        )
        note = next(n for n in client.get("/api/v1/notifications", headers=h).json()
                    if n["kind"] == "forward_gmail_confirm")
        assert "612345678" in note["body"]
        assert "https://mail-settings.google.com/mail/vf-abc123-xyz" in note["body"]
