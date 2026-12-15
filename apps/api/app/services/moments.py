"""Moments and the trip film storyboard, built from what members shared. No image analysis on the server.

A moment is a run of photos close together in time and place (a dinner, a sunrise hike). Moments
are matched to the itinerary so they read "Dinner at Bairro Alto" rather than "Tuesday evening".
The cover of a moment is the largest original, a cheap stand-in for quality until the phone ranks
shots. The film is a storyboard (ordered clips and lengths) that a renderer turns into a video.
"""

import math
from collections import Counter
from datetime import UTC, date, datetime, time, timedelta

from app.models.entities import ItineraryItem
from app.models.memories import MemoryPhoto

GAP = timedelta(hours=2)  # a longer pause starts a new moment
SPLIT_KM = 1.5  # moving this far between shots starts a new moment
BUSY = 12  # a moment with this many photos is flagged busy
LABEL_KINDS = {"restaurant", "activity", "destination", "stay", "accommodation"}


def _when(photo: MemoryPhoto) -> tuple[datetime | None, bool]:
    """The best time we have, and whether it is exact. A photo with only a date sits at midday."""
    if photo.captured_at is not None:
        at = photo.captured_at if photo.captured_at.tzinfo else photo.captured_at.replace(tzinfo=UTC)
        return at, True
    if photo.taken_on is not None:
        return datetime.combine(photo.taken_on, time(12, 0), tzinfo=UTC), False
    return None, False


def _km(a: MemoryPhoto, b: MemoryPhoto) -> float | None:
    if None in (a.latitude, a.longitude, b.latitude, b.longitude):
        return None
    p1, p2 = math.radians(a.latitude), math.radians(b.latitude)
    dp, dl = p2 - p1, math.radians(b.longitude - a.longitude)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def _item_label(items: list[ItineraryItem], day: date, at: datetime | None, exact: bool) -> str | None:
    best, best_gap = None, None
    for item in items:
        kind = getattr(item.kind, "value", item.kind)
        if kind not in LABEL_KINDS:
            continue
        start = item.starts_on or (item.starts_at.date() if item.starts_at else None)
        end = item.ends_on or start
        if start is None or not (start <= day <= end):
            continue
        gap = timedelta(0)
        if exact and at is not None and item.starts_at is not None:
            s = item.starts_at if item.starts_at.tzinfo else item.starts_at.replace(tzinfo=UTC)
            gap = abs(at - s)
            if gap > timedelta(hours=6):
                continue
        # A timed item close to the moment wins; a day-long stay or destination is the fallback.
        rank = gap if item.starts_at is not None else timedelta(days=1)
        if best_gap is None or rank < best_gap:
            best, best_gap = item, rank
    return best.title if best else None


def build_moments(photos: list[MemoryPhoto], names: dict, items: list[ItineraryItem], trip_start: date | None = None) -> list[dict]:
    dated = []
    for photo in photos:
        at, exact = _when(photo)
        if at is not None:
            dated.append((at, exact, photo))
    dated.sort(key=lambda t: (t[0], t[2].created_at or t[0]))
    groups: list[list[tuple]] = []
    for entry in dated:
        if groups:
            prev = groups[-1][-1]
            same_day = prev[0].date() == entry[0].date()
            close = entry[0] - prev[0] <= GAP if (entry[1] and prev[1]) else True
            km = _km(prev[2], entry[2])
            if same_day and close and (km is None or km <= SPLIT_KM):
                groups[-1].append(entry)
                continue
        groups.append([entry])
    out = []
    for n, group in enumerate(groups, 1):
        first_at, exact, _ = group[0]
        day = first_at.date()
        members = [g[2] for g in group]
        who = Counter(m.user_id for m in members)
        places = Counter(m.place_label for m in members if m.place_label)
        label = _item_label(items, day, first_at, exact) or (places.most_common(1)[0][0] if places else None)
        cover = max(members, key=lambda m: m.file_size or 0)
        out.append({
            "id": f"m{n}",
            "date": day.isoformat(),
            "day_number": (day - trip_start).days + 1 if trip_start else None,
            "starts_at": group[0][0].isoformat() if exact else None,
            "ends_at": group[-1][0].isoformat() if exact else None,
            "label": label or day.strftime("%A %-d %B"),
            "matched_itinerary": bool(_item_label(items, day, first_at, exact)),
            "count": len(members),
            "busy": len(members) >= BUSY,
            "cover_photo_id": str(cover.id),
            "photo_ids": [str(m.id) for m in members],
            "contributors": [{"user_id": str(uid), "name": names.get(uid), "count": c} for uid, c in who.most_common()],
        })
    return out


def build_film(moments: list[dict], title: str, full: bool, teaser_clips: int, person: str | None) -> dict:
    """Ordered clips for a trip film. A photo is held 2.5 s, a moment's cover 3.5 s."""
    clips: list[dict] = []
    if full:
        for m in moments:
            ids = m["photo_ids"]
            picks = [m["cover_photo_id"]] + [i for i in ids if i != m["cover_photo_id"]][: 2 if m["busy"] else 1]
            for k, pid in enumerate(picks):
                clips.append({"photo_id": pid, "moment_id": m["id"], "label": m["label"] if k == 0 else None,
                              "seconds": 3.5 if k == 0 else 2.5})
        clips = clips[:60]
    else:
        # The free teaser: one cover from moments spread across the trip.
        covers = moments
        if len(covers) > teaser_clips:
            step = len(covers) / teaser_clips
            covers = [covers[int(i * step)] for i in range(teaser_clips)]
        clips = [{"photo_id": m["cover_photo_id"], "moment_id": m["id"], "label": m["label"], "seconds": 2.5} for m in covers]
    return {
        "kind": "full" if full else "teaser",
        "title": title if not person else f"{title}: {person}'s trip",
        "watermark": not full,
        "clips": clips,
        "duration_seconds": round(sum(c["seconds"] for c in clips), 1),
        "moment_count": len(moments),
    }
