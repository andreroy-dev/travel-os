from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import CurrentUser, DbSession, Today
from app.api.ownership import owned
from app.api.permissions import Role, member_space_ids
from app.core.errors import AppError
from app.models.entities import (
    TripInvite,
    TripMember,
    Booking,
    Destination,
    DestinationKind,
    Journey,
    Location,
    PromptDismissal,
    SavedPlace,
    Slot,
    SlotKind,
    SlotStatus,
    Stay,
    TravelSpace,
    TravelSpaceStatus,
    TripCity,
)
from app.models.wallet import TravelDocument
from app.schemas import (
    CoordinatesIn,
    DestinationIn,
    DestinationOut,
    JourneyIn,
    JourneyOut,
    MergeIn,
    PromptDismissIn,
    SavedPlaceIn,
    SavedPlaceOut,
    SavedPlaceStatusIn,
    StayCoverageOut,
    StayIn,
    StayOut,
    TravelSpaceIn,
    TravelSpaceOut,
    TravelSpacePatch,
    TripCityIn,
    TripCityOut,
    TripCityPatch,
    TripCityPlanIn,
    TripConflictIn,
    TripDaysOut,
    TripPhaseOut,
)
from app.services import date_reset, plans, share_links
from app.services.catalog import find_or_create_destination
from app.services.countries import currency_for, is_schengen
from app.services.dashboard_situation import booked_costs, build_situation
from app.services.itinerary_sync import sync_journey_itinerary, sync_stay_itinerary
from app.services.provider_links import DISCLOSURE, stay_search_links
from app.services.space_merge import merge_spaces
from app.services.space_status import roll_status, roll_statuses, status_from_dates
from app.services.stay_coverage import compute_coverage
from app.services.trip_cities import (
    NoConflict,
    day_plan,
    find_conflicts,
    follow_booking,
    night_cities,
    norm,
    replace_plan,
    sync_trip_cities,
)
from app.services.trip_phase import trip_phases
from app.services.validation import ensure_date_order

router = APIRouter()


def _party_sizes(session: DbSession, space_ids: list[UUID]) -> dict[UUID, int]:
    """People going on each trip: everyone with a member row (the owner included) plus personal invite links
    not yet used, so a trip with the owner and three invited friends is four travellers."""
    if not space_ids:
        return {}
    now = datetime.now(UTC)
    members = dict(
        session.execute(
            select(TripMember.travel_space_id, func.count())
            .where(TripMember.travel_space_id.in_(space_ids))
            .group_by(TripMember.travel_space_id)
        ).all()
    )
    pending = dict(
        session.execute(
            select(TripInvite.travel_space_id, func.count())
            .where(
                TripInvite.travel_space_id.in_(space_ids),
                TripInvite.single_use.is_(True),
                TripInvite.used_at.is_(None),
                TripInvite.revoked_at.is_(None),
                TripInvite.expires_at > now,
            )
            .group_by(TripInvite.travel_space_id)
        ).all()
    )
    return {sid: max(1, members.get(sid, 0) + pending.get(sid, 0)) for sid in space_ids}


def _with_cities(session: DbSession, space_ids: list[UUID]) -> set[UUID]:
    """Trips with at least one city on their route."""
    if not space_ids:
        return set()
    return set(
        session.scalars(select(TripCity.travel_space_id).where(TripCity.travel_space_id.in_(space_ids)).distinct())
    )


def _one_space_out(session: DbSession, space: TravelSpace) -> TravelSpaceOut:
    return _space_out(
        space,
        _party_sizes(session, [space.id])[space.id],
        trip_phases(session, [space])[space.id],
        space.id in _with_cities(session, [space.id]),
    )


def _space_out(
    space: TravelSpace, travellers: int = 1, phase: TripPhaseOut | None = None, has_cities: bool = False
) -> TravelSpaceOut:
    return TravelSpaceOut(
        has_cities=has_cities,
        travellers=travellers,
        trip_phase=phase,
        id=space.id,
        title=space.title,
        kind=space.kind,
        status=space.status,
        start_date=space.start_date,
        end_date=space.end_date,
        destination_name=space.destination.name if space.destination is not None else None,
        country_code=space.destination.country_code if space.destination is not None else None,
        summary=space.summary,
        approx_month=space.approx_month,
        is_group=bool(space.is_group),
        start_mode=space.start_mode,
        currency=space.currency,
        date_mode="fixed" if space.start_date else "flexible" if space.approx_month else "open_ended",
    )


