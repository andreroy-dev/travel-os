"""Public share links (share cards spec 11.6, 12, 13).

A person uploads the exact card image they exported; it is stored under a random key and shown at
{public_web_url}/c/{share_id} with a 1200x630 link preview made here from that image and the card's
title. The page text comes only from the allowlisted card data (app.services.share_cards) at the time
the link was made or refreshed: never coordinates, places finer than a city, emails or ids.
"""

import hashlib
import json
import re
import secrets
import string
import uuid
from datetime import UTC, datetime
from functools import lru_cache
from io import BytesIO
from pathlib import Path

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.permissions import Role, require_space
from app.core.config import get_settings
from app.core.errors import AppError
from app.models import TravelSpace, User
from app.models.share_links import ShareLink
from app.services import document_files, share_cards

OBJECTS = ("trip", "map", "new_country", "milestone", "wrapped")
BACKGROUNDS = ("photo", "teal", "night", "paper", "clear")
MAX_IMAGE_BYTES = 4 * 1024 * 1024
MAX_PIXELS = 40_000_000
SHARE_ID_LENGTH = 10
ALPHABET = string.ascii_letters + string.digits  # base62: 10 characters carry about 59.5 bits
SHARE_ID_RE = re.compile(rf"^[A-Za-z0-9]{{{SHARE_ID_LENGTH}}}$")
_TOKEN = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
NO_NAME = "A Vyago traveller"
MONTHS = share_cards.MONTHS
NOUNS = {"trip": "trip", "map": "trip map", "new_country": "new country", "milestone": "badge", "wrapped": "Travel Wrapped"}
ALT_LABELS = {"trip": "Trip card", "map": "Map card", "new_country": "New country card", "milestone": "Badge card",
              "wrapped": "Travel Wrapped card"}
BADGE_UNITS = {"countries": "countries", "daysAbroad": "days abroad", "continents": "continents"}
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png"}


def new_share_id() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(SHARE_ID_LENGTH))


# ---------- request checks ----------

def parse_meta(raw: str) -> dict:
    """The `meta` form field: {object, refId, template, format, background, toggles}."""
    if len(raw) > 4000:
        raise AppError(422, "The card settings are too long.")
    try:
        meta = json.loads(raw)
    except ValueError as exc:
        raise AppError(422, "The card settings must be JSON.") from exc
    if not isinstance(meta, dict):
        raise AppError(422, "The card settings must be a JSON object.")
    obj = meta.get("object")
    if obj not in OBJECTS:
        raise AppError(422, f"object must be one of: {', '.join(OBJECTS)}.")
    ref = str(meta.get("refId") or "").strip()
    if not ref or len(ref) > 64:
        raise AppError(422, "refId is required.")
    for field in ("template", "format"):
        if not isinstance(meta.get(field), str) or not _TOKEN.match(meta[field]):
            raise AppError(422, f"{field} must be a short name.")
    if meta.get("background") not in BACKGROUNDS:
        raise AppError(422, f"background must be one of: {', '.join(BACKGROUNDS)}.")
    toggles = meta.get("toggles")
    if toggles is not None and not isinstance(toggles, (dict, list)):
        raise AppError(422, "toggles must be an object or a list.")
    return {"object": obj, "refId": ref, "template": meta["template"], "format": meta["format"],
            "background": meta["background"], "toggles": toggles if toggles is not None else {}}


def config_hash(meta: dict) -> str:
    canonical = json.dumps(
        [meta["object"], meta["refId"], meta["template"], meta["format"], meta["background"], meta["toggles"]],
        sort_keys=True, separators=(",", ":"), ensure_ascii=True,
    )
    return hashlib.sha256(canonical.encode()).hexdigest()


def sniff_image(raw: bytes) -> str:
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    raise AppError(415, "Upload the card as a JPEG or PNG image.", "unsupported_image")


