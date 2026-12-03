"""Account export and deletion (PRD 7.1: account export and deletion; App Store 5.1.1(v))."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.models.entities import (
    Booking,
    Conversation,
    ConversationMessage,
    EmailRecord,
    Integration,
    ItineraryItem,
    Journey,
    Location,
    Notification,
    SavedPlace,
    Stay,
    TravelSpace,
    User,
    UserPreference,
)
from app.models.living import Expense, LocalEvent, LocalService, MonthlyBudget, NeighbourhoodNote, RecurringCost, VisaLog, VisaSpan
from app.models.memories import JournalNote, MemoryPhoto
from app.models.tools import PackingItem, TripBudget
from app.models.wallet import EmergencyContact, TravelDocument
from app.services import doc_crypto
from app.services import document_files, photo_files
from app.services.gmail import revoke_google_access

# Never leave the server, even in the user's own export.
_PRIVATE_COLUMNS = {"token_ciphertext", "supabase_user_id", "file_key"}


def _plain(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, (uuid.UUID, Decimal)):
        return str(value)
    if hasattr(value, "value"):  # enums
        return value.value
    return value


def _row(record) -> dict:
    return {
        column.key: _plain(getattr(record, column.key))
        for column in inspect(record).mapper.column_attrs
        if column.key not in _PRIVATE_COLUMNS
    }


def _document_row(doc: TravelDocument) -> dict:
    """The export carries the readable number, never the stored ciphertext."""
    row = _row(doc)
    row.pop("reference_enc", None)
    row["reference"] = doc_crypto.decrypt_text(doc.user_id, doc.reference_enc) if doc.reference_enc else doc.reference
    return row


def export_account(session: Session, user: User) -> dict:
    def rows(model) -> list[dict]:
        return [_row(r) for r in session.scalars(select(model).where(model.user_id == user.id)).all()]

    places = session.scalars(select(SavedPlace).where(SavedPlace.user_id == user.id)).all()
    location_ids = [place.location_id for place in places]
    locations = (
        session.scalars(select(Location).where(Location.id.in_(location_ids))).all() if location_ids else []
    )
    conversations = session.scalars(select(Conversation).where(Conversation.user_id == user.id)).all()
    conversation_ids = [c.id for c in conversations]
    messages = (
        session.scalars(
            select(ConversationMessage).where(ConversationMessage.conversation_id.in_(conversation_ids))
        ).all()
        if conversation_ids
        else []
    )
    preference = session.get(UserPreference, user.id)
    return {
        "exported_at": datetime.now().isoformat(),
        "format": "travel-os-export/1",
        "user": _row(user),
        "preferences": _row(preference) if preference else None,
        "travel_spaces": rows(TravelSpace),
        "stays": rows(Stay),
        "journeys": rows(Journey),
        "bookings": rows(Booking),
        "itinerary_items": rows(ItineraryItem),
        "saved_places": [_row(p) for p in places],
        "locations": [_row(location) for location in locations],
        "imported_emails": rows(EmailRecord),
        "integrations": rows(Integration),
        "notifications": rows(Notification),
        "expenses": rows(Expense),
        "recurring_costs": rows(RecurringCost),
        "monthly_budgets": rows(MonthlyBudget),
        "local_services": rows(LocalService),
        "neighbourhood_notes": rows(NeighbourhoodNote),
        "local_events": rows(LocalEvent),
        "visa_logs": rows(VisaLog),
        "visa_spans": rows(VisaSpan),
        "memory_photos": rows(MemoryPhoto),
        "journal_notes": rows(JournalNote),
        "travel_documents": [_document_row(d) for d in session.scalars(select(TravelDocument).where(TravelDocument.user_id == user.id)).all()],
        "emergency_contacts": rows(EmergencyContact),
        "packing_items": rows(PackingItem),
        "trip_budgets": rows(TripBudget),
        "conversations": [_row(c) for c in conversations],
        "conversation_messages": [_row(m) for m in messages],
    }


def delete_account(session: Session, user: User) -> None:
    """Revoke Gmail access, then delete the user; everything they own cascades."""
    for integration in session.scalars(select(Integration).where(Integration.user_id == user.id)).all():
        revoke_google_access(integration.token_ciphertext)
    # Locations the user created for their own saved places are private to them.
    owned_locations = session.scalars(
        select(Location).where(Location.created_by_user_id == user.id)
    ).all()
    user_id = user.id
    # Shared photo files: the user's own, and everyone's in trips the user owns (those trips go with the account).
    photo_keys = [
        key
        for row in session.execute(
            select(MemoryPhoto.file_key, MemoryPhoto.thumb_key)
            .outerjoin(TravelSpace, TravelSpace.id == MemoryPhoto.travel_space_id)
            .where((MemoryPhoto.user_id == user_id) | (TravelSpace.user_id == user_id))
        ).all()
        for key in row
        if key
    ]
    session.delete(user)
    session.flush()
    for location in owned_locations:
        session.delete(location)
    session.commit()
    document_files.delete_all(user_id)
    photo_files.delete(*photo_keys)
