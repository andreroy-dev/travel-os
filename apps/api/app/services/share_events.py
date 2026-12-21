"""Share card analytics (spec 16): a fixed list of events, each with its own allowed properties.

Values are names from short fixed lists, numbers or booleans only. Anything else (titles,
places, dates, image URLs, free text) is dropped before the line is written. Events are not
stored: each one becomes a single structured log line on the "travel_os" logger.
"""

import json
import logging
from collections.abc import Callable

log = logging.getLogger("travel_os")

OBJECTS = frozenset({"trip", "map", "new_country", "milestone", "wrapped"})
ENTRY_POINTS = frozenset({"trip_menu", "trip_ended", "memories", "profile", "profile_wrapped", "other"})
TEMPLATES = frozenset({
    "ledger", "routePoster", "stopline",
    "routeLine", "countryFill", "compassStamp",
    "unlock", "passportStamp", "tally",
    "medal", "ladder", "headline",
    "bigNumber", "spotlight", "chart",
})
FORMATS = frozenset({"9x16", "4x5", "1x1"})
BACKGROUNDS = frozenset({"photo", "teal", "night", "paper", "clear"})
STATS = frozenset({"days", "countries", "cities", "distance", "flights", "nights"})
PHOTO_SOURCES = frozenset({"trip", "library", "colour"})
ACTIONS = frozenset({"share", "sticker", "instagram", "save", "link", "save_all"})

MAX_BATCH = 20


def _enum(allowed: frozenset[str]) -> Callable[[object], object | None]:
    def check(value: object) -> object | None:
        return value if isinstance(value, str) and value in allowed else None

    return check


def _stat_list(value: object) -> object | None:
    if not isinstance(value, list):
        return None
    names = [v for v in value if isinstance(v, str) and v in STATS]
    return sorted(set(names))


_FORMAT_OR_BACKGROUND = _enum(FORMATS | BACKGROUNDS)

# Events the app may send. share_link_created / share_link_revoked and the web_* events are
# written by the server itself (share link routes and the public page), so the app can't send them.
CLIENT_EVENTS: dict[str, dict[str, Callable[[object], object | None]]] = {
    "share_screen_opened": {"object": _enum(OBJECTS), "entry_point": _enum(ENTRY_POINTS)},
    "share_template_changed": {"object": _enum(OBJECTS), "template": _enum(TEMPLATES)},
    "share_format_changed": {"value": _enum(FORMATS)},
    "share_background_changed": {"value": _enum(BACKGROUNDS)},
    "share_stats_changed": {"stats_on": _stat_list},
    "share_photo_changed": {"source": _enum(PHOTO_SOURCES)},
    "share_action": {
        "action": _enum(ACTIONS),
        "object": _enum(OBJECTS),
        "template": _enum(TEMPLATES),
        "format": _enum(FORMATS),
        "background": _enum(BACKGROUNDS),
    },
}
SERVER_EVENTS: dict[str, dict[str, Callable[[object], object | None]]] = {
    "share_link_created": {"object": _enum(OBJECTS)},
    "share_link_revoked": {"object": _enum(OBJECTS)},
    "web_card_viewed": {"object": _enum(OBJECTS)},
    "web_make_yours_clicked": {"object": _enum(OBJECTS)},
}


def clean(event: str, props: object, events: dict = CLIENT_EVENTS) -> dict | None:
    """The allowed properties of a known event, or None for an unknown event. Bad values are dropped."""
    rules = events.get(event)
    if rules is None:
        return None
    given = props if isinstance(props, dict) else {}
    out: dict = {}
    for name, check in rules.items():
        if name in given:
            value = check(given[name])
            if value is not None:
                out[name] = value
    return out


def write(event: str, props: dict, source: str) -> None:
    log.info("share_event %s", json.dumps({"event": event, "source": source, "props": props}, sort_keys=True))


def record_client(items: list[tuple[str, object]]) -> tuple[int, int]:
    """Log the app's events; returns (accepted, rejected). Unknown event names are rejected."""
    accepted = rejected = 0
    for event, props in items[:MAX_BATCH]:
        cleaned = clean(event, props)
        if cleaned is None:
            rejected += 1
            continue
        write(event, cleaned, "app")
        accepted += 1
    return accepted, rejected + max(0, len(items) - MAX_BATCH)


def record_server(event: str, obj: str) -> None:
    """Log an event the server sees itself (links and the public page). Never raises."""
    try:
        cleaned = clean(event, {"object": obj}, SERVER_EVENTS)
        if cleaned is not None:
            write(event, cleaned, "server")
    except Exception:  # noqa: BLE001 - analytics must never break a request
        pass
