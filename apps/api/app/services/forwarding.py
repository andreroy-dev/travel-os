"""Private forwarding addresses, and who may send booking mail to them.

Each person gets a random address (<token>@<inbound domain>). Mail to it is imported only
when it provably comes from one of their own mailboxes:

1. The receiving provider's SPF/DKIM/DMARC verdicts must authenticate the sender: DMARC
   pass, or a passing DKIM signature or SPF check whose domain matches the sender's.
   Anything else is refused and the person is told, so a forged "From" never lands.
2. The authenticated sender must be theirs: the sign-in address, a linked Gmail inbox, or
   an address they confirmed. Mail from any other address is held (text only, a week at
   most) until they answer "Is this yours?".

Gmail's automatic forwarding keeps the airline's "From" and names the forwarding mailbox in
X-Forwarded-For. That mailbox counts as the sender only when SPF or DKIM authenticates its
domain on the hop, so the header alone proves nothing.
"""

from __future__ import annotations

import base64
import hashlib
import html as html_lib
import re
import secrets
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import getaddresses, parseaddr
from io import BytesIO

from pypdf import PdfReader
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import (
    BookingSourceKind,
    ForwardSender,
    Integration,
    IntegrationProvider,
    Notification,
    User,
)
from app.services.ingest import InboundMessage, IngestResult, ingest_message
from app.services.push import queue_push

TOKEN_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
TOKEN_LENGTH = 12
HOLD_DAYS = 7
MAX_HELD = 5
MAX_HELD_TEXT = 60_000
MAX_PARTS = 6
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

SENDER_KIND = "forward_sender"
REJECTED_KIND = "forward_rejected"
GMAIL_CONFIRM_KIND = "forward_gmail_confirm"
GMAIL_FORWARDING_SENDER = "forwarding-noreply@google.com"

_GMAIL_DOMAINS = {"gmail.com", "googlemail.com"}
_SECOND_LEVEL = {"co", "com", "org", "net", "ac", "gov", "edu", "ne", "or", "go"}


# --- addresses -----------------------------------------------------------------------


def normalize_address(address: str | None) -> str:
    """Lower-case; Gmail ignores dots and +tags, so those collapse too."""
    address = (address or "").strip().lower()
    if "@" not in address:
        return address
    local, domain = address.rsplit("@", 1)
    if domain in _GMAIL_DOMAINS:
        local = local.split("+", 1)[0].replace(".", "")
        domain = "gmail.com"
    return f"{local}@{domain}"


def org_domain(domain: str | None) -> str:
    """The registrable part of a domain, near enough: mail.airline.co.uk -> airline.co.uk."""
    labels = [label for label in (domain or "").strip(".").lower().split(".") if label]
    if len(labels) >= 3 and len(labels[-1]) == 2 and labels[-2] in _SECOND_LEVEL:
        return ".".join(labels[-3:])
    return ".".join(labels[-2:])


def _domain_of(address: str | None) -> str:
    return (address or "").rsplit("@", 1)[-1].lower() if address and "@" in address else ""


def _aligned(domain: str | None, address: str | None) -> bool:
    return bool(domain) and bool(_domain_of(address)) and org_domain(domain) == org_domain(_domain_of(address))


def forwarding_available() -> bool:
    settings = get_settings()
    return bool(settings.inbound_email_domain and settings.inbound_email_secret)


def _new_token(session: Session) -> str:
    while True:
        token = "".join(secrets.choice(TOKEN_ALPHABET) for _ in range(TOKEN_LENGTH))
        if session.scalar(select(User.id).where(User.forward_token == token)) is None:
            return token


def address_for(session: Session, user: User) -> str | None:
    """The person's forwarding address, created on first use. None when no domain is set up."""
    if not forwarding_available():
        return None
    if not user.forward_token:
        user.forward_token = _new_token(session)
        session.commit()
    return f"{user.forward_token}@{get_settings().inbound_email_domain}"


def rotate(session: Session, user: User) -> str | None:
    """Replace the address. Mail to the old one is refused from now on."""
    user.forward_token = _new_token(session)
    session.commit()
    return address_for(session, user)


def user_for_recipient(session: Session, recipients: list[str]) -> User | None:
    domain = (get_settings().inbound_email_domain or "").lower()
    for recipient in recipients:
        address = parseaddr(recipient)[1].lower() or recipient.strip().lower()
        if _domain_of(address) != domain:
            continue
        token = address.rsplit("@", 1)[0].split("+", 1)[0]
        if not token:
            continue
        user = session.scalar(select(User).where(User.forward_token == token))
        if user is not None:
            return user
    return None


