import hashlib
import uuid
from datetime import date, datetime
from uuid import UUID

from fastapi import APIRouter, File, Form, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.api.ownership import owned
from app.api.permissions import Role, require_space, role_in_space
from app.core.errors import AppError
from app.memory_schemas import JournalIn, JournalOut, PhotoIn, PhotoOut
from app.models import User
from app.models.entities import ItineraryItem, TravelSpace, TripMember
from app.models.memories import JournalNote, MemoryPhoto
from app.services import moments as moment_service
from app.services import object_store, photo_files, plans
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
        taken_on=payload.taken_on or (payload.captured_at.date() if payload.captured_at else None),
        captured_at=payload.captured_at,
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
    captured_at: datetime | None = Form(None),
) -> PhotoOut:
    """Share one photo with the trip. The original is stored exactly as sent."""
    space = require_space(session, travel_space_id, user.id, Role.contributor)
    if latitude is not None and not -90 <= latitude <= 90:
        raise AppError(422, "That latitude is not usable.")
    if longitude is not None and not -180 <= longitude <= 180:
        raise AppError(422, "That longitude is not usable.")
    raw = await file.read()
    photo_files.check_size(raw, plans.max_video_bytes(session, user, space.id))
    content_type = photo_files.sniff(raw)
    limit = plans.limits(session, user.id).photo_quota_bytes
    if used_bytes(session, user.id) + len(raw) > limit:
        # Over the personal quota: an active Trip Pass gives the trip its own pool that anyone on it can use.
        trip_pass = plans.active_pass(session, space.id)
        if trip_pass is None or plans.space_photo_bytes(session, space.id) + len(raw) > trip_pass.storage_bytes:
            raise AppError(413, "You have used all of your photo storage. Remove some shared photos or upgrade to add more.", "storage_full")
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
    row.taken_on = row.taken_on or taken_on or (captured_at.date() if captured_at else None)
    row.captured_at = row.captured_at or captured_at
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


class UploadUrlIn(BaseModel):
    travel_space_id: UUID
    asset_key: str = Field(min_length=1, max_length=240)
    filename: str = Field("photo.jpg", max_length=240)
    size: int = Field(gt=0)
    content_type: str = Field("application/octet-stream", max_length=60)
    with_thumb: bool = True


class UploadCompleteIn(BaseModel):
    travel_space_id: UUID
    asset_key: str = Field(min_length=1, max_length=240)
    filename: str = Field("photo.jpg", max_length=240)
    key: str = Field(max_length=200)
    thumb_key: str | None = Field(None, max_length=200)
    taken_on: date | None = None
    latitude: float | None = None
    longitude: float | None = None
    place_label: str | None = Field(None, max_length=200)
    captured_at: datetime | None = None


def _check_room(session, user, space, size: int) -> None:
    """Personal quota first; an active Trip Pass pool takes the overflow."""
    limit = plans.limits(session, user.id).photo_quota_bytes
    if used_bytes(session, user.id) + size > limit:
        trip_pass = plans.active_pass(session, space.id)
        if trip_pass is None or plans.space_photo_bytes(session, space.id) + size > trip_pass.storage_bytes:
            raise AppError(413, "You have used all of your photo storage. Remove some shared photos or upgrade to add more.", "storage_full")


@router.post("/memories/photos/upload-url")
def photo_upload_url(body: UploadUrlIn, user: CurrentUser, session: DbSession) -> dict:
    """A short-lived link to send a big file (a video) straight to storage, bypassing the API.
    Follow with POST /memories/photos/complete. 501 when direct storage is not set up: use /upload instead."""
    space = require_space(session, body.travel_space_id, user.id, Role.contributor)
    if not object_store.enabled():
        raise AppError(501, "Direct upload is not available. Use the regular upload.")
    limit = plans.max_video_bytes(session, user, space.id, direct=True)
    if body.size > limit:
        raise AppError(413, f"Videos can be up to {limit // (1024 * 1024)} MB on your plan.", "video_too_large")
    _check_room(session, user, space, body.size)
    kind = body.content_type if body.content_type in ("video/mp4", "video/quicktime") else "application/octet-stream"
    ext = ".mov" if kind == "video/quicktime" else ".mp4"
    prefix = f"photos/{space.id.hex}/{user.id.hex}/"
    key = f"{prefix}{uuid.uuid4().hex}{ext}"
    out = {"key": key, "upload_url": object_store.upload_url(key, kind), "content_type": kind}
    if body.with_thumb:
        out["thumb_key"] = f"{prefix}t-{uuid.uuid4().hex}.jpg"
        out["thumb_upload_url"] = object_store.upload_url(out["thumb_key"], "image/jpeg")
    return out


