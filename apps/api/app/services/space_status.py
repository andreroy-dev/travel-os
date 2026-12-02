from datetime import date

from app.models.entities import TravelSpace, TravelSpaceStatus


def status_from_dates(start: date | None, end: date | None, today: date) -> TravelSpaceStatus:
    """Status a trip should have on its dates alone."""
    if start is None:
        return TravelSpaceStatus.planning
    if start > today:
        return TravelSpaceStatus.upcoming
    if end is not None and end < today:
        return TravelSpaceStatus.completed
    return TravelSpaceStatus.active


def roll_status(space: TravelSpace, today: date) -> bool:
    """Move an upcoming or active trip on as its dates pass. Returns True if it changed.

    Planning, paused, completed and archived trips are the traveller's choice and stay put.
    An active trip never goes back to upcoming, since someone may have started it early.
    """
    moving = (TravelSpaceStatus.upcoming, TravelSpaceStatus.active)
    if space.start_date is None or space.status not in moving:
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