# --- parsing -------------------------------------------------------------------------


@dataclass
class Part:
    """One piece of text to import: the message body, or an attachment."""

    key: str
    subject: str
    text: str


@dataclass
class ParsedMail:
    from_address: str = ""
    subject: str = ""
    message_id: str = ""
    parts: list[Part] = field(default_factory=list)
    # Topmost first: each receiving hop adds its header above the previous ones.
    auth_results: list[str] = field(default_factory=list)
    forwarded_for: str = ""
    spf: str | None = None
    dkim: str | None = None
    dmarc: str | None = None


def _strip_html(markup: str) -> str:
    markup = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", markup)
    markup = re.sub(r"(?i)<br\s*/?>|</(p|div|tr|li|h\d)>", "\n", markup)
    text = html_lib.unescape(re.sub(r"<[^>]+>", " ", markup))
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\n\s*\n+", "\n\n", text)).strip()


def _pdf_text(raw: bytes) -> str:
    try:
        return "\n".join(page.extract_text() or "" for page in PdfReader(BytesIO(raw)).pages).strip()
    except Exception:  # noqa: BLE001 - a broken PDF is skipped, not fatal
        return ""


def _attachment_text(filename: str, content_type: str, raw: bytes) -> str:
    if len(raw) > MAX_ATTACHMENT_BYTES:
        return ""
    name = (filename or "").lower()
    kind = (content_type or "").lower()
    if kind == "application/pdf" or name.endswith(".pdf"):
        return _pdf_text(raw)
    if kind.startswith("text/") or name.endswith((".txt", ".ics", ".eml")):
        decoded = raw.decode("utf-8", errors="replace")
        return _strip_html(decoded) if "html" in kind or name.endswith((".htm", ".html")) else decoded.strip()
    return ""


def _body_text(message: EmailMessage) -> str:
    plain = message.get_body(preferencelist=("plain",))
    if plain is not None:
        return plain.get_content().strip()
    rich = message.get_body(preferencelist=("html",))
    return _strip_html(rich.get_content()) if rich is not None else ""


def _key(*pieces: str) -> str:
    return hashlib.sha256("\x1f".join(pieces).encode()).hexdigest()[:24]


def _first_address(value: str | None) -> str:
    found = [address for _, address in getaddresses([value or ""]) if "@" in address]
    return found[0].lower() if found else ""


def _forwarded_for(value: str | None) -> str:
    """Gmail writes X-Forwarded-For as "mailbox@gmail.com destination@..." (space separated)."""
    first = (value or "").replace(",", " ").split()
    return _first_address(first[0]) if first else ""


def parse_mime(raw: bytes) -> ParsedMail:
    message: EmailMessage = BytesParser(policy=policy.default).parsebytes(raw)
    subject = str(message.get("subject", "") or "")
    message_id = str(message.get("message-id", "") or "").strip()
    base = message_id or _key(subject, str(message.get("date", "")))
    parsed = ParsedMail(
        from_address=_first_address(str(message.get("from", ""))),
        subject=subject,
        message_id=message_id,
        auth_results=[str(value) for value in message.get_all("authentication-results", [])],
        forwarded_for=_forwarded_for(str(message.get("x-forwarded-for", ""))),
    )
    body = _body_text(message)
    if body:
        parsed.parts.append(Part(key=_key(base, "body"), subject=subject, text=body))
    for index, attachment in enumerate(message.iter_attachments()):
        if len(parsed.parts) >= MAX_PARTS:
            break
        kind = attachment.get_content_type()
        if kind == "message/rfc822":
            # "Forward as attachment": the original email rides inside.
            inner = attachment.get_content()
            inner_text = _body_text(inner) if isinstance(inner, EmailMessage) else ""
            inner_subject = str(inner.get("subject", "")) if isinstance(inner, EmailMessage) else subject
            text = inner_text
        else:
            payload = attachment.get_payload(decode=True) or b""
            text = _attachment_text(attachment.get_filename() or "", kind, payload)
            inner_subject = f"{subject} ({attachment.get_filename() or 'attachment'})"
        if text:
            parsed.parts.append(Part(key=_key(base, f"a{index}"), subject=inner_subject, text=text))
    return parsed