def check_image(raw: bytes) -> str:
    if not raw:
        raise AppError(422, "The card image is empty.")
    if len(raw) > MAX_IMAGE_BYTES:
        raise AppError(413, "Card images can be up to 4 MB.", "image_too_large")
    kind = sniff_image(raw)
    from PIL import Image

    try:
        with Image.open(BytesIO(raw)) as img:
            if img.width * img.height > MAX_PIXELS:
                raise AppError(422, "The card image is too large.")
            img.verify()
        # verify() only reads the headers of a JPEG: decode it too, so a cut-off upload is refused.
        with Image.open(BytesIO(raw)) as img:
            img.load()
    except AppError:
        raise
    except Exception as exc:
        raise AppError(422, "The card image could not be read.") from exc
    return kind


# ---------- card text (from the allowlisted card data only) ----------

def _plural(n: int, one: str, many: str) -> str:
    return f"{n:,} {one if n == 1 else many}"


def _month(iso: str | None) -> str:
    if not iso:
        return ""
    year, month = int(iso[:4]), int(iso[5:7])
    return f"{MONTHS[month - 1]} {year}"


def _shown(toggles, key: str) -> bool:
    """Whether the card shows a stat. A dict hides a key only when it is false; a list names what is on."""
    if isinstance(toggles, list):
        return key in toggles
    return (toggles or {}).get(key, True) is not False


def card_text(session: Session, user: User, meta: dict) -> dict:
    """Check the person may share this object and return the link's text: title, summary, draft, space id."""
    obj, ref = meta["object"], meta["refId"]
    if obj in ("trip", "map"):
        try:
            space_id = uuid.UUID(ref)
        except ValueError as exc:
            raise AppError(404, "Not found.") from exc
        space = require_space(session, space_id, user.id, Role.viewer)
        card = share_cards.trip_card(session, space)
        toggles = meta.get("toggles")
        parts = []
        if card["days"] and _shown(toggles, "days"):
            parts.append(_plural(card["days"], "day", "days"))
        if card["countries"] and _shown(toggles, "countries"):
            parts.append(_plural(card["countries"], "country", "countries"))
        if card["cities"] and _shown(toggles, "cities"):
            parts.append(_plural(card["cities"], "city", "cities"))
        if card["distanceKm"] and _shown(toggles, "distance"):
            parts.append(f"{card['distanceKm']:,} km")
        month = _month(card["startDate"]) if _shown(toggles, "dates") else ""
        return {
            "space_id": space.id, "title": card["title"] or "A trip", "is_draft": card["status"] == "draft",
            "summary": " · ".join([*parts, *([month] if month else [])]), "og_stats": parts[:2],
        }
    if obj == "new_country":
        code = ref.upper()
        card = share_cards.new_country_card(session, user.id, code) if len(code) == 2 and code.isalpha() else None
        if card is None:
            raise AppError(404, "Not found.")
        return {"space_id": None, "title": f"{card['countryName']} · country #{card['ordinal']}", "is_draft": False,
                "summary": f"{card['month']} {card['year']}", "og_stats": []}
    if obj == "milestone":
        card = share_cards.milestone_card(session, user.id, ref)
        if card is None:
            raise AppError(404, "Not found.")
        return {"space_id": None, "title": f"{card['value']:,} {BADGE_UNITS[card['kind']]} · {card['tier'].title()}",
                "is_draft": False, "summary": card["earnedMonth"], "og_stats": []}
    # wrapped
    card = share_cards.wrapped_card(session, user.id, int(ref)) if ref.isascii() and ref.isdigit() and len(ref) == 4 else None
    if card is None:
        raise AppError(404, "Not found.")
    parts = [_plural(card["countries"], "country", "countries"), _plural(card["cities"], "city", "cities"),
             f"{_plural(card['daysAway'], 'day', 'days')} away"]
    return {"space_id": None, "title": f"{card['year']} Wrapped", "is_draft": False,
            "summary": " · ".join(parts), "og_stats": parts[:2]}