def _require_space(session: DbSession, user_id: UUID, space_id: UUID | None) -> None:
    if space_id is None:
        return
    owned(session, TravelSpace, space_id, user_id)


@router.get("/travel-spaces", response_model=list[TravelSpaceOut])
def list_spaces(
    user: CurrentUser,
    session: DbSession,
    today: Today,
    archived: bool = False,
) -> list[TravelSpaceOut]:
    """Active list by default; `archived=true` lists only archived spaces."""
    status_filter = (
        TravelSpace.status == TravelSpaceStatus.archived
        if archived
        else TravelSpace.status != TravelSpaceStatus.archived
    )
    spaces = session.scalars(
        select(TravelSpace)
        .where(TravelSpace.id.in_(member_space_ids(session, user.id)), status_filter)
        .options(selectinload(TravelSpace.destination))
        .order_by(TravelSpace.start_date, TravelSpace.created_at)
    ).all()
    if not archived and roll_statuses(list(spaces), today):
        session.commit()
    sizes = _party_sizes(session, [space.id for space in spaces])
    phases = trip_phases(session, spaces)
    routed = _with_cities(session, [space.id for space in spaces])
    return [
        _space_out(space, sizes.get(space.id, 1), phases.get(space.id), space.id in routed) for space in spaces
    ]


@router.get("/travel-spaces/preview")
def preview_space(
    user: CurrentUser,
    today: Today,
    start_date: date | None = None,
    end_date: date | None = None,
    country_code: str | None = None,
) -> dict:
    """What a new trip would start as, for the new-trip wizard: status from its dates, length,
    whether Schengen rules apply and the local currency to suggest."""
    ensure_date_order(start_date, end_date)
    status = status_from_dates(start_date, end_date, today)
    nights = (end_date - start_date).days if start_date and end_date else None
    return {
        "status": status.value,
        "nights": nights,
        "days": nights + 1 if nights is not None else None,
        "schengen": is_schengen(country_code),
        "currency": currency_for(country_code),
    }


@router.post("/travel-spaces", response_model=TravelSpaceOut, status_code=201)
def create_space(
    payload: TravelSpaceIn, user: CurrentUser, session: DbSession, today: Today
) -> TravelSpaceOut:
    plans.check_can_create_space(session, user)
    ensure_date_order(payload.start_date, payload.end_date)
    status = payload.status
    if status == TravelSpaceStatus.planning and payload.start_date is not None:
        status = status_from_dates(payload.start_date, payload.end_date, today)
    currency = (payload.currency or currency_for(payload.country_code) or "").upper() or None
    destination = find_or_create_destination(session, payload.destination_name, payload.country_code)
    space = TravelSpace(
        user_id=user.id,
        title=payload.title.strip(),
        kind=payload.kind,
        status=status,
        start_date=payload.start_date,
        end_date=payload.end_date,
        destination_id=destination.id if destination else None,
        summary=payload.summary,
        approx_month=payload.approx_month if payload.start_date is None else None,
        is_group=payload.is_group,
        start_mode=payload.start_mode,
        currency=currency,
    )
    session.add(space)
    session.flush()
    session.add(TripMember(travel_space_id=space.id, user_id=user.id, role=Role.owner))
    seen: set[str] = set()
    for index, city in enumerate(payload.cities):
        if norm(city.name) in seen:
            continue
        seen.add(norm(city.name))
        session.add(_manual_city(space, city, index))
    session.commit()
    session.refresh(space)
    return _one_space_out(session, space)


def _manual_city(space: TravelSpace, city: TripCityIn, position: int) -> TripCity:
    ensure_date_order(city.arrive_on, city.leave_on)
    return TripCity(
        travel_space_id=space.id,
        name=city.name.strip(),
        country_code=city.country_code.upper() if city.country_code else None,
        nights=city.nights,
        arrive_on=city.arrive_on,
        leave_on=city.leave_on,
        position=position,
        source="manual",
    )