@router.post("/memories/photos/complete", response_model=PhotoOut, status_code=201)
def photo_upload_complete(body: UploadCompleteIn, user: CurrentUser, session: DbSession) -> PhotoOut:
    """Record a file that was uploaded straight to storage, after checking what actually arrived."""
    space = require_space(session, body.travel_space_id, user.id, Role.contributor)
    if not object_store.enabled():
        raise AppError(501, "Direct upload is not available. Use the regular upload.")
    prefix = f"photos/{space.id.hex}/{user.id.hex}/"
    if not body.key.startswith(prefix) or (body.thumb_key and not body.thumb_key.startswith(prefix)):
        raise AppError(422, "That upload does not belong to this trip.")
    info = object_store.head(body.key)
    if info is None:
        raise AppError(422, "The file did not finish uploading. Try again.")
    try:
        content_type = photo_files.sniff(object_store.first_bytes(body.key, 64))
        if info["size"] > plans.max_video_bytes(session, user, space.id, direct=True) if photo_files.is_video(content_type) else info["size"] > get_settings().photo_max_bytes:
            raise AppError(413, "That file is larger than your plan allows.", "video_too_large")
        _check_room(session, user, space, info["size"])
        # Large files are not read back to hash them: the storage ETag plus size identifies the same upload.
        sha = hashlib.sha256(f"r2:{info['etag']}:{info['size']}".encode()).hexdigest()
        if session.scalar(select(MemoryPhoto.id).where(MemoryPhoto.travel_space_id == space.id, MemoryPhoto.sha256 == sha)):
            raise AppError(409, "That photo is already shared on this trip.")
        row = session.scalar(select(MemoryPhoto).where(MemoryPhoto.user_id == user.id, MemoryPhoto.asset_key == body.asset_key.strip()))
        if row is not None and row.file_key:
            raise AppError(409, "That photo is already shared.")
        if row is not None and row.travel_space_id != space.id:
            raise AppError(409, "That photo was added to a different trip.")
    except AppError:
        # A retried "complete" for a file that is already recorded must not remove it.
        if session.scalar(select(MemoryPhoto.id).where(MemoryPhoto.file_key == body.key)) is None:
            photo_files.delete(body.key, body.thumb_key)
        raise
    thumb_key = body.thumb_key if body.thumb_key and object_store.head(body.thumb_key) else None
    if row is None:
        row = MemoryPhoto(user_id=user.id, travel_space_id=space.id, asset_key=body.asset_key.strip(), filename=body.filename.strip() or "video.mp4")
        session.add(row)
    row.taken_on = row.taken_on or body.taken_on or (body.captured_at.date() if body.captured_at else None)
    row.captured_at = row.captured_at or body.captured_at
    row.latitude = row.latitude if row.latitude is not None else body.latitude
    row.longitude = row.longitude if row.longitude is not None else body.longitude
    row.place_label = row.place_label or (body.place_label.strip() if body.place_label else None)
    row.file_key, row.thumb_key, row.content_type, row.file_size, row.sha256 = body.key, thumb_key, content_type, info["size"], sha
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        photo_files.delete(body.key, thumb_key)
        raise AppError(409, "That photo is already shared.") from None
    session.refresh(row)
    data = PhotoOut.model_validate(row, from_attributes=True)
    data.has_file, data.uploaded_by, data.mine = True, user.display_name, True
    return data


