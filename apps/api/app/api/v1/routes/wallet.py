from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select

from app.api.deps import CurrentUser, DbSession
from app.api.ownership import owned
from app.core.errors import AppError
from app.services import doc_crypto, document_files
from app.services.audit import record_audit
from app.models.entities import TravelSpace, TripMember, User, UserPreference
from app.models.wallet import DocumentGrant, EmergencyContact, TravelDocument

router = APIRouter()

KINDS = {
    "passport",
    "visa",
    "boarding_pass",
    "ticket",
    "insurance",
    "driving_licence",
    "international_driving_permit",
    "permit",
    "identification",
    "vaccination",
    "other",
}
KIND_TITLES = {
    "passport": "Passport",
    "visa": "Visa",
    "boarding_pass": "Boarding pass",
    "ticket": "Ticket",
    "insurance": "Travel insurance",
    "driving_licence": "Driving licence",
    "international_driving_permit": "International Driving Permit",
    "permit": "Permit",
    "identification": "ID card",
    "vaccination": "Vaccination record",
    "other": "Document",
}


class DocumentIn(BaseModel):
    travel_space_id: UUID | None = None
    kind: str
    title: str = Field(min_length=1, max_length=200)
    reference: str | None = Field(default=None, max_length=80)
    expires_on: date | None = None
    notes: str | None = None


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    travel_space_id: UUID | None
    kind: str
    title: str
    reference_masked: str | None = None
    expires_on: date | None
    notes: str | None
    file_name: str | None = None
    content_type: str | None = None
    file_size: int | None = None
    has_file: bool = False
    shared_by: str | None = None


class GrantOut(BaseModel):
    user_id: UUID
    display_name: str
    expires_at: datetime | None = None


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=3, max_length=40)
    relationship: str | None = Field(default=None, max_length=80)


class ContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    phone: str
    relationship: str | None


def _number(row: TravelDocument) -> str | None:
    """The document number in clear. Rows saved before encryption keep it in `reference`."""
    if row.reference_enc:
        return doc_crypto.decrypt_text(row.user_id, row.reference_enc)
    return row.reference


def _doc_out(row: TravelDocument, shared_by: str | None = None) -> DocumentOut:
    number = _number(row)
    return DocumentOut(
        id=row.id,
        travel_space_id=row.travel_space_id,
        kind=row.kind,
        title=row.title,
        reference_masked=doc_crypto.mask(number) if number else None,
        expires_on=row.expires_on,
        notes=row.notes,
        file_name=row.file_name,
        content_type=row.content_type,
        file_size=row.file_size,
        has_file=bool(row.file_key),
        shared_by=shared_by,
    )


def _live_grant():
    """A grant counts until its end time passes; no end time lasts until the owner revokes it."""
    return or_(DocumentGrant.expires_at.is_(None), DocumentGrant.expires_at > datetime.now(UTC))


def _access(session, document_id: UUID, user_id: UUID) -> tuple[TravelDocument, bool]:
    """A document is private to its owner unless the owner granted this person. Anyone else gets 404."""
    row = session.get(TravelDocument, document_id)
    if row is None:
        raise AppError(404, "Not found.")
    if row.user_id == user_id:
        return row, True
    granted = session.scalar(
        select(DocumentGrant.id).where(
            DocumentGrant.document_id == document_id, DocumentGrant.user_id == user_id, _live_grant()
        )
    )
    if granted is None:
        raise AppError(404, "Not found.")
    return row, False


def _own(session, document_id: UUID, user_id: UUID) -> TravelDocument:
    row, is_owner = _access(session, document_id, user_id)
    if not is_owner:
        raise AppError(404, "Not found.")
    return row


def _share_a_trip(session, a: UUID, b: UUID) -> bool:
    mine = select(TripMember.travel_space_id).where(TripMember.user_id == a)
    return session.scalar(select(TripMember.id).where(TripMember.user_id == b, TripMember.travel_space_id.in_(mine))) is not None