@router.get("/travel-spaces/{space_id}/cities", response_model=list[TripCityOut])
def list_cities(space_id: UUID, user: CurrentUser, session: DbSession) -> list[TripCityOut]:
    """The trip's cities: from its bookings, plus the ones the traveller plans to stay in."""
    space = owned(session, TravelSpace, space_id, user.id)
    cities = sync_trip_cities(session, space)
    session.commit()
    return [TripCityOut.model_validate(c) for c in cities]


def _plan_snapshot(session, space: TravelSpace) -> tuple[set, dict]:
    """What the current city plan disagrees with: booked-stay clashes, and decisions set in another city."""
    cities = sync_trip_cities(session, space)
    span = (space.start_date, space.end_date) if space.start_date and space.end_date else None
    clashes = {(c["start"], c["booked_city"], c["planned_city"]) for c in find_conflicts(*span, cities)} if span else set()
    nights = night_cities(session, space)
    off: dict = {}
    for slot in session.scalars(select(Slot).where(Slot.travel_space_id == space.id)):
        if slot.kind == SlotKind.transport or not slot.city or not slot.day or slot.status == SlotStatus.declined:
            continue
        where = nights.get(slot.day) or nights.get(slot.day - timedelta(days=1))
        if where and norm(where) != norm(slot.city):
            off[slot.id] = slot
    return clashes, off


def _guard_plan_change(session, space: TravelSpace, before: tuple[set, dict], force: bool) -> None:
    """Refuse a city change that breaks a confirmed booking; ask first when it only moves open decisions."""
    clashes, off = _plan_snapshot(session, space)
    if clashes - before[0]:
        raise AppError(
            409,
            "A confirmed booking is in the days you are changing. Delete that booking first, then change the cities.",
            code="booking_conflict",
        )
    new = [s for sid, s in off.items() if sid not in before[1]]
    booked = [s.title for s in new if s.status == SlotStatus.booked]
    if booked:
        raise AppError(
            409,
            f"{', '.join(booked)} is already booked in a different city. Delete that booking first, then change the cities.",
            code="booking_conflict",
        )
    if new and not force:
        names = ", ".join(s.title for s in new)
        raise AppError(
            409,
            f"These decisions are set in a different city on the new days: {names}. Do you want to change the dates anyway?",
            code="needs_confirmation",
        )


@router.put("/travel-spaces/{space_id}/cities", response_model=list[TripCityOut])
def replace_cities(
    space_id: UUID, payload: TripCityPlanIn, user: CurrentUser, session: DbSession, force: bool = False
) -> list[TripCityOut]:
    """Save the traveller's whole city plan (name, country, nights, in order). Booked cities stay.

    A change that breaks a confirmed booking is refused (409, code booking_conflict). One that only
    disagrees with open or confirmed-but-unbooked decisions needs `force=true` (409, needs_confirmation).
    """
    space = owned(session, TravelSpace, space_id, user.id)
    for city in payload.cities:
        ensure_date_order(city.arrive_on, city.leave_on)
    before = _plan_snapshot(session, space)
    cities = replace_plan(session, space, [c.model_dump() for c in payload.cities])
    _guard_plan_change(session, space, before, force)
    session.commit()
    return [TripCityOut.model_validate(c) for c in cities]


@router.get("/travel-spaces/{space_id}/days", response_model=TripDaysOut)
def trip_days(space_id: UUID, user: CurrentUser, session: DbSession) -> TripDaysOut:
    """Which city the traveller is in on each day of the trip, and where they go next."""
    space = owned(session, TravelSpace, space_id, user.id)
    plan = _without_dismissed(session, user.id, space.id, day_plan(session, space))
    session.commit()
    return TripDaysOut.model_validate(plan)


def _without_dismissed(session, user_id: UUID, space_id: UUID, plan: dict) -> dict:
    """Drop the people gaps this user said were not needed."""
    hidden = set(session.scalars(
        select(PromptDismissal.prompt_key).where(
            PromptDismissal.user_id == user_id,
            PromptDismissal.travel_space_id == space_id,
            PromptDismissal.kind == "people",
        )
    ))
    plan["people_gaps"] = [gap for gap in plan.get("people_gaps", []) if gap["key"] not in hidden]
    return _for_viewer(session, user_id, space_id, plan)


