"""Who is on a trip, what they may do, and leaving a trip.

Adding people happens through invites (Phase 5). Here: list, change a role,
remove, leave. When someone leaves or is removed they keep personal copies of
the bookings they brought in; the originals stay on the trip.
"""

from datetime import date, datetime
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space, role_in_space
from app.core.errors import AppError
from app.models import Booking, TravelSpace, TripMember, User
from app.models.entities import AuditLog
from app.api.v1.routes.memories import remove_photo_files
from app.models.living import Expense, ExpenseSplit
from app.models.memories import MemoryPhoto
from app.services import share_links
from app.services.audit import record_audit
from app.services.slots import drop_votes

router = APIRouter()

ASSIGNABLE = {Role.editor, Role.contributor, Role.viewer}


class MemberOut(BaseModel):
    user_id: UUID
    display_name: str
    username: str | None = None
    email: str | None
    role: Role
    is_you: bool
    arrives_on: date | None = None
    leaves_on: date | None = None


class WindowIn(BaseModel):
    """The days this person is on the trip. Either end may be empty (the trip's own start or end)."""

    arrives_on: date | None = None
    leaves_on: date | None = None


class RoleIn(BaseModel):
    role: Role


COPY_FIELDS = (
    "category", "provider", "confirmation_reference", "status", "source", "starts_at", "ends_at",
    "timezone", "end_timezone", "location_label", "latitude", "longitude", "price_amount", "price_currency",
    "cancellation_policy", "notes", "details", "source_channel", "sender_domain", "booking_url",
)


def keep_personal_copies(session, space: TravelSpace, user_id: UUID) -> int:
    """Copy the leaver's own bookings out of the trip. The originals stay on the
    trip and pass to its owner, so the leaver no longer sees them as theirs."""
    space_id = space.id
    bookings = session.scalars(
        select(Booking).where(Booking.travel_space_id == space_id, Booking.user_id == user_id)
    ).all()
    for b in bookings:
        session.add(
            Booking(
                user_id=user_id,
                travel_space_id=None,
                dedup_key=None,
                **{f: getattr(b, f) for f in COPY_FIELDS},
            )
        )
        b.user_id = space.user_id
    return len(bookings)


@router.get("/travel-spaces/{space_id}/members", response_model=list[MemberOut])
def list_members(space_id: UUID, user: CurrentUser, session: DbSession) -> list[MemberOut]:
    space = require_space(session, space_id, user.id, Role.viewer)
    rows = session.execute(
        select(TripMember, User).join(User, User.id == TripMember.user_id).where(
            TripMember.travel_space_id == space.id
        )
    ).all()
    out = {m.user_id: (m.role, u) for m, u in rows}
    windows = {m.user_id: (m.arrives_on, m.leaves_on) for m, _ in rows}
    if space.user_id not in out:  # creator without a member row
        creator = session.get(User, space.user_id)
        out[space.user_id] = (Role.owner, creator)
    order = {Role.owner: 0, Role.editor: 1, Role.contributor: 2, Role.viewer: 3}
    items = sorted(out.items(), key=lambda kv: (order[kv[1][0]], kv[1][1].display_name))
    return [
        MemberOut(
            user_id=uid,
            display_name=u.display_name,
            username=u.username,
            email=u.email,
            role=Role.owner if uid == space.user_id else role,
            is_you=uid == user.id,
            arrives_on=windows.get(uid, (None, None))[0],
            leaves_on=windows.get(uid, (None, None))[1],
        )
        for uid, (role, u) in items
    ]


@router.put("/travel-spaces/{space_id}/members/{member_id}/window", response_model=MemberOut)
def set_window(space_id: UUID, member_id: UUID, payload: WindowIn, user: CurrentUser, session: DbSession) -> MemberOut:
    """Say which days someone is on the trip. People set their own; the owner can set anyone's."""
    space = require_space(session, space_id, user.id, Role.viewer)
    if member_id != user.id and space.user_id != user.id:
        raise AppError(403, "Only the trip owner can change someone else's dates.")
    if payload.arrives_on and payload.leaves_on and payload.leaves_on < payload.arrives_on:
        raise AppError(422, "The last day cannot be before the first day.")
    member = session.scalar(
        select(TripMember).where(TripMember.travel_space_id == space.id, TripMember.user_id == member_id)
    )
    if member is None:
        if member_id != space.user_id:
            raise AppError(404, "Not found.")
        member = TripMember(travel_space_id=space.id, user_id=member_id, role=Role.owner)
        session.add(member)
    member.arrives_on, member.leaves_on = payload.arrives_on, payload.leaves_on
    target = session.get(User, member_id)
    session.commit()
    return MemberOut(
        user_id=member_id, display_name=target.display_name, username=target.username, email=target.email,
        role=Role.owner if member_id == space.user_id else member.role, is_you=member_id == user.id,
        arrives_on=member.arrives_on, leaves_on=member.leaves_on,
    )


