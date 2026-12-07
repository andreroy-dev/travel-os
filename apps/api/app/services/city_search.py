"""City suggestions for the stay form: names that start with what the traveller typed."""

import json
import unicodedata
from functools import lru_cache
from pathlib import Path

# Cities that have no airport of their own in the airport list but people stay in.
EXTRA_CITIES: dict[str, str] = {
    "Macau": "MO", "Kowloon": "HK", "Hoi An": "VN", "Hue": "VN", "Sapa": "VN", "Ninh Binh": "VN",
    "Ubud": "ID", "Kyoto": "JP", "Nara": "JP", "Hakone": "JP", "Kamakura": "JP", "Nikko": "JP",
    "Pattaya": "TH", "Ayutthaya": "TH", "Pai": "TH", "Agra": "IN", "Pushkar": "IN", "Rishikesh": "IN",
    "Munnar": "IN", "Alleppey": "IN", "Hampi": "IN", "Manali": "IN", "Darjeeling": "IN", "Ooty": "IN",
}


def _fold(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.replace("ß", "ss"))
    return "".join(ch for ch in text if not unicodedata.combining(ch)).lower().strip()


@lru_cache(maxsize=1)
def _index() -> list[tuple[str, str, str, int]]:
    """(folded name, name, country code, rank). Rank 0 is a city the app curates, 1 the rest."""
    from app.services.timezones import _airports

    seen: dict[str, tuple[str, str, str, int]] = {}
    path = Path(__file__).resolve().parent.parent / "data" / "cities.json"
    curated = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    for name, country in EXTRA_CITIES.items():
        seen[_fold(name)] = (_fold(name), name, country, 0)
    for airport in _airports().values():
        city = airport.get("city")
        if city:
            seen.setdefault(_fold(city), (_fold(city), city, airport.get("country") or "", 1))
    for name in curated:
        key = _fold(name)
        old = seen.get(key)
        seen[key] = (key, name, old[2] if old else "", 0)
    return sorted(seen.values(), key=lambda row: (row[3], row[0]))


def search(query: str, limit: int = 8) -> list[dict]:
    """Cities starting with `query` (two letters at least), curated ones first."""
    want = _fold(query)
    if len(want) < 2:
        return []
    starts = [row for row in _index() if row[0].startswith(want)]
    words = [row for row in _index() if not row[0].startswith(want) and f" {want}" in row[0]]
    return [{"name": row[1], "country": row[2]} for row in (starts + words)[:limit]]