@router.get("/memories/photos/{photo_id}/url")
def photo_file_url(photo_id: UUID, user: CurrentUser, session: DbSession, size: str = "original", download: bool = False) -> dict:
    """A short-lived signed link to fetch the file straight from storage (no egress cost, any size).
    404 when the file is not in direct storage yet; use /file instead."""
    photo = owned(session, MemoryPhoto, photo_id, user.id, Role.viewer)
    key = photo.thumb_key if size == "thumb" and photo.thumb_key else photo.file_key
    if not key:
        raise AppError(404, "This photo was not shared as a file.")
    if not object_store.enabled() or object_store.head(key) is None:
        raise AppError(404, "Use the regular download for this file.")
    is_thumb = key == photo.thumb_key
    url = object_store.download_url(
        key,
        None if is_thumb else photo.filename,
        "image/jpeg" if is_thumb else photo.content_type,
        attachment=download and not is_thumb,
    )
    return {"url": url, "expires_in": get_settings().r2_download_url_seconds}


def _trip_moments(session, space: TravelSpace, person_id: UUID | None) -> list[dict]:
    query = select(MemoryPhoto).where(MemoryPhoto.travel_space_id == space.id)
    if person_id is not None:
        query = query.where(MemoryPhoto.user_id == person_id)
    photos = list(session.scalars(query).all())
    names = dict(session.execute(select(User.id, User.display_name).where(User.id.in_({p.user_id for p in photos}))).all()) if photos else {}
    items = list(session.scalars(select(ItineraryItem).where(ItineraryItem.travel_space_id == space.id)).all())
    return moment_service.build_moments(photos, names, items, getattr(space, "start_date", None))


@router.get("/memories/moments")
def trip_moments(user: CurrentUser, session: DbSession, travel_space_id: UUID, person_id: UUID | None = None) -> dict:
    """The trip as moments (a dinner, a sunrise hike), in order. `person_id` shows one person's point of view."""
    space = require_space(session, travel_space_id, user.id, Role.viewer)
    return {"moments": _trip_moments(session, space, person_id), "person_id": str(person_id) if person_id else None}


@router.get("/memories/film")
def trip_film(user: CurrentUser, session: DbSession, travel_space_id: UUID, person_id: UUID | None = None) -> dict:
    """The trip film storyboard. Free gets a short teaser with a watermark; a Trip Pass on the trip, Memory
    Keeper or Premium gets the full film and each person's own cut."""
    space = require_space(session, travel_space_id, user.id, Role.viewer)
    full = plans.full_memories(session, space.id, user)
    if person_id is not None and not full:
        raise AppError(402, "A person's own cut of the trip film needs a Trip Pass, Memory Keeper or Premium.", "film_locked")
    if person_id is not None and not session.scalar(select(TripMember.id).where(TripMember.travel_space_id == space.id, TripMember.user_id == person_id)) and person_id != space.user_id:
        raise AppError(404, "That person is not on this trip.")
    person = session.scalar(select(User.display_name).where(User.id == person_id)) if person_id else None
    film = moment_service.build_film(_trip_moments(session, space, person_id), space.title, full, get_settings().film_teaser_clips, person)
    film["unlocked"] = full
    if not full:
        film["upgrade"] = "Get a Trip Pass for this trip, or Memory Keeper, for the full film and everyone's own cut."
    film["rendered"] = False
    return film


@router.get("/memories/trip-storage")
def trip_storage(user: CurrentUser, session: DbSession, travel_space_id: UUID) -> dict:
    """The trip's own storage pool: present while a Trip Pass is active, shared by everyone on the trip."""
    space = require_space(session, travel_space_id, user.id, Role.viewer)
    trip_pass = plans.active_pass(session, space.id)
    used = plans.space_photo_bytes(session, space.id)
    return {
        "trip_used_bytes": used,
        "trip_pass": None if trip_pass is None else {
            "tier": trip_pass.tier, "storage_bytes": trip_pass.storage_bytes,
            "expires_at": trip_pass.expires_at.isoformat(), "remaining_bytes": max(trip_pass.storage_bytes - used, 0),
        },
        "your_limit_bytes": plans.limits(session, user.id).photo_quota_bytes,
        "your_used_bytes": used_bytes(session, user.id),
        "max_video_bytes": plans.max_video_bytes(session, user, space.id),
        "download_until": closes.isoformat() if (closes := plans.grace_ends(session, space.id)) else None,
    }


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