def parse_fields(payload) -> ParsedMail:
    """A provider that already parsed the message (to, from, subject, text, html, headers...)."""
    headers = {str(k).lower(): str(v) for k, v in (payload.headers or {}).items()}
    subject = payload.subject or headers.get("subject", "")
    message_id = (payload.message_id or headers.get("message-id", "")).strip()
    base = message_id or _key(subject, payload.text or payload.html or "")
    parsed = ParsedMail(
        from_address=_first_address(payload.from_ or headers.get("from", "")),
        subject=subject,
        message_id=message_id,
        auth_results=[headers["authentication-results"]] if headers.get("authentication-results") else [],
        forwarded_for=_forwarded_for(headers.get("x-forwarded-for", "")),
        spf=payload.spf,
        dkim=payload.dkim,
        dmarc=payload.dmarc,
    )
    body = (payload.text or "").strip() or _strip_html(payload.html or "")
    if body:
        parsed.parts.append(Part(key=_key(base, "body"), subject=subject, text=body))
    for index, attachment in enumerate(payload.attachments or []):
        if len(parsed.parts) >= MAX_PARTS:
            break
        try:
            raw = base64.b64decode(attachment.content_base64, validate=False)
        except (ValueError, TypeError):
            continue
        text = _attachment_text(attachment.filename, attachment.content_type, raw)
        if text:
            parsed.parts.append(
                Part(key=_key(base, f"a{index}"), subject=f"{subject} ({attachment.filename})", text=text)
            )
    return parsed


# --- authentication ------------------------------------------------------------------


@dataclass
class Verdicts:
    dmarc_pass: bool = False
    dkim_domains: list[str] = field(default_factory=list)  # header.d of passing signatures
    spf_domain: str | None = None  # smtp.mailfrom domain when SPF passed
    bare_dkim_pass: bool = False  # a provider verdict with no domain attached
    bare_dmarc_pass: bool = False
    seen: bool = False  # any verdict at all


_METHOD = re.compile(r"\b(spf|dkim|dmarc)\s*=\s*([a-z]+)([^;]*)", re.I)


def _prop(rest: str, name: str) -> str | None:
    match = re.search(rf"\b{re.escape(name)}\s*=\s*\"?([^\s;\"]+)", rest, re.I)
    return match.group(1).lower() if match else None


def _trusted_header(headers: list[str]) -> str | None:
    """The receiving provider's own header: the topmost, or the one naming its authserv-id."""
    if not headers:
        return None
    authserv = (get_settings().inbound_authserv_id or "").strip().lower()
    if not authserv:
        return headers[0]
    for header in headers:
        if header.strip().split(";", 1)[0].strip().lower().split()[0:1] == [authserv]:
            return header
    return None


def verdicts(parsed: ParsedMail) -> Verdicts:
    out = Verdicts()
    header = _trusted_header(parsed.auth_results)
    if header:
        for method, result, rest in _METHOD.findall(header):
            method, passed = method.lower(), result.lower() == "pass"
            out.seen = True
            if not passed:
                continue
            if method == "dmarc":
                out.dmarc_pass = True
            elif method == "dkim":
                domain = _prop(rest, "header.d") or _domain_of(_prop(rest, "header.i"))
                if domain:
                    out.dkim_domains.append(domain)
            elif method == "spf":
                mailfrom = _prop(rest, "smtp.mailfrom")
                out.spf_domain = _domain_of(mailfrom) or mailfrom
    for name in ("spf", "dkim", "dmarc"):
        value = (getattr(parsed, name) or "").strip().lower()
        if not value:
            continue
        out.seen = True
        if name == "dmarc" and value.startswith("pass"):
            out.bare_dmarc_pass = True
        elif name == "dkim":
            # SendGrid style: "{@airline.com : pass, @mailer.net : fail}", or just "pass".
            signed = re.findall(r"@([a-z0-9.-]+)\s*:\s*pass", value)
            out.dkim_domains.extend(signed)
            if value == "pass":
                out.bare_dkim_pass = True
        # A bare SPF "pass" names no domain, so it cannot vouch for the sender.
    return out


def _vouches_for(v: Verdicts, address: str, *, allow_dmarc: bool) -> bool:
    if allow_dmarc and (v.dmarc_pass or v.bare_dmarc_pass or v.bare_dkim_pass):
        return True
    if any(_aligned(domain, address) for domain in v.dkim_domains):
        return True
    return _aligned(v.spf_domain, address)


