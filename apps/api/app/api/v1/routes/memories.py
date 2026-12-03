from datetime import date
from uuid import UUID

from fastapi import APIRouter, File, Form, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession
from app.api.ownership import owned
from app.api.permissions import Role, require_space, role_in_space
from app.core.errors import AppError
from app.memory_schemas import JournalIn, JournalOut, PhotoIn, PhotoOut
from app.models import User
from app.models.entities import TravelSpace
from app.models.memories import JournalNote, MemoryPhoto
from app.services import photo_files, plans
from app.services.audit import record_audit

router = APIRouter()

MAP_NOTE = "A map provider is not connected, so photos with coordinates are listed rather than drawn on a map."


@router.get("/memories")
def list_memories(user: CurrentUser, session: DbSession, travel_space_id: UUID) -> dict:
    owned(session, TravelSpace, travel_space_id, user.id)
    photos = list(
        session.scalars(
            select(MemoryPhoto)
            .where(MemoryPhoto.travel_space_id == travel_space_id)
            .order_by(MemoryPhoto.taken_on, MemoryPhoto.created_at)
        ).all()
    )
    notes = list(
        session.scalars(
            select(JournalNote)
            .where(JournalNote.travel_space_id == travel_space_id)
            .order_by(JournalNote.on_date)
        ).all()
    )
    names = dict(
        session.execute(select(User.id, User.display_name).where(User.id.in_({p.user_id for p in photos}))).all()
    ) if photos else {}

    def out(photo: MemoryPhoto) -> dict:
        data = PhotoOut.model_validate(photo, from_attributes=True)
        data.has_file = photo.file_key is not None
        data.uploaded_by = names.get(photo.user_id)
        data.mine = photo.user_id == user.id
        return data.model_dump(mode="json")

    return {
        "photos": [out(photo) for photo in photos],
        "notes": [JournalOut.model_validate(note, from_attributes=True).model_dump(mode="json") for note in notes],
        "located": [out(photo) for photo in photos if photo.latitude is not None and photo.longitude is not None],
        "map_note": MAP_NOTE,
    }


@router.post("/memories/photos", response_model=PhotoOut, status_code=201)
def create_photo(payload: PhotoIn, user: CurrentUser, session: DbSession) -> MemoryPhoto:
    owned(session, TravelSpace, payload.travel_space_id, user.id)
    if payload.latitude is not None and not -90 <= payload.latitude <= 90:
        raise AppError(422, "That latitude is not usable.")
    if payload.longitude is not None and not -180 <= payload.longitude <= 180:
        raise AppError(422, "That longitude is not usable.")
    photo = MemoryPhoto(
        user_id=user.id,
        travel_space_id=payload.travel_space_id,
        asset_key=payload.asset_key.strip(),
        filename=payload.filename.strip(),
        taken_on=payload.taken_on,
        latitude=payload.latitude,
        longitude=payload.longitude,
        place_label=payload.place_label.strip() if payload.place_label else None,
        caption=payload.caption.strip() if payload.caption else None,
        album=payload.album.strip() if payload.album else None,
    )
    session.add(photo)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise AppError(409, "That photo is already saved on this account.") from None
    session.refresh(photo)
    return photo


def used_bytes(session, user_id: UUID) -> int:
    return int(session.scalar(select(func.coalesce(func.sum(MemoryPhoto.file_size), 0)).where(MemoryPhoto.user_id == user_id)) or 0)


@router.get("/memories/storage")
def storage_usage(user: CurrentUser, session: DbSession) -> dict:
    """How much of the free photo storage the caller's shared originals use."""
    limit = plans.limits(session, user.id).photo_quota_bytes
    used = used_bytes(session, user.id)
    return {"used_bytes": used, "limit_bytes": limit, "remaining_bytes": max(limit - used, 0)}