def _member(session, space: TravelSpace, member_id: UUID) -> TripMember:
    if member_id == space.user_id:
        raise AppError(400, "The trip owner cannot be changed or removed.")
    member = session.scalar(
        select(TripMember).where(TripMember.travel_space_id == space.id, TripMember.user_id == member_id)
    )
    if member is None:
        raise AppError(404, "Not found.")
    return member


@router.patch("/travel-spaces/{space_id}/members/{member_id}", response_model=MemberOut)
def change_role(space_id: UUID, member_id: UUID, payload: RoleIn, user: CurrentUser, session: DbSession) -> MemberOut:
    space = require_space(session, space_id, user.id, Role.owner)
    if payload.role not in ASSIGNABLE:
        raise AppError(422, "Choose editor, contributor or viewer.")
    member = _member(session, space, member_id)
    before = member.role
    member.role = payload.role
    target = session.get(User, member_id)
    record_audit(
        session, user.id, "member", member_id, "role_changed", travel_space_id=space.id,
        summary=f"{target.display_name} is now {payload.role.value}",
        changes={"role": {"from": before.value, "to": payload.role.value}},
    )
    session.commit()
    return MemberOut(
        user_id=member_id, display_name=target.display_name, email=target.email,
        role=member.role, is_you=member_id == user.id,
    )


@router.delete("/travel-spaces/{space_id}/members/{member_id}", status_code=204)
def remove_member(space_id: UUID, member_id: UUID, user: CurrentUser, session: DbSession) -> Response:
    space = require_space(session, space_id, user.id, Role.owner)
    member = _member(session, space, member_id)
    keep_personal_copies(session, space, member_id)
    drop_votes(session, space.id, member_id)
    record_audit(session, user.id, "member", member_id, "removed", travel_space_id=space.id, summary="Removed from the trip")
    link_keys = share_links.revoke_for_member(session, space.id, member_id)
    session.delete(member)
    session.commit()
    share_links.delete_files(link_keys)
    return Response(status_code=204)


@router.post("/travel-spaces/{space_id}/leave", status_code=204)
def leave_trip(space_id: UUID, user: CurrentUser, session: DbSession, remove_my_photos: bool = False) -> Response:
    """Leave a trip you were added to. It disappears from your app. Your shared photos stay for the
    group unless `remove_my_photos` is set, which deletes them (and their files) from the trip."""
    space = require_space(session, space_id, user.id, Role.viewer)
    if role_in_space(session, space, user.id) == Role.owner:
        raise AppError(400, "The owner cannot leave the trip. Delete or archive it instead.")
    member = _member(session, space, user.id)
    keep_personal_copies(session, space, user.id)
    drop_votes(session, space.id, user.id)
    if remove_my_photos:
        for photo in session.scalars(select(MemoryPhoto).where(MemoryPhoto.travel_space_id == space.id, MemoryPhoto.user_id == user.id)).all():
            remove_photo_files(session, photo)
    record_audit(session, user.id, "member", user.id, "left", travel_space_id=space.id, summary="Left the trip")
    link_keys = share_links.revoke_for_member(session, space.id, user.id)
    session.delete(member)
    session.commit()
    share_links.delete_files(link_keys)
    return Response(status_code=204)


class ActivityOut(BaseModel):
    id: UUID
    actor_id: UUID | None
    actor_name: str | None
    entity_type: str
    action: str
    summary: str
    created_at: datetime
    # For a shared expense: whether you paid or are in its split. None for everything else.
    involved: bool | None = None


@router.get("/travel-spaces/{space_id}/activity", response_model=list[ActivityOut])
def trip_activity(space_id: UUID, user: CurrentUser, session: DbSession, limit: int = 50) -> list[ActivityOut]:
    """Who changed what on this trip, newest first. Any member may read it."""
    space = require_space(session, space_id, user.id, Role.viewer)
    rows = session.scalars(
        select(AuditLog)
        .where(AuditLog.travel_space_id == space.id)
        .order_by(AuditLog.created_at.desc(), AuditLog.id)
        .limit(max(1, min(limit, 200)))
    ).all()
    names = {
        u.id: u.display_name
        for u in session.scalars(select(User).where(User.id.in_({r.actor_id for r in rows if r.actor_id})))
    }
    expense_ids = {r.entity_id for r in rows if r.entity_type == "expense" and r.entity_id}
    mine: set[UUID] = set()
    if expense_ids:
        mine = set(session.scalars(
            select(Expense.id).where(Expense.id.in_(expense_ids), Expense.paid_by == user.id)
        )) | set(session.scalars(
            select(ExpenseSplit.expense_id).where(
                ExpenseSplit.expense_id.in_(expense_ids), ExpenseSplit.member_user_id == user.id
            )
        ))
    return [
        ActivityOut(
            id=r.id, actor_id=r.actor_id, actor_name=names.get(r.actor_id), entity_type=r.entity_type,
            action=r.action, summary=r.summary, created_at=r.created_at,
            involved=(r.entity_id in mine) if r.entity_type == "expense" and r.action == "created" else None,
        )
        for r in rows
    ]
