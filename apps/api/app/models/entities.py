import enum
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.sql import expression
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


def enum_column(enum_cls: type[enum.Enum], length: int = 32):
    return Enum(
        enum_cls,
        native_enum=False,
        length=length,
        values_callable=lambda members: [member.value for member in members],
    )


class TravelSpaceKind(str, enum.Enum):
    holiday = "holiday"
    long_stay = "long_stay"
    relocation = "relocation"
    open_ended = "open_ended"
    business = "business"
    other = "other"


class TravelSpaceStatus(str, enum.Enum):
    planning = "planning"
    upcoming = "upcoming"
    active = "active"
    paused = "paused"
    completed = "completed"
    archived = "archived"


class DestinationKind(str, enum.Enum):
    country = "country"
    region = "region"
    city = "city"
    neighbourhood = "neighbourhood"


class BookingCategory(str, enum.Enum):
    flight = "flight"
    accommodation = "accommodation"
    activity = "activity"
    restaurant = "restaurant"
    car_rental = "car_rental"
    train = "train"
    bus = "bus"
    ferry = "ferry"
    transfer = "transfer"
    cruise = "cruise"
    insurance = "insurance"
    other = "other"


class BookingStatus(str, enum.Enum):
    confirmed = "confirmed"
    modified = "modified"
    cancelled = "cancelled"
    completed = "completed"
    planned = "planned"


class BookingSourceKind(str, enum.Enum):
    manual = "manual"
    gmail = "gmail"
    upload = "upload"
    screenshot = "screenshot"
    forward = "forward"


class ItineraryKind(str, enum.Enum):
    flight = "flight"
    accommodation = "accommodation"
    activity = "activity"
    transport = "transport"
    destination = "destination"
    restaurant = "restaurant"
    reminder = "reminder"
    stay = "stay"
    journey = "journey"


class ItineraryStatus(str, enum.Enum):
    planned = "planned"
    confirmed = "confirmed"
    completed = "completed"


class IntegrationProvider(str, enum.Enum):
    gmail = "gmail"


class IntegrationStatus(str, enum.Enum):
    pending = "pending"
    connected = "connected"
    error = "error"
    disconnected = "disconnected"


class EmailClassification(str, enum.Enum):
    confirmation = "confirmation"
    modification = "modification"
    cancellation = "cancellation"
    needs_review = "needs_review"
    ignored = "ignored"


class SavedPlaceStatus(str, enum.Enum):
    saved = "saved"
    considering = "considering"
    visited = "visited"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # Empty when the sign-in provider shares no address (Apple can do this).
    email: Mapped[str | None] = mapped_column(String(320), unique=True, index=True)
    # Typed by the traveller when the sign-in shares no address, or a hidden one (Apple). Nobody has
    # checked it, so it is only for showing and writing to: never for signing in, linking accounts
    # or trusting forwarded mail.
    contact_email: Mapped[str | None] = mapped_column(String(320))
    display_name: Mapped[str] = mapped_column(String(120))
    # Lower-case handle, unique. Empty until the traveller picks one.
    username: Mapped[str | None] = mapped_column(String(30), unique=True, index=True)
    # Who can look this person up by username: everyone, nobody. Invite links always work.
    username_visibility: Mapped[str] = mapped_column(String(12), default="everyone", server_default="everyone")
    home_base: Mapped[str | None] = mapped_column(String(160))
    supabase_user_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    # Private local part of the forwarding address. Random, so it can be replaced if it leaks.
    forward_token: Mapped[str | None] = mapped_column(String(32), unique=True)
    # Subscription (PRD v4 A11). Set only by the payment webhook; `plan_until` empty means no end date.
    plan: Mapped[str] = mapped_column(String(20), default="free", server_default="free")
    plan_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    plan_source: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    preference: Mapped["UserPreference | None"] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )


class UserPreference(Base):
    __tablename__ = "user_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    home_currency: Mapped[str] = mapped_column(String(3), default="USD")
    locale: Mapped[str] = mapped_column(String(16), default="en")
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    # Follow the phone's zone until the traveller picks one in Profile.
    timezone_auto: Mapped[bool] = mapped_column(default=True, server_default=expression.true())
    budget_level: Mapped[str | None] = mapped_column(String(32))
    travel_style: Mapped[str | None] = mapped_column(String(64))
    interests: Mapped[list] = mapped_column(JSON, default=list)
    food_preferences: Mapped[list] = mapped_column(JSON, default=list)
    accommodation_preferences: Mapped[list] = mapped_column(JSON, default=list)
    accessibility_notes: Mapped[str | None] = mapped_column(Text)
    notifications_enabled: Mapped[bool] = mapped_column(default=True)
    # Pushes inside this window (HH:MM, in the traveller's time zone) wait until it ends.
    quiet_start: Mapped[str | None] = mapped_column(String(5))
    quiet_end: Mapped[str | None] = mapped_column(String(5))
    distance_unit: Mapped[str] = mapped_column(String(2), default="km", server_default="km")
    appearance: Mapped[str] = mapped_column(String(5), default="auto", server_default="auto")
    # Wallet documents are deleted this many days after their expiry date. None keeps them.
    document_retention_days: Mapped[int | None] = mapped_column(default=None)
    # Off: no request on this account is sent to an AI model; the rest of the app is unchanged.
    ai_enabled: Mapped[bool] = mapped_column(default=True, server_default=expression.true())
    # Onboarding profile (PRD v3 C1). Countries are ISO 3166-1 alpha-2.
    home_country: Mapped[str | None] = mapped_column(String(2))
    residency_country: Mapped[str | None] = mapped_column(String(2))
    passport_nationality: Mapped[str | None] = mapped_column(String(2))
    trip_type: Mapped[str | None] = mapped_column(String(16))
    pace: Mapped[str | None] = mapped_column(String(16))
    climate: Mapped[str | None] = mapped_column(String(16))
    available_time: Mapped[str | None] = mapped_column(String(32))
    provider_priority: Mapped[str | None] = mapped_column(String(16))
    # Planning inputs collected by the onboarding flow (PRD v4 section 3.1).
    home_city: Mapped[str | None] = mapped_column(String(80))
    nearest_airport: Mapped[str | None] = mapped_column(String(8))
    travelling_party: Mapped[str | None] = mapped_column(String(16))
    group_size: Mapped[int | None] = mapped_column()
    trip_length: Mapped[str | None] = mapped_column(String(16))
    date_flexibility: Mapped[str | None] = mapped_column(String(16))
    nightly_spend: Mapped[int | None] = mapped_column()
    stay_priority: Mapped[str | None] = mapped_column(String(16))
    flight_stops: Mapped[str | None] = mapped_column(String(16))
    flight_times: Mapped[list | None] = mapped_column(JSON, default=list)
    preferred_airlines: Mapped[list | None] = mapped_column(JSON, default=list)
    flight_sort: Mapped[str | None] = mapped_column(String(16))
    preferred_providers: Mapped[list | None] = mapped_column(JSON, default=list)
    # Last onboarding step reached, so the flow resumes where it stopped.
    onboarding_step: Mapped[int | None] = mapped_column()
    # The dream trip asked in onboarding, and the two flags that close onboarding and its Home checklist.
    dream_destination: Mapped[str | None] = mapped_column(String(120))
    dream_country: Mapped[str | None] = mapped_column(String(2))
    onboarding_done: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false())
    checklist_dismissed: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false())

    user: Mapped[User] = relationship(back_populates="preference")


class Destination(Base):
    __tablename__ = "destinations"
    __table_args__ = (
        UniqueConstraint("name", "country_code", "kind", name="uq_destinations_identity"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    kind: Mapped[DestinationKind] = mapped_column(enum_column(DestinationKind))
    name: Mapped[str] = mapped_column(String(160), index=True)
    country_code: Mapped[str | None] = mapped_column(String(2))
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("destinations.id", ondelete="SET NULL")
    )
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TravelSpace(Base):
    __tablename__ = "travel_spaces"
    __table_args__ = (Index("ix_travel_spaces_user_status", "user_id", "status"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[TravelSpaceKind] = mapped_column(
        enum_column(TravelSpaceKind), default=TravelSpaceKind.holiday
    )
    status: Mapped[TravelSpaceStatus] = mapped_column(
        enum_column(TravelSpaceStatus), default=TravelSpaceStatus.planning
    )
    start_date: Mapped[date | None] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)
    destination_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("destinations.id", ondelete="SET NULL")
    )
    summary: Mapped[str | None] = mapped_column(Text)
    approx_month: Mapped[str | None] = mapped_column(String(7))  # "YYYY-MM" while dates are undecided
    ledger_currency: Mapped[str | None] = mapped_column(String(3))  # legacy: shared costs are now settled per currency
    is_group: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false())
    start_mode: Mapped[str | None] = mapped_column(String(16))  # booked, planning or both: how the trip was started
    currency: Mapped[str | None] = mapped_column(String(3))  # trip currency: default for new shared expenses
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    destination: Mapped[Destination | None] = relationship()