def _for_viewer(session, user_id: UUID, space_id: UUID, plan: dict) -> dict:
    """Mark each gap as the viewer's own, and each day as inside or outside their travel window."""
    row = session.execute(
        select(TripMember.arrives_on, TripMember.leaves_on).where(
            TripMember.travel_space_id == space_id, TripMember.user_id == user_id
        )
    ).first()
    arrives, leaves = (row[0], row[1]) if row else (None, None)
    plan["my_window"] = {"arrives_on": arrives, "leaves_on": leaves} if (arrives or leaves) else None
    for gap in plan.get("people_gaps", []):
        gap["you_missing"] = any(str(p["user_id"]) == str(user_id) for p in gap["missing"])
        gap["you_covered"] = any(str(p["user_id"]) == str(user_id) for p in gap.get("covered", []))
    for day in plan.get("days", []):
        d = day["date"]
        day["in_window"] = (arrives is None or d >= arrives) and (leaves is None or d <= leaves)
    return plan


@router.post("/travel-spaces/{space_id}/cities/follow-booking", response_model=TripDaysOut)
def follow_booking_route(space_id: UUID, payload: TripConflictIn, user: CurrentUser, session: DbSession) -> TripDaysOut:
    """A booking and the plan disagree on some nights: the booking is right, so change the plan."""
    space = owned(session, TravelSpace, space_id, user.id)
    ensure_date_order(payload.start, payload.end)
    try:
        follow_booking(session, space, payload.start, payload.end)
    except NoConflict as exc:
        raise AppError(409, str(exc)) from exc
    plan = _without_dismissed(session, user.id, space.id, day_plan(session, space))
    session.commit()
    return TripDaysOut.model_validate(plan)


@router.post("/travel-spaces/{space_id}/cities", response_model=list[TripCityOut], status_code=201)
def add_city(space_id: UUID, payload: TripCityIn, user: CurrentUser, session: DbSession) -> list[TripCityOut]:
    space = owned(session, TravelSpace, space_id, user.id)
    existing = sync_trip_cities(session, space)
    if any(norm(c.name) == norm(payload.name) for c in existing):
        raise AppError(409, f"{payload.name.strip()} is already on this trip.")
    session.add(_manual_city(space, payload, len(existing)))
    session.flush()
    cities = sync_trip_cities(session, space)
    session.commit()
    return [TripCityOut.model_validate(c) for c in cities]


def _owned_city(session, space: TravelSpace, city_id: UUID) -> TripCity:
    city = session.get(TripCity, city_id)
    if city is None or city.travel_space_id != space.id:
        raise AppError(404, "City not found.")
    if city.source == "booking":
        raise AppError(409, "This city comes from a booking. Change or remove the booking instead.")
    return city


@router.patch("/travel-spaces/{space_id}/cities/{city_id}", response_model=list[TripCityOut])
def update_city(
    space_id: UUID, city_id: UUID, payload: TripCityPatch, user: CurrentUser, session: DbSession, force: bool = False
) -> list[TripCityOut]:
    space = owned(session, TravelSpace, space_id, user.id)
    city = _owned_city(session, space, city_id)
    before = _plan_snapshot(session, space)
    sent = payload.model_fields_set
    if "name" in sent and payload.name:
        city.name = payload.name.strip()
    for name in ("arrive_on", "leave_on", "nights", "position"):
        if name in sent and (name != "position" or payload.position is not None):
            setattr(city, name, getattr(payload, name))
    ensure_date_order(city.arrive_on, city.leave_on)
    session.flush()
    cities = sync_trip_cities(session, space)
    _guard_plan_change(session, space, before, force)
    session.commit()
    return [TripCityOut.model_validate(c) for c in cities]


@router.delete("/travel-spaces/{space_id}/cities/{city_id}", status_code=204)
def delete_city(space_id: UUID, city_id: UUID, user: CurrentUser, session: DbSession) -> None:
    space = owned(session, TravelSpace, space_id, user.id)
    session.delete(_owned_city(session, space, city_id))
    session.flush()
    sync_trip_cities(session, space)
    session.commit()