RETENTION_CHOICES = (30, 90, 180, 365)


class RetentionIO(BaseModel):
    days: int | None = None


def _purge_expired(session, user_id: UUID) -> None:
    """Apply the owner's retention choice: documents dated more than N days ago are deleted with their files."""
    pref = session.get(UserPreference, user_id)
    if pref is None or not pref.document_retention_days:
        return
    cutoff = date.today() - timedelta(days=pref.document_retention_days)
    old = session.scalars(
        select(TravelDocument).where(TravelDocument.user_id == user_id, TravelDocument.expires_on < cutoff)
    ).all()
    keys = [row.file_key for row in old]
    for row in old:
        record_audit(session, user_id, "document", row.id, "deleted", summary=f"Retention removed a {row.kind}")
        session.delete(row)
    if old:
        session.commit()
    for key in keys:
        document_files.delete(key)


@router.get("/wallet/retention", response_model=RetentionIO)
def read_retention(user: CurrentUser, session: DbSession) -> RetentionIO:
    pref = session.get(UserPreference, user.id)
    return RetentionIO(days=pref.document_retention_days if pref else None)


@router.put("/wallet/retention", response_model=RetentionIO)
def set_retention(payload: RetentionIO, user: CurrentUser, session: DbSession) -> RetentionIO:
    if payload.days is not None and payload.days not in RETENTION_CHOICES:
        raise AppError(422, "Choose 30, 90, 180 or 365 days, or keep documents.")
    pref = session.get(UserPreference, user.id)
    if pref is None:
        pref = UserPreference(user_id=user.id)
        session.add(pref)
    pref.document_retention_days = payload.days
    session.commit()
    _purge_expired(session, user.id)
    return RetentionIO(days=payload.days)


@router.get("/wallet/documents", response_model=list[DocumentOut])
def list_documents(user: CurrentUser, session: DbSession) -> list[DocumentOut]:
    _purge_expired(session, user.id)
    rows = session.scalars(
        select(TravelDocument).where(TravelDocument.user_id == user.id).order_by(TravelDocument.created_at.desc())
    ).all()
    return [_doc_out(row) for row in rows]


@router.get("/wallet/documents/shared", response_model=list[DocumentOut])
def shared_with_me(user: CurrentUser, session: DbSession) -> list[DocumentOut]:
    """Documents other people granted to the caller, numbers masked."""
    rows = session.execute(
        select(TravelDocument, User.display_name)
        .join(DocumentGrant, DocumentGrant.document_id == TravelDocument.id)
        .join(User, User.id == TravelDocument.user_id)
        .where(DocumentGrant.user_id == user.id, _live_grant())
        .order_by(TravelDocument.created_at.desc())
    ).all()
    return [_doc_out(doc, shared_by=name) for doc, name in rows]


@router.post("/wallet/documents/upload", response_model=DocumentOut, status_code=201)
async def upload_document(
    user: CurrentUser,
    session: DbSession,
    file: UploadFile = File(...),
    kind: str = Form("other"),
    title: str | None = Form(None),
    reference: str | None = Form(None),
    expires_on: date | None = Form(None),
    travel_space_id: UUID | None = Form(None),
) -> DocumentOut:
    """Upload a scan or PDF. Only the file is required; a title is filled in from the type."""
    if kind not in KINDS:
        raise AppError(422, "Choose a document type from the list.")
    if travel_space_id is not None:
        owned(session, TravelSpace, travel_space_id, user.id)
    raw = await file.read()
    key, content_type, size = document_files.save(user.id, raw, file.content_type, file.filename or "document")
    number = (reference or "").strip()
    row = TravelDocument(
        user_id=user.id,
        travel_space_id=travel_space_id,
        kind=kind,
        title=(title or "").strip() or KIND_TITLES[kind],
        reference_enc=doc_crypto.encrypt_text(user.id, number) if number else None,
        expires_on=expires_on,
        file_key=key,
        file_name=(file.filename or "document")[:240],
        content_type=content_type,
        file_size=size,
    )
    session.add(row)
    session.flush()
    record_audit(session, user.id, "document", row.id, "created", summary=f"Added {row.kind} to the wallet")
    session.commit()
    session.refresh(row)
    return _doc_out(row)


