"""Deterministic readers for boarding-pass barcodes (IATA BCBP) and Apple Wallet .pkpass files.

No AI: both formats are structured. Each reader turns what it finds into a short labelled
text that the normal booking extractor already understands, so the result lands in the same
ingest, dedup and pending-review flow as email, forwarding and uploads.
"""

import io
import json
import re
import zipfile
from datetime import date, timedelta

MAX_PASS_BYTES = 2_000_000
_PNR = re.compile(r"^[A-Z0-9]{5,7}$")


def _julian_to_date(day_of_year: int, today: date) -> date | None:
    """BCBP stores only the day of the year: take the next such day on or after a few days ago."""
    for year in (today.year, today.year + 1):
        try:
            d = date(year, 1, 1) + timedelta(days=day_of_year - 1)
        except (ValueError, OverflowError):
            return None
        if d >= today - timedelta(days=7):
            return d
    return None


def parse_bcbp(raw: str, today: date | None = None) -> list[dict]:
    """Read the legs of an IATA BCBP string (format code M). Returns [] when it is not one."""
    today = today or date.today()
    text = raw.strip("\r\n ")
    if len(text) < 58 or text[0] != "M" or not text[1].isdigit():
        return []
    legs_count = int(text[1])
    if legs_count < 1:
        return []
    name = text[2:22].strip()
    legs, pos = [], 23
    for _ in range(legs_count):
        block = text[pos : pos + 37]
        if len(block) < 37:
            break
        pnr, origin, dest = block[0:7].strip(), block[7:10], block[10:13]
        carrier, number = block[13:16].strip(), block[16:21].strip().lstrip("0") or "0"
        julian = block[21:24]
        if not (_PNR.match(pnr) and origin.isalpha() and dest.isalpha() and julian.isdigit()):
            return []
        flight_date = _julian_to_date(int(julian), today)
        legs.append({
            "passenger": " ".join(reversed(name.split("/", 1))).title() if "/" in name else name.title(),
            "pnr": pnr, "origin": origin, "destination": dest, "carrier": carrier,
            "flight_number": f"{carrier}{number}", "date": flight_date.isoformat() if flight_date else None,
            "seat": block[25:29].strip().lstrip("0") or None,
        })
        optional = int(text[pos + 37 : pos + 39] or "0", 16) if re.fullmatch(r"[0-9A-Fa-f]{2}", text[pos + 37 : pos + 39]) else 0
        pos += 39 + optional
    return legs


CARRIERS = {
    "AC": "Air Canada", "BA": "British Airways", "LH": "Lufthansa", "AF": "Air France", "KL": "KLM",
    "UA": "United Airlines", "AA": "American Airlines", "DL": "Delta Air Lines", "EK": "Emirates",
    "QR": "Qatar Airways", "SQ": "Singapore Airlines", "TK": "Turkish Airlines", "AI": "Air India",
    "6E": "IndiGo", "IB": "Iberia", "LX": "Swiss", "OS": "Austrian", "FR": "Ryanair", "U2": "easyJet",
    "QF": "Qantas", "EY": "Etihad", "NH": "ANA", "JL": "Japan Airlines", "CX": "Cathay Pacific",
}


def bcbp_to_text(legs: list[dict]) -> str:
    leg = legs[0]
    lines = ["Boarding pass confirmation", f"Booking reference: {leg['pnr']}", f"Passenger: {leg['passenger']}",
             f"Flight {leg['flight_number']}", f"From: {leg['origin']} ({leg['origin']}) to {leg['destination']} ({leg['destination']})"]
    name = CARRIERS.get(leg["carrier"].upper())
    if name:
        lines.append(f"Airline: {name}")
        lines.append(f"Provider: {name}")
    if leg["date"]:
        lines.append(f"Departure: {leg['date']}")
    if leg["seat"]:
        lines.append(f"Seat: {leg['seat']}")
    return "\n".join(lines)


def read_pkpass(raw: bytes) -> dict | None:
    """The pass.json of a .pkpass (a zip). None if it is not a readable pass."""
    if len(raw) > MAX_PASS_BYTES:
        return None
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            info = z.getinfo("pass.json")
            if info.file_size > MAX_PASS_BYTES:
                return None
            data = json.loads(z.read(info))
    except (zipfile.BadZipFile, KeyError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def pkpass_to_text(data: dict, today: date | None = None) -> tuple[str, str]:
    """(subject, body) for the extractor. A boarding-pass barcode is read first, fields fill the rest."""
    for code in [*(data.get("barcodes") or []), *([data["barcode"]] if data.get("barcode") else [])]:
        legs = parse_bcbp(str((code or {}).get("message", "")), today)
        if legs:
            return "Boarding pass", bcbp_to_text(legs) + f"\nAirline: {data.get('organizationName', '')}".rstrip(": ")
    style = next((k for k in ("boardingPass", "eventTicket", "coupon", "storeCard", "generic") if k in data), None)
    fields = []
    for group in ("headerFields", "primaryFields", "secondaryFields", "auxiliaryFields", "backFields"):
        fields += [f for f in (data.get(style, {}).get(group) or []) if isinstance(f, dict)] if style else []
    lines = [f"{data.get('organizationName', 'Pass')} {data.get('description', '')}".strip(),
             f"Provider: {data.get('organizationName', '')}".rstrip(": ")]
    for f in fields[:30]:
        label, value = str(f.get("label") or f.get("key") or ""), str(f.get("value") or "")
        if label and value:
            lines.append(f"{label}: {value}"[:200])
    if data.get("relevantDate"):
        lines.append(f"Departure: {str(data['relevantDate'])[:10]}")
    kind = "Boarding pass" if style == "boardingPass" else "Event ticket" if style == "eventTicket" else "Pass"
    return f"{kind} confirmation", "\n".join(lines)