@router.get("/travel-spaces/{space_id}", response_model=TravelSpaceOut)
def read_space(space_id: UUID, user: CurrentUser, session: DbSession, today: Today) -> TravelSpaceOut:
    space = owned(session, TravelSpace, space_id, user.id)
    if roll_status(space, today):
        session.commit()
        session.refresh(space)
    return _one_space_out(session, space)


@router.patch("/travel-spaces/{space_id}", response_model=TravelSpaceOut)
def update_space(
    space_id: UUID, payload: TravelSpacePatch, user: CurrentUser, session: DbSession, today: Today
) -> TravelSpaceOut:
    space = owned(session, TravelSpace, space_id, user.id)
    sent = payload.model_fields_set
    for required in ("title", "kind", "status"):
        if required in sent and getattr(payload, required) is None:
            raise AppError(422, f"{required.capitalize()} cannot be empty.")
    if "title" in sent:
        space.title = payload.title.strip()
    if "is_group" in sent and payload.is_group is not None:
        if not payload.is_group and session.scalar(
            select(func.count()).select_from(TripMember).where(TripMember.travel_space_id == space.id)
        ) > 1:
            raise AppError(409, "This trip already has other people on it.")
        space.is_group = payload.is_group
    if "start_mode" in sent:
        space.start_mode = payload.start_mode
    if "currency" in sent:
        space.currency = payload.currency.upper() if payload.currency else None
    new_start = payload.start_date if "start_date" in sent else space.start_date
    new_end = payload.end_date if "end_date" in sent else space.end_date
    if date_reset.dates_change(space, new_start, new_end) and date_reset.planned_count(session, space):
        if not payload.clear_itinerary:
            # The app shows the warning and sends the same change again with clear_itinerary.
            raise AppError(
                409,
                "Hey, you already have an itinerary in place for this. Are you sure you want to change your dates?",
                code="itinerary_exists",
            )
        date_reset.clear_plan(session, space)
    for name in ("kind", "status", "start_date", "end_date", "summary", "approx_month"):
        if name in sent:
            setattr(space, name, getattr(payload, name))
    ensure_date_order(space.start_date, space.end_date)
    if "destination_name" in sent:
        current = space.destination
        if current is None or (payload.destination_name or "").strip().lower() != current.name.lower():
            destination = find_or_create_destination(
                session, payload.destination_name, payload.country_code
            )
            space.destination_id = destination.id if destination else None
    if "status" not in sent:
        # New dates can start or finish a trip: Planning until day one, then Active.
        roll_status(space, today)
    link_keys = share_links.revoke_for_space(session, space.id) if space.status == TravelSpaceStatus.archived else []
    session.commit()
    share_links.delete_files(link_keys)
    session.refresh(space)
    return _one_space_out(session, space)


@router.post("/travel-spaces/{space_id}/merge", response_model=TravelSpaceOut)
def merge_space(
    space_id: UUID, payload: MergeIn, user: CurrentUser, session: DbSession
) -> TravelSpaceOut:
    """Move everything from another space into this one, then archive the other space."""
    target = owned(session, TravelSpace, space_id, user.id, Role.owner)
    source = owned(session, TravelSpace, payload.from_space_id, user.id, Role.owner)
    if source.id == target.id:
        raise AppError(422, "Choose a different space to merge in.")
    merge_spaces(session, source, target)
    # The source is archived: its public share links stop working, as when a trip is deleted.
    link_keys = share_links.revoke_for_space(session, source.id)
    session.commit()
    share_links.delete_files(link_keys)
    session.refresh(target)
    return _one_space_out(session, target)


@router.delete("/travel-spaces/{space_id}", status_code=204)
@router.post("/travel-spaces/{space_id}/archive", status_code=204)
def archive_space(space_id: UUID, user: CurrentUser, session: DbSession) -> None:
    """Archiving hides a space; nothing inside it is deleted, so it can be restored.

    Public share links made from the trip (by anyone on it) stop working and their images are deleted.
    """
    space = owned(session, TravelSpace, space_id, user.id, Role.owner)
    space.status = TravelSpaceStatus.archived
    link_keys = share_links.revoke_for_space(session, space.id)
    session.commit()
    share_links.delete_files(link_keys)


