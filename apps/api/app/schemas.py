import json
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.models.entities import (
    BookingCategory,
    BookingSourceKind,
    BookingStatus,
    ItineraryKind,
    ItineraryStatus,
    SavedPlaceStatus,
    TravelSpaceKind,
    TravelSpaceStatus,
)


class DevLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    display_name: str = Field(min_length=1, max_length=120)


class EmailStartIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class EmailVerifyIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    code: str = Field(min_length=1, max_length=12)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str | None
    contact_email: str | None = None
    display_name: str
    username: str | None = None
    username_visibility: str = "everyone"
    home_base: str | None


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    contact_email: str | None = Field(default=None, max_length=320)
    username: str | None = Field(default=None, max_length=30)
    username_visibility: Literal["everyone", "invited", "nobody"] | None = None
    home_base: str | None = Field(default=None, max_length=160)


MAX_TAGS = 20
MAX_TAG_LENGTH = 40


class PreferenceIn(BaseModel):
    home_currency: str = "USD"
    # Language as a BCP 47 tag: "en", "pt-BR", "zh-Hant".
    locale: str = Field(default="en", pattern=r"^[A-Za-z]{2,3}(-[A-Za-z]{2,4})?$")
    timezone: str = "UTC"
    # True: follow the phone's zone. Sending a different timezone switches this off.
    timezone_auto: bool | None = None
    budget_level: Literal["shoestring", "mid", "comfort", "luxury"] | None = None
    travel_style: str | None = Field(default=None, max_length=64)
    interests: list[str] = Field(default_factory=list)
    food_preferences: list[str] = Field(default_factory=list)
    accommodation_preferences: list[str] = Field(default_factory=list)
    accessibility_notes: str | None = Field(default=None, max_length=1000)
    notifications_enabled: bool = True
    # Quiet hours "HH:MM"; send both as null to turn them off.
    quiet_start: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    quiet_end: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    distance_unit: Literal["km", "mi"] | None = None
    appearance: Literal["light", "dark", "auto"] | None = None
    ai_enabled: bool | None = None
    home_country: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}$")
    residency_country: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}$")
    passport_nationality: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}$")
    trip_type: Literal["holiday", "long_term", "living_abroad", "mixed"] | None = None
    pace: Literal["relaxed", "balanced", "packed"] | None = None
    climate: Literal["warm", "mild", "cold", "any"] | None = None
    available_time: str | None = Field(default=None, max_length=32)
    provider_priority: Literal["home", "destination"] | None = None
    home_city: str | None = Field(default=None, max_length=80)
    nearest_airport: str | None = Field(default=None, pattern=r"^[A-Za-z]{3}$")
    travelling_party: Literal["solo", "couple", "family", "friends"] | None = None
    group_size: int | None = Field(default=None, ge=1, le=20)
    trip_length: Literal["weekend", "week", "two_three_weeks", "month_plus", "open"] | None = None
    date_flexibility: Literal["fixed", "few_days", "flexible_month"] | None = None
    nightly_spend: int | None = Field(default=None, ge=0, le=50_000_000)
    stay_priority: Literal["price", "rating", "closeness"] | None = None
    flight_stops: Literal["direct", "one", "any"] | None = None
    flight_times: list[str] | None = None
    preferred_airlines: list[str] | None = None
    flight_sort: Literal["cheapest", "fastest", "best_match"] | None = None
    preferred_providers: list[str] | None = None
    onboarding_step: int | None = Field(default=None, ge=0, le=40)
    dream_destination: str | None = Field(default=None, max_length=120)
    dream_country: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}$")
    onboarding_done: bool | None = None
    checklist_dismissed: bool | None = None

    @field_validator("nearest_airport")
    @classmethod
    def _iata(cls, value: str | None) -> str | None:
        return value.upper() if value else value

    @field_validator("home_city")
    @classmethod
    def _city(cls, value: str | None) -> str | None:
        return (" ".join(value.split()) or None) if value else value

    @field_validator("dream_destination")
    @classmethod
    def _dream(cls, value: str | None) -> str | None:
        return (" ".join(value.split()) or None) if value else value

    @field_validator("home_country", "residency_country", "passport_nationality", "dream_country")
    @classmethod
    def _upper(cls, value: str | None) -> str | None:
        return value.upper() if value else value

    @field_validator("locale")
    @classmethod
    def _locale(cls, value: str) -> str:
        # Canonical casing: language lower-case, region upper-case, script title-case.
        language, _, rest = value.partition("-")
        if not rest:
            return language.lower()
        return f"{language.lower()}-{rest.upper() if len(rest) == 2 else rest.title()}"

    @field_validator(
        "interests",
        "food_preferences",
        "accommodation_preferences",
        "flight_times",
        "preferred_airlines",
        "preferred_providers",
    )
    @classmethod
    def _tags(cls, values: list[str] | None) -> list[str] | None:
        """Trim, drop blanks and repeats (ignoring case), and cap the list."""
        if values is None:
            return None
        seen: set[str] = set()
        tags: list[str] = []
        for raw in values:
            tag = " ".join(raw.split())
            if not tag:
                continue
            if len(tag) > MAX_TAG_LENGTH:
                raise ValueError(f"Each item must be {MAX_TAG_LENGTH} characters or fewer.")
            if tag.lower() in seen:
                continue
            seen.add(tag.lower())
            tags.append(tag)
        if len(tags) > MAX_TAGS:
            raise ValueError(f"Choose at most {MAX_TAGS} items.")
        return tags

    @field_validator("accessibility_notes", "travel_style")
    @classmethod
    def _blank_is_none(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


# The travel-profile questions the Profile hub counts ("12 of 14 answered").
PROFILE_QUESTIONS = (
    "home_country", "residency_country", "passport_nationality", "trip_type", "pace", "climate",
    "budget_level", "travelling_party", "trip_length", "date_flexibility", "nightly_spend",
    "stay_priority", "flight_stops", "nearest_airport",
)


class PreferenceOut(PreferenceIn):
    model_config = ConfigDict(from_attributes=True)

    # Read back whatever is stored, so a row saved before these checks never breaks the screen.
    locale: str = "en"
    budget_level: str | None = None
    distance_unit: str = "km"
    appearance: str = "auto"

    @computed_field  # type: ignore[prop-decorator]
    @property
    def profile_total(self) -> int:
        return len(PROFILE_QUESTIONS)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def profile_answered(self) -> int:
        return sum(1 for name in PROFILE_QUESTIONS if getattr(self, name, None) not in (None, "", []))

    @computed_field  # type: ignore[prop-decorator]
    @property
    def onboarding_complete(self) -> bool:
        return bool(self.home_country and (self.passport_nationality or self.onboarding_done))


class TripCityIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    nights: int | None = Field(default=None, ge=1, le=365)
    arrive_on: date | None = None
    leave_on: date | None = None


class TripCityPlanIn(BaseModel):
    """The traveller's whole city plan, in visiting order. Replaces every planned city."""

    cities: list[TripCityIn] = Field(default_factory=list, max_length=30)


class TravelSpaceIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    kind: TravelSpaceKind = TravelSpaceKind.holiday
    status: TravelSpaceStatus = TravelSpaceStatus.planning
    start_date: date | None = None
    end_date: date | None = None
    destination_name: str | None = Field(default=None, max_length=160)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    summary: str | None = None
    approx_month: str | None = Field(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    is_group: bool = False
    start_mode: Literal["booked", "planning", "both"] | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    cities: list[TripCityIn] = Field(default_factory=list, max_length=30)


class TripCityPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    nights: int | None = Field(default=None, ge=1, le=365)
    arrive_on: date | None = None
    leave_on: date | None = None
    position: int | None = Field(default=None, ge=0, le=100)


class TripCityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    country_code: str | None
    arrive_on: date | None
    leave_on: date | None
    nights: int | None = None
    position: int
    source: str
    booking_ids: list[str] | None = None


class TripStopOut(BaseModel):
    """A city laid over the trip's days: first night to the day you leave.

    On a trip with no dates yet the cities still come back, in order, with no dates
    and `nights` only when the traveller planned them."""

    name: str
    country_code: str | None = None
    source: str
    city_id: UUID | None = None
    arrive_on: date | None = None
    leave_on: date | None = None
    nights: int | None = None


class TripDayOut(BaseModel):
    """Where the traveller is on one day of the trip, and where they go next."""

    date: date
    city: str | None = None
    country_code: str | None = None
    source: str | None = None
    from_city: str | None = None
    departure: bool = False
    next_city: str | None = None
    next_on: date | None = None
    in_window: bool = True


class TripConflictOut(BaseModel):
    """Nights where a booked stay is in another city than the plan says."""

    planned_city: str
    booked_city: str
    start: date
    end: date
    nights: int
    booking_ids: list[str] = []


class TripConflictIn(BaseModel):
    """The nights (first night to the morning after the last) to move to the booked city."""

    start: date
    end: date


class BookingRefOut(BaseModel):
    id: str
    provider: str
    city: str | None = None


class BookingClashOut(BaseModel):
    """Nights where one person has stays booked in different towns."""

    cities: list[str]
    travellers: list[str] = []
    start: date
    end: date
    nights: int
    booking_ids: list[str] = []
    bookings: list[BookingRefOut] = []


class GapPersonOut(BaseModel):
    user_id: UUID
    name: str


class PeopleGapOut(BaseModel):
    """A stay or ride booked for some of the group and not the others."""

    kind: str
    category: str
    city: str | None = None
    start: date
    end: date
    nights: int = 0
    missing: list[GapPersonOut]
    covered: list[GapPersonOut] = []
    bookings: list[BookingRefOut] = []
    key: str
    you_missing: bool = False
    you_covered: bool = False


class TravelWindowOut(BaseModel):
    arrives_on: date | None = None
    leaves_on: date | None = None


class TripDaysOut(BaseModel):
    days: list[TripDayOut]
    stops: list[TripStopOut]
    conflicts: list[TripConflictOut] = []
    clashes: list[BookingClashOut] = []
    people_gaps: list[PeopleGapOut] = []
    my_window: TravelWindowOut | None = None


class TravelSpacePatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    kind: TravelSpaceKind | None = None
    status: TravelSpaceStatus | None = None
    start_date: date | None = None
    end_date: date | None = None
    destination_name: str | None = Field(default=None, max_length=160)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    summary: str | None = None
    approx_month: str | None = Field(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    is_group: bool | None = None
    start_mode: Literal["booked", "planning", "both"] | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    # Sent after the traveller confirmed "change the dates and clear the itinerary".
    clear_itinerary: bool = False


class MergeIn(BaseModel):
    from_space_id: UUID


class TripPhaseOut(BaseModel):
    """Where a trip is in time, the same for everyone on it."""

    name: Literal["before", "during", "after"]
    starts_on: date | None = None  # day 1: the start date, or the day before when the first leg leaves then
    ends_on: date | None = None
    start_timezone: str = "UTC"  # the first city's zone: the trip starts at midnight there
    end_timezone: str = "UTC"  # the last city's zone: the trip ends at midnight there
    today: date  # the calendar day at the trip right now
    today_timezone: str = "UTC"  # the zone of the city the trip is in today
    day: int | None = None  # "Day 3 of 34", only during the trip
    days: int | None = None


class TravelSpaceOut(BaseModel):
    id: UUID
    title: str
    kind: TravelSpaceKind
    status: TravelSpaceStatus
    start_date: date | None
    end_date: date | None
    destination_name: str | None
    country_code: str | None = None
    summary: str | None
    approx_month: str | None = None
    is_group: bool = False
    start_mode: str | None = None
    currency: str | None = None
    date_mode: str = "open_ended"  # fixed (dates), flexible (a month) or open_ended (neither)
    travellers: int = 1  # members plus unused personal invites; the owner counts
    trip_phase: TripPhaseOut | None = None
    has_cities: bool = False  # at least one city on the route, so the trip can be shared without a destination


class StayIn(BaseModel):
    travel_space_id: UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    accommodation_type: str | None = Field(default=None, max_length=64)
    destination_name: str | None = Field(default=None, max_length=160)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    start_date: date | None = None
    end_date: date | None = None
    notes: str | None = None


class StayOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    travel_space_id: UUID | None
    title: str
    accommodation_type: str | None
    start_date: date | None
    end_date: date | None
    notes: str | None


class JourneyIn(BaseModel):
    travel_space_id: UUID | None = None
    origin_label: str = Field(min_length=1, max_length=200)
    destination_label: str = Field(min_length=1, max_length=200)
    mode: str = Field(default="other", max_length=32)
    depart_on: date | None = None
    arrive_on: date | None = None
    notes: str | None = None


class JourneyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    travel_space_id: UUID | None
    origin_label: str
    destination_label: str
    mode: str
    depart_on: date | None
    arrive_on: date | None
    notes: str | None


class DestinationIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    kind: str = "city"
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    latitude: float | None = None
    longitude: float | None = None


class DestinationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    kind: str
    country_code: str | None
    latitude: float | None
    longitude: float | None


class SavedPlaceIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    category: str = Field(default="place", max_length=64)
    address: str | None = Field(default=None, max_length=300)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    latitude: float | None = None
    longitude: float | None = None
    travel_space_id: UUID | None = None
    status: SavedPlaceStatus = SavedPlaceStatus.saved
    notes: str | None = None
    destination_name: str | None = None


class CoordinatesIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class SavedPlaceStatusIn(BaseModel):
    status: SavedPlaceStatus


class SavedPlaceOut(BaseModel):
    id: UUID
    name: str
    category: str
    address: str | None
    latitude: float | None
    longitude: float | None
    travel_space_id: UUID | None
    status: SavedPlaceStatus
    notes: str | None


class SeatIn(BaseModel):
    """One booked seat. `user_id` is the trip member in it, when known."""

    user_id: UUID | None = None
    name: str | None = Field(default=None, max_length=80)
    seat: str = Field(min_length=1, max_length=12)


class BookingIn(BaseModel):
    travel_space_id: UUID | None = None
    category: BookingCategory
    provider: str = Field(min_length=1, max_length=160)
    confirmation_reference: str | None = Field(default=None, max_length=64)
    status: BookingStatus = BookingStatus.confirmed
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    timezone: str | None = None
    end_timezone: str | None = None
    location_label: str | None = Field(default=None, max_length=240)
    latitude: float | None = None
    longitude: float | None = None
    price_amount: Decimal | None = None
    price_currency: str | None = None
    cancellation_policy: str | None = None
    notes: str | None = None
    details: dict | None = None
    traveller_ids: list[UUID] | None = Field(default=None, max_length=50)
    seats: list[SeatIn] | None = Field(default=None, max_length=50)


class BookingPatch(BaseModel):
    """Partial update: only the fields sent are changed."""

    travel_space_id: UUID | None = None
    category: BookingCategory | None = None
    provider: str | None = Field(default=None, min_length=1, max_length=160)
    confirmation_reference: str | None = Field(default=None, max_length=64)
    status: BookingStatus | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    timezone: str | None = None
    end_timezone: str | None = None
    location_label: str | None = Field(default=None, max_length=240)
    latitude: float | None = None
    longitude: float | None = None
    price_amount: Decimal | None = None
    price_currency: str | None = None
    cancellation_policy: str | None = None
    notes: str | None = None
    details: dict | None = None
    traveller_ids: list[UUID] | None = Field(default=None, max_length=50)
    seats: list[SeatIn] | None = Field(default=None, max_length=50)


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    travel_space_id: UUID | None
    category: BookingCategory
    provider: str
    confirmation_reference: str | None
    status: BookingStatus
    source: BookingSourceKind
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str | None
    end_timezone: str | None = None
    location_label: str | None
    latitude: float | None
    longitude: float | None
    price_amount: Decimal | None
    price_currency: str | None
    cancellation_policy: str | None
    notes: str | None
    details: dict | None
    traveller_ids: list[UUID] | None = None
    seats: list[SeatIn] | None = None


class BookingSourceOut(BaseModel):
    """Where a booking's details came from, with a link back to the original."""

    kind: str
    subject: str
    received_at: datetime | None
    url: str | None


class BookingDetailOut(BookingOut):
    sources: list[BookingSourceOut] = []


class NightOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    date: date
    status: str
    title: str | None = None
    booking_id: UUID | None = None
    stay_id: UUID | None = None
    night_index: int | None = None
    night_count: int | None = None
    city: str | None = None


class GapOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    start: date
    end: date
    nights: int


class MoveOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    date: date
    from_title: str
    to_title: str
    has_transport: bool
    from_city: str | None = None
    to_city: str | None = None


class StayCoverageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    nights: list[NightOut]
    gaps: list[GapOut]
    moves: list[MoveOut] = []
    total_nights: int
    covered_nights: int


class ItineraryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    booking_id: UUID | None = None
    stay_id: UUID | None = None
    journey_id: UUID | None = None
    slot_id: UUID | None = None
    travel_space_id: UUID | None
    kind: ItineraryKind
    status: ItineraryStatus
    title: str
    starts_on: date | None
    ends_on: date | None
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str | None
    end_timezone: str | None = None
    location_label: str | None
    city: str | None = None
    latitude: float | None
    longitude: float | None
    # Set for a pick put on the itinerary directly: the tile (its booking_url opens the provider page).
    listing: dict | None = None


class FocusOut(BaseModel):
    key: str
    label: str
    available: bool


class DashboardOut(BaseModel):
    mode: str
    headline: str
    travel_space: TravelSpaceOut | None
    focus: list[FocusOut]
    today: list[ItineraryOut]
    # Counted facts for the adaptive home (see services/dashboard_situation.py).
    situation: dict = {}
    # A free, credited photo of the place shown on the trip card (services/place_media.py), once stored.
    photo: dict | None = None


class EmailIn(BaseModel):
    external_id: str = Field(min_length=1, max_length=255)
    subject: str = ""
    body: str = ""
    received_at: datetime | None = None


class IngestOut(BaseModel):
    status: str
    classification: str
    booking_id: UUID | None
    detail: str


class GmailAccountOut(BaseModel):
    id: UUID
    email: str | None
    status: str
    last_synced_at: datetime | None


class IntegrationOut(BaseModel):
    provider: str
    status: str
    scopes: list[str]
    last_synced_at: datetime | None
    accounts: list[GmailAccountOut] = []


class ConnectIn(BaseModel):
    return_to: str | None = None


class ConnectOut(BaseModel):
    authorization_url: str


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    kind: str
    title: str
    body: str
    read_at: datetime | None
    created_at: datetime
    travel_space_id: UUID | None = None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def group(self) -> str:
        """Which inbox filter chip it belongs under: votes, bookings, money or other."""
        from app.services.notification_prefs import group_of

        return group_of(self.kind)


class NotificationCountOut(BaseModel):
    unread: int
    marked: int | None = None


class SpaceNotificationSettings(BaseModel):
    suggestions: bool = True
    votes: bool = True
    decisions: bool = True
    not_booked: bool = True
    deadlines: bool = True


class SpaceNotificationSettingsOut(SpaceNotificationSettings):
    # Changes to confirmed bookings go to every member and cannot be switched off.
    booking_changes: bool = True


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    travel_space_id: UUID | None = None
    conversation_id: UUID | None = None


class ActionProposal(BaseModel):
    """A change the companion will write only after the traveller confirms."""

    kind: str
    title: str
    travel_space_id: UUID
    start_date: date | None = None
    end_date: date | None = None
    starts_on: date | None = None
    tiles: list[dict] | None = None  # draft_itinerary: the drafted Discover tiles, written only on "yes"


class PlanIn(BaseModel):
    travel_space_id: UUID
    title: str = Field(min_length=1, max_length=200)
    starts_on: date
    location_label: str | None = Field(default=None, max_length=240)


class ItineraryPatch(BaseModel):
    """Confirm or un-confirm an itinerary item, or change when it happens."""

    confirmed: bool | None = None
    time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    day: date | None = None


class ItineraryAttachIn(BaseModel):
    booking_id: UUID


class ItineraryAddIn(BaseModel):
    """Put something on the itinerary without a decision: a Discover tile, a place found by search, or a typed plan."""

    title: str = Field(min_length=1, max_length=200)
    # Discover tab or listing kind (stay, flight, activity, food, ...); decides the itinerary kind.
    tab: str | None = Field(default=None, max_length=20)
    listing: dict | None = None
    day: date | None = None
    end_day: date | None = None
    time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    city: str | None = Field(default=None, max_length=120)
    location_label: str | None = Field(default=None, max_length=240)
    latitude: float | None = None
    longitude: float | None = None


class ActivityCard(BaseModel):
    """A saved record the reply talks about; the app draws it as a tappable card."""

    id: str | None = None
    source: str
    kind: str
    title: str
    day: str | None = None
    end_day: str | None = None
    time: str | None = None
    place: str | None = None
    status: str | None = None
    detail: str | None = None
    # Discover tab (activity, food, stay, flight) and the listing as Discover shows it: the app opens the
    # Discover detail screen from these. Itinerary cards carry them when the item came from Discover.
    tab: str | None = None
    listing: dict | None = None


class ChatOut(BaseModel):
    conversation_id: UUID
    title: str | None = None
    reply: str
    used_model: bool
    proposal: ActionProposal | None = None
    cards: list[ActivityCard] = []
    follow_ups: list[str] = []


class ForwardSenderOut(BaseModel):
    id: UUID | None
    email: str
    status: str
    source: str
    held: int


class ForwardingOut(BaseModel):
    address: str | None
    available: bool
    senders: list[ForwardSenderOut] = Field(default_factory=list)


class InboundAttachmentIn(BaseModel):
    filename: str = Field(default="", max_length=300)
    content_type: str = Field(default="", max_length=200)
    content_base64: str = Field(default="", max_length=15_000_000)


class InboundMailIn(BaseModel):
    """A mail provider's webhook: either already-parsed fields, or the raw message in `raw`."""

    model_config = ConfigDict(populate_by_name=True)

    to: str = Field(default="", max_length=2000)
    from_: str = Field(default="", alias="from", max_length=500)
    subject: str = Field(default="", max_length=500)
    text: str = Field(default="", max_length=200_000)
    html: str = Field(default="", max_length=500_000)
    message_id: str = Field(default="", max_length=500)
    headers: dict[str, str] = Field(default_factory=dict)
    spf: str | None = Field(default=None, max_length=500)
    dkim: str | None = Field(default=None, max_length=2000)
    dmarc: str | None = Field(default=None, max_length=500)
    raw: str | None = Field(default=None, max_length=20_000_000)
    attachments: list[InboundAttachmentIn] = Field(default_factory=list, max_length=20)


class InboundResultOut(BaseModel):
    status: str
    classification: str | None = None
    booking_id: UUID | None = None
    detail: str
    parts: list[IngestOut] = Field(default_factory=list)


class PromptDismissIn(BaseModel):
    kind: str = Field(pattern="^(gap|move|people)$")
    key: str = Field(min_length=10, max_length=32)


class PushTokenIn(BaseModel):
    token: str = Field(min_length=8, max_length=255)
    platform: str = Field(default="ios", max_length=16)


class ReminderOut(BaseModel):
    kind: str
    title: str
    body: str
    when: date


class ItineraryViewOut(BaseModel):
    view: str
    items: list[ItineraryOut] = Field(default_factory=list)
    days: dict[str, list[ItineraryOut]] | None = None
    located: list[ItineraryOut] | None = None
    unlocated: list[ItineraryOut] | None = None


class SavedListingIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=8, max_length=500)
    category: str = Field(default="accommodation", max_length=64)
    travel_space_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=120)


class SavedListingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    url: str
    category: str
    travel_space_id: UUID | None
    notes: str | None
    city: str | None = None


class ListingOpenOut(BaseModel):
    url: str
    disclosure: str = "This opens the provider. Vyago does not make the booking."


class InventoryOut(BaseModel):
    providers: list[str]
    listings: list[dict]
    cards: list[dict] = []
    # Live providers that failed or timed out in this search (id -> reason), and those asked.
    errors: dict[str, str] = {}
    searched: list[str] = []
    # The search as the server ran it; send it back with a listing saved to a trip so the
    # price can be checked again later.
    query: dict = {}


def reject_large_details(details: dict | None) -> None:
    if details is not None and len(json.dumps(details)) > 20_000:
        from app.core.errors import AppError

        raise AppError(422, "Booking details are too large.")


class PendingBookingOut(BookingOut):
    suggested_space_id: UUID | None = None
    suggested_space_title: str | None = None
    questions: list[str] = []
    # how many people it says it is for, the trip's headcount, and whether another booking is needed
    party_size: int | None = None
    trip_size: int | None = None
    needs_more_bookings: bool = False


class AddToItineraryIn(BaseModel):
    travel_space_id: UUID | None = None
    # who the booking is for; for_everyone attaches every member of the trip it is filed on
    traveller_ids: list[UUID] | None = None
    for_everyone: bool = False


class FiledBookingOut(BaseModel):
    booking_id: UUID
    travel_space_id: UUID
    travel_space_title: str
    created_space: bool
    party_size: int | None = None
    trip_size: int | None = None
    needs_more_bookings: bool = False


class TripSuggestionOut(BaseModel):
    booking_ids: list[UUID]
    destination: str | None
    start_date: date | None
    end_date: date | None
    booking_count: int
    headline: str
    suggested_title: str


class TripSuggestionAcceptIn(BaseModel):
    booking_ids: list[UUID] = Field(min_length=1)
    title: str = Field(min_length=1, max_length=200)