def authenticated_sender(parsed: ParsedMail) -> str | None:
    """The mailbox the verdicts prove this came from, or None when nothing proves it."""
    v = verdicts(parsed)
    if parsed.forwarded_for and _vouches_for(v, parsed.forwarded_for, allow_dmarc=False):
        return parsed.forwarded_for
    if parsed.from_address and _vouches_for(v, parsed.from_address, allow_dmarc=True):
        return parsed.from_address
    return None


# --- senders -------------------------------------------------------------------------


def own_addresses(session: Session, user: User) -> dict[str, str]:
    """Addresses trusted without asking: normalized address -> where it comes from."""
    own = {normalize_address(user.email): "sign-in"} if user.email else {}
    for account in session.scalars(
        select(Integration.external_account).where(
            Integration.user_id == user.id,
            Integration.provider == IntegrationProvider.gmail,
            Integration.external_account.is_not(None),
        )
    ):
        own.setdefault(normalize_address(account), "gmail")
    return own


def sender_list(session: Session, user: User) -> list[dict]:
    own = own_addresses(session, user)
    out = [
        {"id": None, "email": email, "status": "verified", "source": source, "held": 0}
        for email, source in own.items()
    ]
    rows = session.scalars(
        select(ForwardSender).where(ForwardSender.user_id == user.id).order_by(ForwardSender.created_at)
    )
    for row in rows:
        if row.email in own:
            continue
        out.append(
            {"id": row.id, "email": row.email, "status": row.status, "source": "added", "held": len(row.held or [])}
        )
    return out


def _notify_once(session: Session, user_id: uuid.UUID, kind: str, title: str, body: str) -> None:
    """One unread notice of a kind with the same title is enough."""
    if session.scalar(
        select(Notification.id).where(
            Notification.user_id == user_id,
            Notification.kind == kind,
            Notification.title == title,
            Notification.read_at.is_(None),
        )
    ):
        return
    session.add(Notification(user_id=user_id, kind=kind, title=title, body=body))
    queue_push(session, user_id, title, body, kind)


def _import(session: Session, user: User, parts: list[dict], sender_domain: str | None) -> list[IngestResult]:
    results = []
    for part in parts:
        results.append(
            ingest_message(
                session,
                user.id,
                InboundMessage(
                    external_id=f"forward:{part['key']}",
                    subject=part.get("subject") or "Forwarded confirmation",
                    body=part["text"],
                    source=BookingSourceKind.forward,
                    received_at=datetime.now(UTC),
                    sender_domain=sender_domain,
                ),
            )
        )
    return results


def _hold(session: Session, user: User, sender: str, parts: list[Part], sender_domain: str | None) -> ForwardSender:
    row = session.scalar(
        select(ForwardSender).where(ForwardSender.user_id == user.id, ForwardSender.email == sender)
    )
    if row is None:
        row = ForwardSender(user_id=user.id, email=sender, status="pending")
        session.add(row)
    held = list(row.held or [])
    known = {item["key"] for item in held}
    for part in parts:
        if part.key in known or len(held) >= MAX_HELD:
            continue
        held.append(
            {"key": part.key, "subject": part.subject[:500], "text": part.text[:MAX_HELD_TEXT], "domain": sender_domain}
        )
    row.held = held
    row.held_at = row.held_at or datetime.now(UTC)
    session.flush()
    _notify_once(
        session,
        user.id,
        SENDER_KIND,
        f"Is {sender} yours?",
        "A booking email was forwarded from this address. Confirm it's yours to import it.",
    )
    return row


@dataclass
class ForwardOutcome:
    status: str  # imported... (first part's), held, rejected, blocked, gmail_confirmation, empty
    detail: str
    results: list[IngestResult] = field(default_factory=list)


# Gmail's wording has changed over the years: the code has been in the subject ("(#123456789) Gmail
# Forwarding Confirmation"), after "Confirmation code:" and after "code" on its own, so look in all three.
_GMAIL_CODE_SUBJECT = re.compile(r"#\s*(\d{6,})")
_GMAIL_CODE_BODY = re.compile(r"code\W{0,12}(\d{6,})", re.I)
_GMAIL_LINK = re.compile(r"https://mail(?:-settings)?\.google\.com/[^\s<>\"')]+", re.I)


