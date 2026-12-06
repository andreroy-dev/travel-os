from datetime import date

from app.models.entities import TravelSpace, TravelSpaceStatus


def status_from_dates(start: date | None, end: date | None, today: date) -> TravelSpaceStatus:
    """Status a trip should have on its dates alone.

    A trip is Planning until its first day, Active from its first day to its last, then Completed.
    """
    if start is None or start > today:
        return TravelSpaceStatus.planning
    if end is not None and end < today:
        return TravelSpaceStatus.completed
    return TravelSpaceStatus.active


def roll_status(space: TravelSpace, today: date) -> bool:
    """Move a trip on as its dates pass. Returns True if it changed.

    Planning becomes Active on the trip's first day and Completed after its last. The old
    "upcoming" status is folded into Planning. Paused, completed and archived trips stay put,
    and an Active trip never goes back to Planning, since someone may have started it early.
    """
    moving = (TravelSpaceStatus.planning, TravelSpaceStatus.upcoming, TravelSpaceStatus.active)
    if space.status not in moving:
        return False
    new = status_from_dates(space.start_date, space.end_date, today)
    if space.status == TravelSpaceStatus.active and new != TravelSpaceStatus.completed:
        return False
    if new == space.status:
        return False
    space.status = new
    return True


def roll_statuses(spaces: list[TravelSpace], today: date) -> bool:
    changed = False
    for space in spaces:
        changed = roll_status(space, today) or changed
    return changed