def first_name(user: User | None) -> str:
    """First word of the display name. Never an email or the email's local part; else 'A Vyago traveller'."""
    name = (user.display_name if user else "") or ""
    name = name.strip()
    if not name or "@" in name:
        return NO_NAME
    for email in (user.email, user.contact_email):
        if email and name.lower() == email.split("@")[0].lower():
            return NO_NAME
    return name.split()[0][:40]


def heading(link: ShareLink, name: str) -> str:
    """'Maya's trip', 'Maya's 2026 Wrapped', ..."""
    noun = link.title if link.object == "wrapped" else NOUNS[link.object]
    return f"{name}'s {noun}"


def alt_text(link: ShareLink) -> str:
    details = ", ".join(p for p in [link.title, *link.summary.split(" · ")] if p)
    return f"{ALT_LABELS[link.object]}: {details}."


def og_title(link: ShareLink, name: str) -> str:
    """'Lisbon to Tokyo · 14 days, 3 countries', 'Japan · country #25', 'Maya's 2026 Wrapped'."""
    if link.object == "wrapped":
        return heading(link, name)
    if link.object in ("trip", "map"):
        stats = [p for p in link.summary.split(" · ") if p and not p[-1].isdigit()][:2]
        if stats:
            return f"{link.title} · {', '.join(stats)}"
    return link.title


def og_description(link: ShareLink, name: str) -> str:
    noun = "their Travel Wrapped" if link.object == "wrapped" else f"a {NOUNS[link.object]}"
    text = f"{name} shared {noun} on Vyago."
    return f"{text} {link.summary}." if link.summary else text


# ---------- URLs ----------

def _web() -> str:
    return get_settings().public_web_url.rstrip("/")


def version(link: ShareLink) -> str:
    """Changes whenever the image is replaced, so cached copies are never stale."""
    return hashlib.sha256(link.image_key.encode()).hexdigest()[:12]


def page_url(share_id: str) -> str:
    return f"{_web()}/c/{share_id}"


def image_url(link: ShareLink) -> str:
    return f"{_web()}/c/{link.share_id}/image?v={version(link)}"


def og_url(link: ShareLink) -> str:
    return f"{_web()}/c/{link.share_id}/og.png?v={version(link)}"


def make_yours_url() -> str:
    return get_settings().share_make_yours_url or f"{_web()}/#beta"


# ---------- storage ----------

def _store(key: str, raw: bytes, content_type: str) -> None:
    if document_files._remote():
        document_files._put(key, raw, content_type)
    else:
        path = document_files._root() / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)


def read_file(key: str) -> bytes:
    return document_files._read_raw(key)


def delete_files(keys: list[str | None]) -> None:
    for key in keys:
        if key:
            document_files.delete(key)


def _keys(link: ShareLink) -> list[str | None]:
    return [link.image_key, link.og_key]


# ---------- link preview image (spec 12.2) ----------

NIGHT = (14, 59, 53)
WHITE = (255, 255, 255)
MINT = (169, 211, 199)
LABEL = (213, 227, 222)
SAFFRON = (242, 176, 78)
_FONTS = Path(__file__).resolve().parent.parent / "data" / "fonts"  # Archivo and Inter, SIL Open Font License


@lru_cache(maxsize=16)
def _font(name: str, size: int):
    from PIL import ImageFont

    try:
        return ImageFont.truetype(str(_FONTS / name), size)
    except OSError:
        return ImageFont.load_default(size)


def _wrap(draw, text: str, font, width: int, max_lines: int) -> list[str]:
    words, lines, line = text.split(), [], ""
    for word in words:
        trial = f"{line} {word}".strip()
        if draw.textlength(trial, font=font) <= width:
            line = trial
            continue
        if line:
            lines.append(line)
        line = word
        while draw.textlength(line, font=font) > width and len(line) > 1:
            line = line[:-1]
    if line:
        lines.append(line)
    if len(lines) > max_lines:
        last = lines[max_lines - 1]
        while last and draw.textlength(last + "…", font=font) > width:
            last = last[:-1].rstrip()
        lines = [*lines[: max_lines - 1], last + "…"]
    return lines