class TripRole(str, enum.Enum):
    owner = "owner"
    editor = "editor"
    contributor = "contributor"
    viewer = "viewer"


class TripMember(Base):
    """A person on a trip. The creator always has an owner row."""

    __tablename__ = "trip_members"
    __table_args__ = (UniqueConstraint("travel_space_id", "user_id", name="uq_trip_member"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    travel_space_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[TripRole] = mapped_column(enum_column(TripRole), default=TripRole.viewer)
    invited_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # The days this person is on the trip, when it is not the whole trip. Empty means the trip's own
    # first or last day. They scope the itinerary and the "who is missing a flight or stay" alerts.
    arrives_on: Mapped[date | None] = mapped_column(Date)
    leaves_on: Mapped[date | None] = mapped_column(Date)


class Stay(Base):
    __tablename__ = "stays"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    accommodation_type: Mapped[str | None] = mapped_column(String(64))
    destination_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("destinations.id", ondelete="SET NULL")
    )
    start_date: Mapped[date | None] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Journey(Base):
    __tablename__ = "journeys"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    origin_label: Mapped[str] = mapped_column(String(200))
    destination_label: Mapped[str] = mapped_column(String(200))
    mode: Mapped[str] = mapped_column(String(32), default="other")
    depart_on: Mapped[date | None] = mapped_column(Date)
    arrive_on: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Location(Base):
    __tablename__ = "locations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    destination_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("destinations.id", ondelete="SET NULL")
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(64), default="place")
    address: Mapped[str | None] = mapped_column(String(300))
    country_code: Mapped[str | None] = mapped_column(String(2))
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SavedPlace(Base):
    __tablename__ = "saved_places"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "location_id", "travel_space_id", name="uq_saved_places_target"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    location_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("locations.id", ondelete="CASCADE")
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL")
    )
    status: Mapped[SavedPlaceStatus] = mapped_column(
        enum_column(SavedPlaceStatus), default=SavedPlaceStatus.saved
    )
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    location: Mapped[Location] = relationship()


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (Index("ix_bookings_user_starts", "user_id", "starts_at"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    category: Mapped[BookingCategory] = mapped_column(enum_column(BookingCategory))
    provider: Mapped[str] = mapped_column(String(160))
    confirmation_reference: Mapped[str | None] = mapped_column(String(64), index=True)
    status: Mapped[BookingStatus] = mapped_column(
        enum_column(BookingStatus), default=BookingStatus.confirmed
    )
    source: Mapped[BookingSourceKind] = mapped_column(
        enum_column(BookingSourceKind), default=BookingSourceKind.manual
    )
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # IANA zone where the booking starts (departure airport, hotel) and ends (arrival).
    timezone: Mapped[str | None] = mapped_column(String(64))
    end_timezone: Mapped[str | None] = mapped_column(String(64))
    location_label: Mapped[str | None] = mapped_column(String(240))
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    price_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_currency: Mapped[str | None] = mapped_column(String(3))
    cancellation_policy: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    details: Mapped[dict | None] = mapped_column(JSON)
    # Trip members this booking is for, as user id strings. Empty means just the
    # person who added it (see `travellers`).
    traveller_ids: Mapped[list | None] = mapped_column(JSON)
    # Booked seats: [{"user_id": str | None, "name": str | None, "seat": "14C"}].
    seats: Mapped[list | None] = mapped_column(JSON)
    source_channel: Mapped[str | None] = mapped_column(String(32))
    sender_domain: Mapped[str | None] = mapped_column(String(255))
    booking_url: Mapped[str | None] = mapped_column(String(500))
    dedup_key: Mapped[str | None] = mapped_column(String(64), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    @property
    def travellers(self) -> set[uuid.UUID]:
        """Who the booking is for: the chosen members, or whoever added it."""
        chosen = set()
        for value in self.traveller_ids or []:
            try:
                chosen.add(uuid.UUID(str(value)))
            except ValueError:
                continue
        return chosen or {self.user_id}

    @property
    def start_day(self) -> date | None:
        """Calendar day the booking starts, at the place it starts."""
        from app.services.timezones import local_date

        return local_date(self.starts_at, self.timezone)

    @property
    def end_day(self) -> date | None:
        """Calendar day the booking ends, at the place it ends."""
        from app.services.timezones import local_date

        return local_date(self.ends_at, self.end_timezone or self.timezone)


class EmailRecord(Base):
    """Processing record for an inbound message. Body text is not retained."""

    __tablename__ = "emails"
    __table_args__ = (UniqueConstraint("user_id", "external_id", name="uq_emails_user_external"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    integration_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("integrations.id", ondelete="SET NULL")
    )
    external_id: Mapped[str] = mapped_column(String(255))
    subject: Mapped[str] = mapped_column(String(500), default="")
    classification: Mapped[EmailClassification] = mapped_column(enum_column(EmailClassification))
    booking_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("bookings.id", ondelete="SET NULL")
    )
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    processed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Integration(Base):
    __tablename__ = "integrations"
    __table_args__ = (
        # One row per connected account, so a person can link several Gmail inboxes.
        UniqueConstraint(
            "user_id", "provider", "external_account", name="uq_integrations_user_provider_account"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    provider: Mapped[IntegrationProvider] = mapped_column(enum_column(IntegrationProvider))
    status: Mapped[IntegrationStatus] = mapped_column(
        enum_column(IntegrationStatus), default=IntegrationStatus.pending
    )
    scopes: Mapped[list] = mapped_column(JSON, default=list)
    token_ciphertext: Mapped[str | None] = mapped_column(Text)
    external_account: Mapped[str | None] = mapped_column(String(320))
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ItineraryItem(Base):
    __tablename__ = "itinerary_items"
    __table_args__ = (Index("ix_itinerary_user_starts", "user_id", "starts_on"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    booking_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("bookings.id", ondelete="CASCADE"), unique=True
    )
    stay_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("stays.id", ondelete="CASCADE"), unique=True
    )
    journey_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("journeys.id", ondelete="CASCADE"), unique=True
    )
    # Set when an accepted decision (a Discover tile) put this item on the day.
    slot_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("slots.id", ondelete="SET NULL"), index=True
    )
    kind: Mapped[ItineraryKind] = mapped_column(enum_column(ItineraryKind))
    status: Mapped[ItineraryStatus] = mapped_column(enum_column(ItineraryStatus))
    title: Mapped[str] = mapped_column(String(240))
    starts_on: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    timezone: Mapped[str | None] = mapped_column(String(64))
    end_timezone: Mapped[str | None] = mapped_column(String(64))
    location_label: Mapped[str | None] = mapped_column(String(240))
    city: Mapped[str | None] = mapped_column(String(120))  # the town this item happens in, for grouping by city
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    # A pick put straight on the itinerary (no decision): the tile as Discover showed it, so the app can open
    # its provider page. `added_by_id` is who put it there.
    listing: Mapped[dict | None] = mapped_column(JSON)
    added_by_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TripCity(Base):
    """A city the trip stays in, in visiting order.

    Rows with source "booking" are rebuilt from the trip's bookings; "manual" rows
    are the traveller's plan (from the new-trip wizard, the city editor or the AI
    planner) and are never touched by the rebuild. A planned city lasts `nights`
    nights; `services/trip_cities.day_plan` lays the cities over the trip's days so
    every day knows which city the traveller is in.
    """

    __tablename__ = "trip_cities"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    travel_space_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    country_code: Mapped[str | None] = mapped_column(String(2))
    arrive_on: Mapped[date | None] = mapped_column(Date)
    leave_on: Mapped[date | None] = mapped_column(Date)
    nights: Mapped[int | None] = mapped_column(Integer)
    position: Mapped[int] = mapped_column(default=0)
    source: Mapped[str] = mapped_column(String(16), default="manual")
    booking_ids: Mapped[list | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SavedListing(Base):
    """A link the user saved. It is not a booking and stores no verified price."""

    __tablename__ = "saved_listings"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(64), default="accommodation")
    url: Mapped[str] = mapped_column(String(500))
    notes: Mapped[str | None] = mapped_column(Text)
    # The city it was saved for ("Goa"), so Discover shows it only with that trip and city.
    city: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ListingClick(Base):
    __tablename__ = "listing_clicks"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    saved_listing_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("saved_listings.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PushToken(Base):
    __tablename__ = "push_tokens"
    __table_args__ = (UniqueConstraint("user_id", "token", name="uq_push_token"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token: Mapped[str] = mapped_column(String(255))
    platform: Mapped[str] = mapped_column(String(16), default="ios")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PromptDismissal(Base):
    """A gap or move prompt the traveller marked as sorted, without deleting bookings."""

    __tablename__ = "prompt_dismissals"
    __table_args__ = (
        UniqueConstraint("user_id", "travel_space_id", "kind", "prompt_key", name="uq_prompt_dismissal"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(16))
    prompt_key: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(64))
    # The trip this is about, when there is one (drives the per-trip filter and settings).
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # When set, a push for this notification is still owed at that time (the nightly
    # sync saves its summary for the morning). Cleared once the push is sent.
    push_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class SpaceNotificationPref(Base):
    """What one member wants to hear about on one trip (J4). Booking changes are never optional."""

    __tablename__ = "space_notification_prefs"
    __table_args__ = (UniqueConstraint("user_id", "travel_space_id", name="uq_space_notification_pref"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    travel_space_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    suggestions: Mapped[bool] = mapped_column(default=True, server_default=expression.true())
    votes: Mapped[bool] = mapped_column(default=True, server_default=expression.true())
    decisions: Mapped[bool] = mapped_column(default=True, server_default=expression.true())
    not_booked: Mapped[bool] = mapped_column(default=True, server_default=expression.true())
    deadlines: Mapped[bool] = mapped_column(default=True, server_default=expression.true())


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    # The chat's name in the history list: the first question, shortened.
    title: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Set when the trip changed under the chat (new dates cleared the plan): the chat stays readable,
    # but a new question starts a fresh chat so old answers never feed the model.
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_reason: Mapped[str | None] = mapped_column(String(40))


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    # What the app draws under an assistant reply: activity cards and any proposal, so history reopens as it was.
    payload: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AiUsage(Base):
    __tablename__ = "ai_usages"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    model: Mapped[str] = mapped_column(String(80))
    prompt_tokens: Mapped[int] = mapped_column(default=0)
    completion_tokens: Mapped[int] = mapped_column(default=0)
    task: Mapped[str] = mapped_column(String(40), default="companion")
    status: Mapped[str] = mapped_column(String(16), default="ok")  # ok or error
    cost_micro_usd: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    """Who changed what. Rows outlive the thing they describe, so entity_id has no foreign key."""

    __tablename__ = "audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, index=True)
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    action: Mapped[str] = mapped_column(String(48))
    summary: Mapped[str] = mapped_column(String(300), default="")
    changes: Mapped[dict | None] = mapped_column(JSON)
    # Set in Python: SQLite's now() has one-second resolution, which would scramble the order.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now(), index=True
    )


class SlotKind(str, enum.Enum):
    stay = "stay"
    transport = "transport"
    activity = "activity"
    restaurant = "restaurant"
    other = "other"


class SlotStatus(str, enum.Enum):
    open = "open"  # shown as "Suggested"
    decided = "decided"  # decided, not booked
    booked = "booked"
    declined = "declined"  # the group said no


class TripInvite(Base):
    """A link that adds someone to the trip as a viewer; the owner sets their role once they join.

    A personal link (single_use) names who it is for and stops working once one person has used it.
    An open link can be used by anyone until it expires or is withdrawn."""

    __tablename__ = "trip_invites"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    travel_space_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    role: Mapped[TripRole] = mapped_column(enum_column(TripRole), default=TripRole.viewer)
    invitee_name: Mapped[str | None] = mapped_column(String(80))
    single_use: Mapped[bool] = mapped_column(Boolean, default=True, server_default=expression.true())
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    used_by_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class Slot(Base):
    """A decision the group has to make: where to stay, how to get there, what to do on a day."""

    __tablename__ = "slots"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    travel_space_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(160))
    kind: Mapped[SlotKind] = mapped_column(enum_column(SlotKind), default=SlotKind.other)
    day: Mapped[date | None] = mapped_column(Date)
    # A stay's check-out day, and an activity or meal's start time ("HH:MM"). Both go on the itinerary.
    end_day: Mapped[date | None] = mapped_column(Date)
    time: Mapped[str | None] = mapped_column(String(5))
    # The trip city it happens in (a flight: where it leaves from, with `to_city` where it lands).
    city: Mapped[str | None] = mapped_column(String(120))
    to_city: Mapped[str | None] = mapped_column(String(120))
    deadline: Mapped[date | None] = mapped_column(Date)
    status: Mapped[SlotStatus] = mapped_column(enum_column(SlotStatus), default=SlotStatus.open)
    decided_option_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    booking_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("bookings.id", ondelete="SET NULL")
    )
    # A decision is one Discover tile: the suggester's message, the listing as it was shown
    # (so anyone can open the same detail page), and who made it: "member" or "assistant".
    note: Mapped[str | None] = mapped_column(Text)
    listing: Mapped[dict | None] = mapped_column(JSON)
    source: Mapped[str | None] = mapped_column(String(20))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class SlotOption(Base):
    __tablename__ = "slot_options"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    slot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("slots.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(160))
    notes: Mapped[str | None] = mapped_column(Text)
    estimated_cost: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    currency: Mapped[str | None] = mapped_column(String(3))
    provider: Mapped[str | None] = mapped_column(String(64))
    url: Mapped[str | None] = mapped_column(String(1000))
    price_observed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # What the traveller noted about the listing; None means not known.
    free_cancellation: Mapped[bool | None] = mapped_column(Boolean)
    breakfast_included: Mapped[bool | None] = mapped_column(Boolean)
    rating: Mapped[Decimal | None] = mapped_column(Numeric(3, 1))
    # Live price tracking (PRD v4 6.4): set when the option came from a live provider listing.
    # The price watch looks the listing up again with listing_query and records the change.
    provider_id: Mapped[str | None] = mapped_column(String(64))
    external_id: Mapped[str | None] = mapped_column(String(255))
    listing_query: Mapped[dict | None] = mapped_column(JSON)
    details: Mapped[dict | None] = mapped_column(JSON)
    price_previous: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # "available", "unavailable" or "unverified"; None for options typed in by hand.
    availability: Mapped[str | None] = mapped_column(String(16))
    # Return loop: who last followed the provider link, when, and whether they said "not yet".
    opened_by_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    prompt_dismissed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    suggested_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class SlotVote(Base):
    """One vote per person per slot; changing it moves the vote to another option."""

    __tablename__ = "slot_votes"
    __table_args__ = (UniqueConstraint("slot_id", "user_id", name="uq_slot_vote"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    slot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("slots.id", ondelete="CASCADE"), index=True
    )
    option_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("slot_options.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class BookingReview(Base):
    """A cancellation or change found in email, waiting for the traveller to accept or ignore it.

    Gmail sync never removes or rewrites a booking by itself: it proposes, and the booking's
    owner (or the trip owner) decides.
    """

    __tablename__ = "booking_reviews"
    __table_args__ = (
        UniqueConstraint("user_id", "email_external_id", name="uq_booking_review_email"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )  # whose inbox the email came from
    booking_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("bookings.id", ondelete="SET NULL"), index=True
    )
    travel_space_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("travel_spaces.id", ondelete="SET NULL"), index=True
    )
    email_external_id: Mapped[str] = mapped_column(String(255))
    email_subject: Mapped[str] = mapped_column(String(500), default="")
    provider: Mapped[str] = mapped_column(String(160), default="")
    kind: Mapped[str] = mapped_column(String(16))  # cancellation | modification
    match: Mapped[str] = mapped_column(String(16))  # strong | weak | none | picked
    proposed: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)  # open | applied | kept
    decided_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class ForwardSender(Base):
    """An address allowed (or refused) to forward mail into someone's account.

    The sign-in address and linked Gmail inboxes are trusted without a row. Mail from
    any other address waits here, with its text held, until the owner says it is theirs.
    Held text is cleared on that decision, or after a week.
    """

    __tablename__ = "forward_senders"
    __table_args__ = (UniqueConstraint("user_id", "email", name="uq_forward_sender_email"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    email: Mapped[str] = mapped_column(String(320))
    # pending | verified | blocked
    status: Mapped[str] = mapped_column(String(16), default="pending")
    held: Mapped[list | None] = mapped_column(JSON)
    held_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )


class OnboardingEvent(Base):
    """One step of the first-run flow reached, skipped or finished: shows where people drop off."""

    __tablename__ = "onboarding_events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    step: Mapped[str] = mapped_column(String(32))
    action: Mapped[str] = mapped_column(String(16))  # reached, skipped or finished
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
