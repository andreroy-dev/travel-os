"""Which city a place name, address or hotel name is in. No AI, no network.

- `canonical` turns a local or old name into the one the app uses ("München" -> "Munich",
  "Bangalore" -> "Bengaluru"), so a booking in "Köln" and a planned "Cologne" are one city.
- `city_in_address` picks the town out of an address, skipping streets, postcodes, countries
  and states.
- `city_in_name` finds a city inside a property name ("MEININGER Hotel München Olympiapark"
  -> "Munich"), or the word after "Hotel"/"Hostel" when the town is not a known one.

Known cities are the app's city list (`app/data/cities.json`, copied from the mobile
`lib/places.ts`) plus every city in the bundled IATA airport list.
"""

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path


def _key(text: str | None) -> str:
    text = unicodedata.normalize("NFKD", (text or "").replace("ß", "ss"))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


# Local, old or alternative name -> the name the app shows.
_ALIASES = {
    "munchen": "Munich", "muenchen": "Munich", "koln": "Cologne", "koeln": "Cologne", "wien": "Vienna",
    "nurnberg": "Nuremberg", "nuernberg": "Nuremberg", "hannover": "Hanover", "frankfurt am main": "Frankfurt",
    "zurich": "Zurich", "geneve": "Geneva", "genf": "Geneva", "luzern": "Lucerne", "basel": "Basel",
    "roma": "Rome", "milano": "Milan", "firenze": "Florence", "venezia": "Venice", "napoli": "Naples",
    "torino": "Turin", "genova": "Genoa", "praha": "Prague", "lisboa": "Lisbon", "porto": "Porto",
    "sevilla": "Seville", "bruxelles": "Brussels", "brussel": "Brussels", "antwerpen": "Antwerp",
    "den haag": "The Hague", "s gravenhage": "The Hague", "kobenhavn": "Copenhagen", "warszawa": "Warsaw",
    "krakow": "Krakow", "athina": "Athens", "athens": "Athens", "bucuresti": "Bucharest", "beograd": "Belgrade",
    "moskva": "Moscow", "istanbul": "Istanbul", "bangalore": "Bengaluru", "bengaluru": "Bengaluru",
    "bombay": "Mumbai", "calcutta": "Kolkata", "madras": "Chennai", "gurgaon": "Gurugram",
    "trivandrum": "Thiruvananthapuram", "cochin": "Kochi", "pondicherry": "Puducherry", "mysore": "Mysuru",
    "new delhi": "Delhi", "panaji": "Goa", "panjim": "Goa", "madgaon": "Goa", "margao": "Goa",
    "saigon": "Ho Chi Minh City", "peking": "Beijing",
}

# Address parts that are a country or a region, never the town.
_REGIONS = {
    _key(x) for x in (
        "Deutschland Germany Österreich Austria Schweiz Suisse Svizzera Switzerland France España Spain Italia "
        "Italy Portugal Nederland Netherlands België Belgique Belgium India Polska Poland Česko Czechia Hellas "
        "Greece Danmark Denmark Sverige Sweden Norge Norway Suomi Finland Magyarország Hungary Hrvatska Croatia "
        "Ireland UK England Scotland Wales USA US Canada Australia Japan Thailand Vietnam Indonesia Malaysia "
        "Singapore UAE Turkey Türkiye Bayern Bavaria Tirol Tyrol Karnataka Maharashtra Kerala Rajasthan "
        "Gujarat Telangana Tamilnadu Uttarakhand Punjab Haryana Odisha Assam Bihar Sikkim Meghalaya"
    ).split()
} | {_key(x) for x in (
    "United Kingdom", "United States", "United States of America", "Czech Republic", "Tamil Nadu",
    "Andhra Pradesh", "Madhya Pradesh", "Uttar Pradesh", "Himachal Pradesh", "West Bengal",
    "Jammu and Kashmir", "United Arab Emirates", "New South Wales", "England UK",
)}