def og_image(card_raw: bytes, kicker: str, title: str, summary: str) -> bytes:
    """1200x630 PNG: the card on the left of a night-teal panel, its title and 'Made with Vyago' on the right."""
    from PIL import Image, ImageDraw, ImageOps

    W, H, PAD = 1200, 630, 56
    canvas = Image.new("RGB", (W, H), NIGHT)
    with Image.open(BytesIO(card_raw)) as src:
        card = ImageOps.contain(src.convert("RGBA"), (540, H - 2 * 48), Image.LANCZOS)
    mask = Image.new("L", card.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, card.width - 1, card.height - 1), radius=18, fill=255)
    if card.mode == "RGBA":
        mask = Image.composite(card.getchannel("A"), Image.new("L", card.size, 0), mask)
    canvas.paste(card, ((600 - card.width) // 2, (H - card.height) // 2), mask)

    draw = ImageDraw.Draw(canvas)
    x, width = 600 + 24, W - 600 - 24 - PAD
    kicker_font = _font("Inter-SemiBold.ttf", 24)
    title_font = _font("ArchivoSemiCondensed-ExtraBold.ttf", 64)
    body_font = _font("Inter-Medium.ttf", 28)
    y = 120
    for line in _wrap(draw, kicker.upper(), kicker_font, width, 1):
        draw.text((x, y), line, font=kicker_font, fill=MINT)
        y += 44
    y += 8
    for line in _wrap(draw, title, title_font, width, 3):
        draw.text((x, y), line, font=title_font, fill=WHITE)
        y += 70
    y += 18
    for line in _wrap(draw, summary, body_font, width, 3):
        draw.text((x, y), line, font=body_font, fill=LABEL)
        y += 40
    foot_font = _font("Inter-SemiBold.ttf", 26)
    fy = H - PAD - 30
    draw.ellipse((x, fy + 8, x + 16, fy + 24), fill=SAFFRON)
    draw.text((x + 28, fy), "Made with Vyago", font=foot_font, fill=WHITE)
    out = BytesIO()
    canvas.save(out, "PNG", optimize=True)
    return out.getvalue()


# ---------- create, refresh, revoke ----------

def _now() -> datetime:
    return datetime.now(UTC)


def create_or_refresh(session: Session, user: User, meta: dict, raw: bytes) -> tuple[ShareLink, bool]:
    """One link per card design: the same (person, design) gets its image replaced instead of a new link."""
    kind = check_image(raw)
    text = card_text(session, user, meta)
    digest = config_hash(meta)
    link = session.scalar(
        select(ShareLink).where(
            ShareLink.user_id == user.id, ShareLink.config_hash == digest, ShareLink.revoked_at.is_(None)
        )
    )
    reused = link is not None
    old_keys = _keys(link) if link else []
    folder = f"share-links/{secrets.token_hex(16)}"
    image_key, og_key = f"{folder}/card.{EXTENSIONS[kind]}", f"{folder}/og.png"
    if link is None:
        share_id = new_share_id()
        while session.scalar(select(ShareLink.id).where(ShareLink.share_id == share_id)) is not None:
            share_id = new_share_id()
        link = ShareLink(
            share_id=share_id, user_id=user.id, object=meta["object"], ref_id=meta["refId"],
            template=meta["template"], format=meta["format"], background=meta["background"], config_hash=digest,
        )
        session.add(link)
    link.space_id = text["space_id"]
    link.title = text["title"][:160]
    link.summary = text["summary"][:240]
    link.is_draft = text["is_draft"]
    link.image_key, link.image_type, link.og_key = image_key, kind, og_key
    link.updated_at = _now()
    name = first_name(user)
    kicker = heading(link, name) if name != NO_NAME else f"Shared {NOUNS[link.object]}"
    og_summary = " · ".join(text["og_stats"]) or link.summary
    preview = og_image(raw, kicker, link.title, og_summary)
    _store(image_key, raw, kind)
    _store(og_key, preview, "image/png")
    try:
        session.commit()
    except Exception:
        session.rollback()
        delete_files([image_key, og_key])
        raise
    delete_files(old_keys)
    session.refresh(link)
    return link, reused


def active_links(session: Session, user_id: uuid.UUID) -> list[ShareLink]:
    return list(session.scalars(
        select(ShareLink)
        .where(ShareLink.user_id == user_id, ShareLink.revoked_at.is_(None))
        .order_by(ShareLink.created_at.desc())
    ).all())


def revoke(session: Session, link: ShareLink) -> list[str | None]:
    """Mark the link revoked (the page answers 410) and return the stored keys to delete after commit."""
    keys = _keys(link)
    link.revoked_at = _now()
    link.og_key = None
    return keys


def revoke_for_space(session: Session, space_id: uuid.UUID) -> list[str | None]:
    """Revoke every link made from one trip (whoever made it). Delete the returned keys after commit."""
    keys: list[str | None] = []
    for link in session.scalars(
        select(ShareLink).where(ShareLink.space_id == space_id, ShareLink.revoked_at.is_(None))
    ).all():
        keys.extend(revoke(session, link))
    return keys


def revoke_for_member(session: Session, space_id: uuid.UUID, user_id: uuid.UUID) -> list[str | None]:
    """Revoke the links one person made from a trip they are no longer on. Delete the returned keys after commit."""
    keys: list[str | None] = []
    for link in session.scalars(
        select(ShareLink).where(ShareLink.space_id == space_id, ShareLink.user_id == user_id, ShareLink.revoked_at.is_(None))
    ).all():
        keys.extend(revoke(session, link))
    return keys


def keys_for_account(session: Session, user_id: uuid.UUID) -> list[str | None]:
    """Stored images of the person's links and of links to trips they own (both go with the account)."""
    owned = select(TravelSpace.id).where(TravelSpace.user_id == user_id)
    rows = session.execute(
        select(ShareLink.image_key, ShareLink.og_key).where(
            or_(ShareLink.user_id == user_id, ShareLink.space_id.in_(owned))
        )
    ).all()
    return [key for row in rows for key in row if key]


# ---------- shapes ----------

def _iso(when: datetime | None) -> str | None:
    if when is None:
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    return when.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def owner_item(link: ShareLink) -> dict:
    return {
        "shareId": link.share_id,
        "url": page_url(link.share_id),
        "object": link.object,
        "title": link.title,
        "createdAt": _iso(link.created_at),
        "updatedAt": _iso(link.updated_at),
        "thumbnailUrl": image_url(link),
        # Same image on this API, for apps that talk to the API host directly.
        "thumbnailPath": f"/api/v1/public/share-links/{link.share_id}/image?v={version(link)}",
    }


def public_item(link: ShareLink, owner: User | None) -> dict:
    """What anyone with the link may see. Allowlist: nothing else is ever added here."""
    name = first_name(owner)
    return {
        "shareId": link.share_id,
        "firstName": name,
        "object": link.object,
        "heading": heading(link, name),
        "title": link.title,
        "summary": link.summary,
        "altText": alt_text(link),
        "draft": link.is_draft,
        "imageUrl": image_url(link),
        "ogImageUrl": og_url(link),
        "url": page_url(link.share_id),
        "createdAt": _iso(link.created_at),
    }


def find(session: Session, share_id: str) -> ShareLink | None:
    if not SHARE_ID_RE.match(share_id or ""):
        return None
    return session.scalar(select(ShareLink).where(ShareLink.share_id == share_id))