@router.post("/travel-spaces/{space_id}/restore", response_model=TravelSpaceOut)
def restore_space(space_id: UUID, user: CurrentUser, session: DbSession, today: Today) -> TravelSpaceOut:
    space = owned(session, TravelSpace, space_id, user.id, Role.owner)
    if space.status == TravelSpaceStatus.archived:
        space.status = status_from_dates(space.start_date, space.end_date, today)
        session.commit()
        session.refresh(space)
    return _one_space_out(session, space)


@router.get("/travel-spaces/{space_id}/date-suggestion")
def date_suggestion(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    """Offer to stretch the trip when a live booking falls outside its dates.

    A booking never shrinks a trip: the trip can be longer than its bookings. The suggestion is
    the trip's dates widened just enough to cover every live booking, or null when they all fit
    (or the trip has no dates to compare). Apply it with `PATCH /travel-spaces/{id}`.
    """
    space = owned(session, TravelSpace, space_id, user.id)
    if space.start_date is None or space.end_date is None:
        return {"suggestion": None}
    starts, ends = [], []
    for b in session.scalars(select(Booking).where(Booking.travel_space_id == space.id)).all():
        if b.status.value == "cancelled" or b.starts_at is None:
            continue
        starts.append(b.starts_at.date())
        ends.append((b.ends_at or b.starts_at).date())
    if not starts:
        return {"suggestion": None}
    outside = sum(1 for s, e in zip(starts, ends, strict=True) if s < space.start_date or e > space.end_date)
    if not outside:
        return {"suggestion": None}
    start, end = min(space.start_date, *starts), max(space.end_date, *ends)
    return {
        "suggestion": {"start_date": start.isoformat(), "end_date": end.isoformat(), "bookings": outside},
        "current": {"start_date": space.start_date.isoformat(), "end_date": space.end_date.isoformat()},
    }


@router.get("/travel-spaces/{space_id}/coverage", response_model=StayCoverageOut)
def space_coverage(space_id: UUID, user: CurrentUser, session: DbSession) -> StayCoverageOut:
    space = owned(session, TravelSpace, space_id, user.id)
    bookings = list(
        session.scalars(
            select(Booking).where(Booking.travel_space_id == space.id)
        ).all()
    )
    stays = list(
        session.scalars(
            select(Stay).where(Stay.travel_space_id == space.id)
        ).all()
    )
    journeys = list(
        session.scalars(
            select(Journey).where(Journey.travel_space_id == space.id)
        ).all()
    )
    coverage = compute_coverage(space.start_date, space.end_date, bookings, stays, journeys, night_cities(session, space))
    session.commit()
    dismissed = session.scalars(
        select(PromptDismissal).where(
            PromptDismissal.user_id == user.id,
            PromptDismissal.travel_space_id == space.id,
        )
    ).all()
    gap_keys = {row.prompt_key for row in dismissed if row.kind == "gap"}
    move_keys = {row.prompt_key for row in dismissed if row.kind == "move"}
    coverage.gaps = [gap for gap in coverage.gaps if gap.start.isoformat() not in gap_keys]
    coverage.moves = [move for move in coverage.moves if move.date.isoformat() not in move_keys]
    return StayCoverageOut.model_validate(coverage, from_attributes=True)


@router.get("/travel-spaces/{space_id}/summary")
def space_summary(space_id: UUID, user: CurrentUser, session: DbSession, today: Today) -> dict:
    """Live counts for the trip hub: nights, bookings, spend, packing, documents, photos, places."""
    space = owned(session, TravelSpace, space_id, user.id)
    summary = build_situation(session, user.id, space, [space], today)
    summary.pop("upcoming", None)
    summary.pop("trips_completed", None)
    summary["documents"] = session.scalar(
        select(func.count()).select_from(TravelDocument).where(
            TravelDocument.user_id == user.id,
            or_(TravelDocument.travel_space_id == space.id, TravelDocument.travel_space_id.is_(None)),
        )
    ) or 0
    summary["booked_costs"] = booked_costs(session, user.id, space.id)
    return summary


@router.get("/travel-spaces/{space_id}/stay-search")
def stay_search(
    space_id: UUID,
    user: CurrentUser,
    session: DbSession,
    start: date,
    end: date,
    city: str | None = Query(default=None, max_length=160),
) -> dict:
    """Provider search links for a gap's dates. No listings, prices or availability."""
    space = owned(session, TravelSpace, space_id, user.id)
    if end <= start:
        raise AppError(422, "The check-out date must be after check-in.")
    place = (city or "").strip() or (space.destination.name if space.destination else "")
    if not place:
        raise AppError(422, "Add the city you want to stay in.")
    return {"city": place, "links": stay_search_links(place, start, end), "disclosure": DISCLOSURE}


@router.post("/travel-spaces/{space_id}/prompts/dismiss", status_code=204)
def dismiss_prompt(space_id: UUID, payload: PromptDismissIn, user: CurrentUser, session: DbSession) -> None:
    # Dismissals are personal, so a viewer may hide a prompt for themselves.
    owned(session, TravelSpace, space_id, user.id, Role.viewer)
    existing = session.scalar(
        select(PromptDismissal).where(
            PromptDismissal.user_id == user.id,
            PromptDismissal.travel_space_id == space_id,
            PromptDismissal.kind == payload.kind,
            PromptDismissal.prompt_key == payload.key,
        )
    )
    if existing is None:
        session.add(
            PromptDismissal(
                user_id=user.id,
                travel_space_id=space_id,
                kind=payload.kind,
                prompt_key=payload.key,
            )
        )
        session.commit()


@router.get("/travel-spaces/{space_id}/stays", response_model=list[StayOut])
def list_stays(space_id: UUID, user: CurrentUser, session: DbSession) -> list[Stay]:
    owned(session, TravelSpace, space_id, user.id)
    return list(
        session.scalars(
            select(Stay).where(Stay.travel_space_id == space_id)
        ).all()
    )


@router.post("/stays", response_model=StayOut, status_code=201)
def create_stay(payload: StayIn, user: CurrentUser, session: DbSession) -> Stay:
    _require_space(session, user.id, payload.travel_space_id)
    ensure_date_order(payload.start_date, payload.end_date)
    destination = find_or_create_destination(session, payload.destination_name, payload.country_code)
    stay = Stay(
        user_id=user.id,
        travel_space_id=payload.travel_space_id,
        title=payload.title.strip(),
        accommodation_type=payload.accommodation_type,
        destination_id=destination.id if destination else None,
        start_date=payload.start_date,
        end_date=payload.end_date,
        notes=payload.notes,
    )
    session.add(stay)
    session.flush()
    sync_stay_itinerary(session, stay)
    session.commit()
    session.refresh(stay)
    return stay


@router.delete("/stays/{stay_id}", status_code=204)
def delete_stay(stay_id: UUID, user: CurrentUser, session: DbSession) -> None:
    stay = owned(session, Stay, stay_id, user.id)
    session.delete(stay)
    session.commit()


@router.post("/journeys", response_model=JourneyOut, status_code=201)
def create_journey(payload: JourneyIn, user: CurrentUser, session: DbSession) -> Journey:
    _require_space(session, user.id, payload.travel_space_id)
    ensure_date_order(payload.depart_on, payload.arrive_on, "arrival date")
    journey = Journey(
        user_id=user.id,
        travel_space_id=payload.travel_space_id,
        origin_label=payload.origin_label.strip(),
        destination_label=payload.destination_label.strip(),
        mode=payload.mode,
        depart_on=payload.depart_on,
        arrive_on=payload.arrive_on,
        notes=payload.notes,
    )
    session.add(journey)
    session.flush()
    sync_journey_itinerary(session, journey)
    session.commit()
    session.refresh(journey)
    return journey


@router.get("/travel-spaces/{space_id}/journeys", response_model=list[JourneyOut])
def list_journeys(space_id: UUID, user: CurrentUser, session: DbSession) -> list[Journey]:
    owned(session, TravelSpace, space_id, user.id)
    return list(
        session.scalars(
            select(Journey)
            .where(Journey.travel_space_id == space_id)
            .order_by(Journey.depart_on)
        ).all()
    )


@router.delete("/journeys/{journey_id}", status_code=204)
def delete_journey(journey_id: UUID, user: CurrentUser, session: DbSession) -> None:
    journey = owned(session, Journey, journey_id, user.id)
    session.delete(journey)
    session.commit()


@router.get("/destinations", response_model=list[DestinationOut])
def search_destinations(
    session: DbSession,
    user: CurrentUser,
    q: str = Query(default="", max_length=160),
) -> list[Destination]:
    _ = user
    statement = select(Destination).order_by(Destination.name).limit(30)
    if q.strip():
        statement = statement.where(func.lower(Destination.name).contains(q.strip().lower()))
    return list(session.scalars(statement).all())


@router.post("/destinations", response_model=DestinationOut, status_code=201)
def create_destination(payload: DestinationIn, user: CurrentUser, session: DbSession) -> Destination:
    _ = user
    try:
        kind = DestinationKind(payload.kind)
    except ValueError as exc:
        raise AppError(422, "Unknown destination kind.") from exc
    destination = find_or_create_destination(session, payload.name, payload.country_code, kind)
    assert destination is not None
    if payload.latitude is not None:
        destination.latitude = payload.latitude
        destination.longitude = payload.longitude
    session.commit()
    session.refresh(destination)
    return destination


@router.get("/saved-places", response_model=list[SavedPlaceOut])
def list_saved(
    user: CurrentUser,
    session: DbSession,
    travel_space_id: UUID | None = None,
) -> list[SavedPlaceOut]:
    statement = (
        select(SavedPlace)
        .where(SavedPlace.user_id == user.id)
        .options(selectinload(SavedPlace.location))
        .order_by(SavedPlace.created_at)
    )
    if travel_space_id is not None:
        owned(session, TravelSpace, travel_space_id, user.id)
        statement = statement.where(
            or_(SavedPlace.travel_space_id == travel_space_id, SavedPlace.travel_space_id.is_(None))
        )
    places = session.scalars(statement).all()
    return [_saved_out(place) for place in places]


@router.post("/saved-places", response_model=SavedPlaceOut, status_code=201)
def create_saved(payload: SavedPlaceIn, user: CurrentUser, session: DbSession) -> SavedPlaceOut:
    _require_space(session, user.id, payload.travel_space_id)
    destination = find_or_create_destination(session, payload.destination_name, payload.country_code)
    location = Location(
        created_by_user_id=user.id,
        destination_id=destination.id if destination else None,
        name=payload.name.strip(),
        category=payload.category,
        address=payload.address,
        country_code=payload.country_code.upper() if payload.country_code else None,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    session.add(location)
    session.flush()
    place = SavedPlace(
        user_id=user.id,
        location_id=location.id,
        travel_space_id=payload.travel_space_id,
        status=payload.status,
        notes=payload.notes,
    )
    session.add(place)
    session.commit()
    session.refresh(place)
    place.location = location
    return _saved_out(place)


@router.patch("/saved-places/{place_id}", response_model=SavedPlaceOut)
def update_saved(
    place_id: UUID, payload: SavedPlaceStatusIn, user: CurrentUser, session: DbSession
) -> SavedPlaceOut:
    place = owned(session, SavedPlace, place_id, user.id)
    place.status = payload.status
    session.commit()
    session.refresh(place)
    return _saved_out(place)


@router.patch("/saved-places/{place_id}/location", response_model=SavedPlaceOut)
def locate_saved(
    place_id: UUID, payload: CoordinatesIn, user: CurrentUser, session: DbSession
) -> SavedPlaceOut:
    """Save coordinates the phone looked up for a place's address."""
    place = owned(session, SavedPlace, place_id, user.id)
    location = session.get(Location, place.location_id)
    location.latitude = payload.latitude
    location.longitude = payload.longitude
    session.commit()
    session.refresh(place)
    return _saved_out(place)


@router.delete("/saved-places/{place_id}", status_code=204)
def delete_saved(place_id: UUID, user: CurrentUser, session: DbSession) -> None:
    place = owned(session, SavedPlace, place_id, user.id)
    session.delete(place)
    session.commit()


def _saved_out(place: SavedPlace) -> SavedPlaceOut:
    location = place.location
    return SavedPlaceOut(
        id=place.id,
        name=location.name,
        category=location.category,
        address=location.address,
        latitude=location.latitude,
        longitude=location.longitude,
        travel_space_id=place.travel_space_id,
        status=place.status,
        notes=place.notes,
    )