# Words in a property name that are not a town.
_GENERIC = {
    _key(x) for x in (
        "hotel hostel hostal inn motel resort suites suite apartments apartment aparthotel residence house "
        "guesthouse guest homestay villa lodge camp b&b bnb by the and at de la le du des am im an der die das "
        "city center centre central centrum zentrum downtown old town airport station hauptbahnhof bahnhof "
        "railway beach park plaza grand royal palace boutique premium express budget rooms room stay stays "
        "bed beds breakfast mixed dorm dormitory private"
    ).split()
}


@lru_cache(maxsize=1)
def _app_cities() -> frozenset[str]:
    path = Path(__file__).resolve().parent.parent / "data" / "cities.json"
    names = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    return frozenset(_key(c) for c in names) | frozenset(_ALIASES)


@lru_cache(maxsize=1)
def _known() -> dict[str, str]:
    names: dict[str, str] = {}
    try:
        from app.services.timezones import _airports

        for airport in _airports().values():
            city = airport.get("city")
            if city:
                names.setdefault(_key(city), city)
    except Exception:  # noqa: BLE001 - the airport list is a bonus, the app list is enough
        pass
    path = Path(__file__).resolve().parent.parent / "data" / "cities.json"
    if path.exists():
        for city in json.loads(path.read_text(encoding="utf-8")):
            names[_key(city)] = city
    from app.services.city_search import EXTRA_CITIES

    for city in EXTRA_CITIES:
        names.setdefault(_key(city), city)
    for alias, city in _ALIASES.items():
        names[alias] = city
    return names


def canonical(name: str | None) -> str:
    """The app's name for a city: aliases resolved, known cities spelled as the list spells them."""
    key = _key(name)
    if key in _ALIASES:
        return _ALIASES[key]
    return (name or "").strip()


def city_key(name: str | None) -> str:
    """Comparable form of a city name: "München", "munich" and "Munich" give the same key."""
    key = _key(name)
    return _key(_ALIASES[key]) if key in _ALIASES else key


def known_city(text: str | None) -> str | None:
    key = _key(text)
    if not key:
        return None
    found = _known().get(key)
    return canonical(found) if found else None


def city_in_address(label: str | None) -> str | None:
    """The town in an address: "Mauritiuswall 64-66, Köln, Deutschland, 50676" -> "Cologne"."""
    parts = [p.strip() for p in (label or "").split(",") if p.strip()]
    if not parts:
        return None
    cleaned: list[str] = []
    for part in parts:
        text = re.sub(r"^[\d\s/-]+|[\d\s/-]+$", "", part).strip()
        if not text or _key(text) in _REGIONS:
            continue
        cleaned.append(text)
    # A known city anywhere in the address, nearest the end first.
    for text in reversed(cleaned):
        found = known_city(text)
        if found:
            return found
    for text in reversed(cleaned):
        words = text.split()
        for size in (3, 2, 1):
            for i in range(len(words) - size, -1, -1):
                found = known_city(" ".join(words[i:i + size]))
                if found:
                    return found
    if len(parts) == 1:
        # One part with no known town is a name ("MeetMe23"), not an address.
        return None
    # Otherwise the last part that is not a street (no house number left in it).
    for part in reversed(parts):
        text = re.sub(r"^[\d\s/-]+|[\d\s/-]+$", "", part).strip()
        if text and _key(text) not in _REGIONS and not re.search(r"\d", text):
            return canonical(text)[:120]
    return None


def city_in_name(name: str | None) -> str | None:
    """A city inside a property name, or the word after "Hotel"/"Hostel" when it is not generic."""
    words = re.findall(r"[^\W\d_][\w'&.-]*", name or "")
    for size in (3, 2, 1):
        for i in range(len(words) - size + 1):
            chunk = words[i:i + size]
            if size == 1 and _key(chunk[0]) in _GENERIC:
                continue
            # Short words ("Goa") only when the app's own list has them; the airport list is full of them.
            if size == 1 and len(chunk[0]) < 4 and _key(chunk[0]) not in _app_cities():
                continue
            found = known_city(" ".join(chunk))
            if found:
                return found
    for i, word in enumerate(words[:-1]):
        if _key(word) in {"hotel", "hostel", "hostal", "hotels"}:
            nxt = words[i + 1]
            if _key(nxt) not in _GENERIC and len(nxt) >= 4 and nxt[0].isupper():
                return canonical(nxt)
    return None