def gmail_confirmation_details(subject: str, text: str) -> tuple[str | None, str | None]:
    """The confirmation code and link in Google's forwarding-confirmation email, whichever it holds."""
    found = _GMAIL_CODE_SUBJECT.search(subject or "") or _GMAIL_CODE_BODY.search(text)
    link = _GMAIL_LINK.search(text)
    return (found.group(1) if found else None, link.group(0) if link else None)


def _gmail_confirmation(session: Session, user: User, parsed: ParsedMail) -> ForwardOutcome:
    text = "\n".join(part.text for part in parsed.parts)
    code, link = gmail_confirmation_details(parsed.subject, text)
    if code:
        body = f"Your Gmail confirmation code is {code}. Type it into the box in Gmail's forwarding settings."
        if link:
            body += f" Or open this link instead: {link}"
    elif link:
        body = f"Open this link to finish turning on Gmail forwarding: {link}"
    else:
        body = "Gmail sent a forwarding confirmation. Check its forwarding settings to finish turning it on."
    session.add(Notification(user_id=user.id, kind=GMAIL_CONFIRM_KIND, title="Confirm Gmail forwarding", body=body))
    queue_push(session, user.id, "Confirm Gmail forwarding", body, GMAIL_CONFIRM_KIND)
    return ForwardOutcome("gmail_confirmation", "Gmail forwarding confirmation passed on.")


def receive(session: Session, user: User, parsed: ParsedMail) -> ForwardOutcome:
    sender = authenticated_sender(parsed)
    if sender is None:
        shown = parsed.from_address or "an unknown sender"
        _notify_once(
            session,
            user.id,
            REJECTED_KIND,
            "A forwarded email was refused",
            f"Mail from {shown} could not be verified as sent by that address, so nothing was imported.",
        )
        return ForwardOutcome("rejected", "The sender could not be verified.")

    if normalize_address(sender) == GMAIL_FORWARDING_SENDER:
        return _gmail_confirmation(session, user, parsed)
    if not parsed.parts:
        return ForwardOutcome("empty", "There was nothing to read in that email.")

    # When Gmail forwarded automatically, "From" is still the airline or hotel.
    sender_domain = _domain_of(parsed.from_address) if parsed.from_address != sender else None
    key = normalize_address(sender)
    if key in own_addresses(session, user):
        results = _import(session, user, [part.__dict__ for part in parsed.parts], sender_domain)
        return ForwardOutcome(results[0].status, results[0].detail, results)

    row = session.scalar(select(ForwardSender).where(ForwardSender.user_id == user.id, ForwardSender.email == key))
    if row is not None and row.status == "verified":
        results = _import(session, user, [part.__dict__ for part in parsed.parts], sender_domain)
        return ForwardOutcome(results[0].status, results[0].detail, results)
    if row is not None and row.status == "blocked":
        return ForwardOutcome("blocked", "Mail from this address is ignored.")
    _hold(session, user, key, parsed.parts, sender_domain)
    return ForwardOutcome("held", "Waiting for the account owner to confirm this sender.")


def confirm_sender(session: Session, user: User, row: ForwardSender) -> list[IngestResult]:
    held = list(row.held or [])
    row.status = "verified"
    row.verified_at = datetime.now(UTC)
    row.held, row.held_at = None, None
    results = []
    for item in held:
        results.extend(_import(session, user, [item], item.get("domain")))
    _read_prompt(session, user.id, row.email)
    return results


def reject_sender(session: Session, user: User, row: ForwardSender) -> None:
    row.status = "blocked"
    row.held, row.held_at = None, None
    _read_prompt(session, user.id, row.email)


def _read_prompt(session: Session, user_id: uuid.UUID, email: str) -> None:
    session.execute(
        update(Notification)
        .where(
            Notification.user_id == user_id,
            Notification.kind == SENDER_KIND,
            Notification.title == f"Is {email} yours?",
            Notification.read_at.is_(None),
        )
        .values(read_at=datetime.now(UTC))
    )


def purge_held(session: Session, now: datetime) -> int:
    """Held text is kept a week at most."""
    cutoff = now - timedelta(days=HOLD_DAYS)
    rows = session.scalars(
        select(ForwardSender).where(ForwardSender.held_at.is_not(None), ForwardSender.held_at < cutoff)
    ).all()
    for row in rows:
        row.held, row.held_at = None, None
    session.commit()
    return len(rows)
