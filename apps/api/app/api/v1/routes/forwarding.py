from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.core.errors import AppError
from app.models.entities import ForwardSender
from app.schemas import ForwardingOut, ForwardSenderOut, IngestOut
from app.services import forwarding

router = APIRouter()


def _state(session, user) -> ForwardingOut:
    address = forwarding.address_for(session, user)
    return ForwardingOut(
        address=address,
        available=address is not None,
        senders=[ForwardSenderOut(**row) for row in forwarding.sender_list(session, user)] if address else [],
    )


def _sender(session, user, sender_id: UUID) -> ForwardSender:
    row = session.scalar(select(ForwardSender).where(ForwardSender.id == sender_id, ForwardSender.user_id == user.id))
    if row is None:
        raise AppError(404, "Sender not found.")
    return row


@router.get("/users/me/forwarding", response_model=ForwardingOut)
def read_forwarding(user: CurrentUser, session: DbSession) -> ForwardingOut:
    return _state(session, user)


@router.post("/users/me/forwarding/rotate", response_model=ForwardingOut)
def rotate_forwarding(user: CurrentUser, session: DbSession) -> ForwardingOut:
    if not forwarding.forwarding_available():
        raise AppError(404, "Forwarding import is not set up.")
    forwarding.rotate(session, user)
    return _state(session, user)


@router.post("/users/me/forwarding/senders/{sender_id}/confirm", response_model=list[IngestOut])
def confirm_sender(sender_id: UUID, user: CurrentUser, session: DbSession) -> list[IngestOut]:
    results = forwarding.confirm_sender(session, user, _sender(session, user, sender_id))
    session.commit()
    return [
        IngestOut(status=r.status, classification=r.classification.value, booking_id=r.booking_id, detail=r.detail)
        for r in results
    ]


@router.post("/users/me/forwarding/senders/{sender_id}/reject", response_model=ForwardingOut)
def reject_sender(sender_id: UUID, user: CurrentUser, session: DbSession) -> ForwardingOut:
    forwarding.reject_sender(session, user, _sender(session, user, sender_id))
    session.commit()
    return _state(session, user)


@router.delete("/users/me/forwarding/senders/{sender_id}", status_code=204)
def delete_sender(sender_id: UUID, user: CurrentUser, session: DbSession) -> None:
    session.delete(_sender(session, user, sender_id))
    session.commit()