@router.post("/memories/photos/upload", response_model=PhotoOut, status_code=201)
async def upload_photo(
    user: CurrentUser,
    session: DbSession,
    file: UploadFile = File(...),
    thumb: UploadFile | None = File(None),
    travel_space_id: UUID = Form(...),
    asset_key: str = Form(..., min_length=1, max_length=240),
    filename: str = Form("photo.jpg", max_length=240),
    taken_on: date | None = Form(None),
    latitude: float | None = Form(None),
    longitude: float | None = Form(None),
    place_label: str | None = Form(None, max_length=200),
) -> PhotoOut:
    """Share one photo with the trip. The original is stored exactly as sent."""
    space = require_space(session, travel_space_id, user.id, Role.contributor)
    if latitude is not None and not -90 <= latitude <= 90:
        raise AppError(422, "That latitude is not usable.")
    if longitude is not None and not -180 <= longitude <= 180:
        raise AppError(422, "That longitude is not usable.")
    raw = await file.read()
    photo_files.check_size(raw)
    content_type = photo_files.sniff(raw)
    limit = plans.limits(session, user.id).photo_quota_bytes
    if used_bytes(session, user.id) + len(raw) > limit:
        raise AppError(413, "You have used all of your photo storage. Remove some shared photos or upgrade to add more.")
    sha = photo_files.digest(raw)
    if session.scalar(select(MemoryPhoto.id).where(MemoryPhoto.travel_space_id == space.id, MemoryPhoto.sha256 == sha)):
        raise AppError(409, "That photo is already shared on this trip.")
    row = session.scalar(select(MemoryPhoto).where(MemoryPhoto.user_id == user.id, MemoryPhoto.asset_key == asset_key.strip()))
    if row is not None and row.file_key:
        raise AppError(409, "That photo is already shared.")
    if row is not None and row.travel_space_id != space.id:
        raise AppError(409, "That photo was added to a different trip.")
    thumb_raw = await thumb.read() if thumb is not None else b""
    original_key = photo_files.save_original(space.id, raw, content_type)
    thumb_key = photo_files.save_thumb(space.id, thumb_raw) if thumb_raw else None
    if row is None:
        row = MemoryPhoto(user_id=user.id, travel_space_id=space.id, asset_key=asset_key.strip(), filename=filename.strip() or "photo.jpg")
        session.add(row)
    row.taken_on = row.taken_on or taken_on
    row.latitude = row.latitude if row.latitude is not None else latitude
    row.longitude = row.longitude if row.longitude is not None else longitude
    row.place_label = row.place_label or (place_label.strip() if place_label else None)
    row.file_key, row.thumb_key, row.content_type, row.file_size, row.sha256 = original_key, thumb_key, content_type, len(raw), sha
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        photo_files.delete(original_key, thumb_key)
        raise AppError(409, "That photo is already shared.") from None
    session.refresh(row)
    data = PhotoOut.model_validate(row, from_attributes=True)
    data.has_file, data.uploaded_by, data.mine = True, user.display_name, True
    return data


@router.get("/memories/photos/{photo_id}/file")
def photo_file(photo_id: UUID, user: CurrentUser, session: DbSession, size: str = "original", download: bool = False) -> Response:
    """The shared photo for any trip member. `size=thumb` is the small preview; `original` is byte-identical to the upload."""
    photo = owned(session, MemoryPhoto, photo_id, user.id, Role.viewer)
    key = photo.thumb_key if size == "thumb" and photo.thumb_key else photo.file_key
    if not key:
        raise AppError(404, "This photo was not shared as a file.")
    data = photo_files.read(key)
    is_thumb = key == photo.thumb_key
    headers = {"Cache-Control": "private, max-age=86400"}
    if download and not is_thumb:
        name = (photo.filename or "photo").replace('"', "")
        headers["Content-Disposition"] = f'attachment; filename="{name}"'
    return Response(data, media_type="image/jpeg" if is_thumb else (photo.content_type or "application/octet-stream"), headers=headers)


def remove_photo_files(session, photo: MemoryPhoto) -> None:
    photo_files.delete(photo.file_key, photo.thumb_key)
    session.delete(photo)


@router.delete("/memories/photos/{photo_id}", status_code=204)
def delete_photo(photo_id: UUID, user: CurrentUser, session: DbSession) -> None:
    """The person who shared a photo, or the trip owner, may remove it."""
    photo = owned(session, MemoryPhoto, photo_id, user.id, Role.viewer)
    space = session.get(TravelSpace, photo.travel_space_id)
    if photo.user_id != user.id and role_in_space(session, space, user.id) != Role.owner:
        raise AppError(403, "Only the person who shared a photo, or the trip owner, can remove it.")
    record_audit(session, user.id, "photo", photo.id, "removed", travel_space_id=photo.travel_space_id, summary="Removed a shared photo")
    remove_photo_files(session, photo)
    session.commit()


@router.post("/memories/notes", response_model=JournalOut, status_code=201)
def create_note(payload: JournalIn, user: CurrentUser, session: DbSession) -> JournalNote:
    owned(session, TravelSpace, payload.travel_space_id, user.id)
    note = JournalNote(
        user_id=user.id,
        travel_space_id=payload.travel_space_id,
        on_date=payload.on_date,
        body=payload.body.strip(),
    )
    session.add(note)
    session.commit()
    session.refresh(note)
    return note


@router.delete("/memories/notes/{note_id}", status_code=204)
def delete_note(note_id: UUID, user: CurrentUser, session: DbSession) -> None:
    session.delete(owned(session, JournalNote, note_id, user.id))
    session.commit()