@router.get("/wallet/documents/{document_id}/file")
def document_file(document_id: UUID, user: CurrentUser, session: DbSession) -> Response:
    row, is_owner = _access(session, document_id, user.id)
    if not row.file_key:
        raise AppError(404, "This document has no file attached.")
    data = document_files.read(row.file_key)
    if not is_owner:
        record_audit(session, user.id, "document", row.id, "viewed", summary=f"Opened a shared {row.kind}")
        session.commit()
    return Response(
        data,
        media_type=row.content_type or "application/octet-stream",
        headers={"Cache-Control": "private, no-store"},
    )


@router.get("/wallet/documents/{document_id}/reference")
def reveal_reference(document_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    """The full document number. Lists only ever show it masked, and each reveal is logged."""
    row, is_owner = _access(session, document_id, user.id)
    record_audit(
        session, user.id, "document", row.id, "number_revealed",
        summary=f"Showed the number of a {row.kind}" + ("" if is_owner else " (shared)"),
    )
    session.commit()
    return {"reference": _number(row)}


@router.get("/wallet/companions", response_model=list[GrantOut])
def companions(user: CurrentUser, session: DbSession) -> list[GrantOut]:
    """People who share a trip with the caller: the only ones a document can be shared with."""
    mine = select(TripMember.travel_space_id).where(TripMember.user_id == user.id)
    rows = session.execute(
        select(User.id, User.display_name)
        .join(TripMember, TripMember.user_id == User.id)
        .where(TripMember.travel_space_id.in_(mine), User.id != user.id)
        .distinct()
        .order_by(User.display_name)
    ).all()
    return [GrantOut(user_id=uid, display_name=name) for uid, name in rows]


@router.get("/wallet/documents/{document_id}/grants", response_model=list[GrantOut])
def list_grants(document_id: UUID, user: CurrentUser, session: DbSession) -> list[GrantOut]:
    _own(session, document_id, user.id)
    rows = session.execute(
        select(User.id, User.display_name, DocumentGrant.expires_at)
        .join(DocumentGrant, DocumentGrant.user_id == User.id)
        .where(DocumentGrant.document_id == document_id, _live_grant())
    ).all()
    return [GrantOut(user_id=uid, display_name=name, expires_at=ends) for uid, name, ends in rows]


class GrantIn(BaseModel):
    # How long the person keeps access: 7 days, 30 days, or until the owner revokes it.
    lasts: str = Field(default="revoke", pattern=r"^(7d|30d|revoke)$")


@router.put("/wallet/documents/{document_id}/grants/{member_id}", response_model=list[GrantOut])
def grant_access(
    document_id: UUID, member_id: UUID, user: CurrentUser, session: DbSession, payload: GrantIn | None = None
) -> list[GrantOut]:
    """Let one person on a shared trip see one document. Nothing is shared by default."""
    row = _own(session, document_id, user.id)
    if member_id == user.id:
        raise AppError(422, "You already have access to your own document.")
    if not _share_a_trip(session, user.id, member_id):
        raise AppError(422, "You can only share a document with someone on one of your trips.")
    lasts = (payload.lasts if payload else "revoke")
    days = {"7d": 7, "30d": 30}.get(lasts)
    ends = datetime.now(UTC) + timedelta(days=days) if days else None
    grant = session.scalar(
        select(DocumentGrant).where(DocumentGrant.document_id == document_id, DocumentGrant.user_id == member_id)
    )
    who = session.scalar(select(User.display_name).where(User.id == member_id)) or "a trip member"
    if grant is None:
        session.add(DocumentGrant(document_id=document_id, user_id=member_id, granted_by_id=user.id, expires_at=ends))
    else:
        grant.expires_at = ends  # sharing again renews or changes how long it lasts
    label = {"7d": "for 7 days", "30d": "for 30 days"}.get(lasts, "until revoked")
    record_audit(session, user.id, "document", row.id, "shared", summary=f"Shared a {row.kind} with {who}, {label}")
    session.commit()
    return list_grants(document_id, user, session)


@router.delete("/wallet/documents/{document_id}/grants/{member_id}", status_code=204)
def revoke_access(document_id: UUID, member_id: UUID, user: CurrentUser, session: DbSession) -> None:
    row = _own(session, document_id, user.id)
    grant = session.scalar(
        select(DocumentGrant).where(DocumentGrant.document_id == document_id, DocumentGrant.user_id == member_id)
    )
    if grant is not None:
        session.delete(grant)
        who = session.scalar(select(User.display_name).where(User.id == member_id)) or "a trip member"
        record_audit(session, user.id, "document", row.id, "unshared", summary=f"Stopped sharing a {row.kind} with {who}")
        session.commit()


@router.post("/wallet/documents", response_model=DocumentOut, status_code=201)
def create_document(payload: DocumentIn, user: CurrentUser, session: DbSession) -> DocumentOut:
    if payload.kind not in KINDS:
        raise AppError(422, "Choose a document type from the list.")
    if payload.travel_space_id is not None:
        owned(session, TravelSpace, payload.travel_space_id, user.id)
    number = (payload.reference or "").strip()
    row = TravelDocument(
        user_id=user.id,
        travel_space_id=payload.travel_space_id,
        kind=payload.kind,
        title=payload.title.strip(),
        reference_enc=doc_crypto.encrypt_text(user.id, number) if number else None,
        expires_on=payload.expires_on,
        notes=payload.notes,
    )
    session.add(row)
    session.flush()
    record_audit(session, user.id, "document", row.id, "created", summary=f"Added {row.kind} to the wallet")
    session.commit()
    session.refresh(row)
    return _doc_out(row)


@router.delete("/wallet/documents", status_code=204)
def delete_all_documents(user: CurrentUser, session: DbSession) -> None:
    """Delete every document the caller owns, with its file and every grant on it."""
    rows = session.scalars(select(TravelDocument).where(TravelDocument.user_id == user.id)).all()
    keys = [row.file_key for row in rows if row.file_key]
    for row in rows:
        session.delete(row)
    if rows:
        record_audit(session, user.id, "document", None, "deleted", summary=f"Deleted all {len(rows)} documents")
        session.commit()
    for key in keys:
        document_files.delete(key)


@router.delete("/wallet/documents/{document_id}", status_code=204)
def delete_document(document_id: UUID, user: CurrentUser, session: DbSession) -> None:
    """One-tap delete: the record, its grants and the stored file all go."""
    row = _own(session, document_id, user.id)
    key = row.file_key
    record_audit(session, user.id, "document", row.id, "deleted", summary=f"Deleted a {row.kind}")
    session.delete(row)
    session.commit()
    document_files.delete(key)



@router.get("/wallet/contacts", response_model=list[ContactOut])
def list_contacts(user: CurrentUser, session: DbSession) -> list[EmergencyContact]:
    return list(session.scalars(select(EmergencyContact).where(EmergencyContact.user_id == user.id)).all())


@router.post("/wallet/contacts", response_model=ContactOut, status_code=201)
def create_contact(payload: ContactIn, user: CurrentUser, session: DbSession) -> EmergencyContact:
    row = EmergencyContact(
        user_id=user.id,
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        relationship=payload.relationship.strip() if payload.relationship else None,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


@router.delete("/wallet/contacts/{contact_id}", status_code=204)
def delete_contact(contact_id: UUID, user: CurrentUser, session: DbSession) -> None:
    session.delete(owned(session, EmergencyContact, contact_id, user.id))
    session.commit()
