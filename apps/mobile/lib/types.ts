export type User = {
  id: string;
  /** Empty when the person signed in with Apple without sharing an address. */
  email: string | null;
  /** An address they typed in themselves. Not checked; undefined on servers that cannot store it. */
  contact_email?: string | null;
  display_name: string;
  username?: string | null;
  username_visibility?: 'everyone' | 'invited' | 'nobody';
  home_base: string | null;
};

export type Preferences = {
  home_currency: string;
  locale: string;
  timezone: string;
  timezone_auto?: boolean | null;
  budget_level: string | null;
  travel_style: string | null;
  interests: string[];
  food_preferences: string[];
  accommodation_preferences: string[];
  accessibility_notes: string | null;
  notifications_enabled: boolean;
  ai_enabled?: boolean;
  quiet_start?: string | null;
  quiet_end?: string | null;
  distance_unit?: 'km' | 'mi';
  appearance?: 'light' | 'dark' | 'auto';
  profile_answered?: number;
  profile_total?: number;
  home_country?: string | null;
  residency_country?: string | null;
  passport_nationality?: string | null;
  trip_type?: 'holiday' | 'long_term' | 'living_abroad' | 'mixed' | null;
  pace?: 'relaxed' | 'balanced' | 'packed' | null;
  climate?: 'warm' | 'mild' | 'cold' | 'any' | null;
  available_time?: string | null;
  provider_priority?: 'home' | 'destination' | null;
  onboarding_complete?: boolean;
  home_city?: string | null;
  nearest_airport?: string | null;
  travelling_party?: 'solo' | 'couple' | 'family' | 'friends' | null;
  group_size?: number | null;
  trip_length?: 'weekend' | 'week' | 'two_three_weeks' | 'month_plus' | 'open' | null;
  date_flexibility?: 'fixed' | 'few_days' | 'flexible_month' | null;
  nightly_spend?: number | null;
  stay_priority?: 'price' | 'rating' | 'closeness' | null;
  flight_stops?: 'direct' | 'one' | 'any' | null;
  flight_times?: string[];
  preferred_airlines?: string[];
  flight_sort?: 'cheapest' | 'fastest' | 'best_match' | null;
  preferred_providers?: string[];
  onboarding_step?: number | null;
  dream_destination?: string | null;
  dream_country?: string | null;
  onboarding_done?: boolean;
  checklist_dismissed?: boolean;
};

export type TravelSpace = {
  id: string;
  title: string;
  kind: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  destination_name: string | null;
  country_code?: string | null;
  approx_month?: string | null;
  summary: string | null;
  /** True when several people are on the trip; solo trips hide split costs, people, decisions and activity. */
  is_group?: boolean;
  start_mode?: 'booked' | 'planning' | 'both' | null;
  currency?: string | null;
  date_mode?: 'fixed' | 'flexible' | 'open_ended';
  /** Travellers going: the owner, joined members and unused personal invites. */
  travellers?: number;
  /** At least one city on the route. */
  has_cities?: boolean;
  /** Before, during or after the trip, worked out by the API from the trip dates in the trip's own time zones. */
  trip_phase?: TripPhase | null;
};

export type TripPhase = {
  name: 'before' | 'during' | 'after';
  /** The first day of the trip view. One day before start_date when the first journey leaves the evening before. */
  starts_on: string | null;
  ends_on: string | null;
  start_timezone: string;
  end_timezone: string;
  today: string;
  /** Zone of the city the trip is in today. Missing from older servers. */
  today_timezone?: string;
  day: number | null;
  days: number | null;
};

export type Stay = {
  id: string;
  travel_space_id: string | null;
  title: string;
  accommodation_type: string | null;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
};

export type Booking = {
  id: string;
  travel_space_id: string | null;
  category: string;
  provider: string;
  confirmation_reference: string | null;
  status: string;
  source: string;
  starts_at: string | null;
  ends_at: string | null;
  timezone: string | null;
  end_timezone?: string | null;
  location_label: string | null;
  price_amount: string | null;
  price_currency: string | null;
  cancellation_policy: string | null;
  notes: string | null;
  details: {
    segments?: {
      flight_number?: string;
      airline?: string;
      origin?: string;
      destination?: string;
      origin_code?: string;
      destination_code?: string;
      departure_time?: string;
      arrival_time?: string;
      departure_terminal?: string;
      arrival_terminal?: string;
      cabin?: string;
      pnr?: string;
    }[];
    [key: string]: string | number | undefined | object;
  } | null;
  /** Trip members this booking is for; null means just the person who added it. */
  traveller_ids?: string[] | null;
  seats?: Seat[] | null;
};

export type Seat = { user_id: string | null; name: string | null; seat: string };

export type ItineraryItem = {
  id: string;
  booking_id: string | null;
  stay_id?: string | null;
  journey_id?: string | null;
  /** The decision (a Discover tile) that put this on its day. */
  slot_id?: string | null;
  travel_space_id: string | null;
  kind: string;
  status: string;
  title: string;
  /** The town this item takes place in, when known. */
  city?: string | null;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: string | null;
  timezone: string | null;
  end_timezone?: string | null;
  location_label: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Set when a pick was put on the itinerary directly: the Discover tile, whose booking_url is the provider page. */
  listing?: Record<string, unknown> | null;
};

export type ItineraryView = {
  view: string;
  items: ItineraryItem[];
  days: Record<string, ItineraryItem[]> | null;
  located: ItineraryItem[] | null;
  unlocated: ItineraryItem[] | null;
};

export type Dashboard = {
  mode: string;
  headline: string;
  travel_space: TravelSpace | null;
  focus: { key: string; label: string; available: boolean }[];
  today: ItineraryItem[];
  situation?: Situation;
  /** Free, credited photo of where the trip is (see lib/discover StoredPhoto). */
  photo?: import('@/lib/discover').StoredPhoto | null;
};

/** Counted facts for the adaptive home. Every field is optional; the mode decides which are shown. */
export type Situation = {
  upcoming?: { id: string; title: string; status: string; start_date: string | null; end_date: string | null; days_until: number | null }[];
  trips_completed?: number;
  visa?: { label: string; remaining_days: number; limit_days: number }[];
  days_until?: number | null;
  day_number?: number | null;
  current_place?: string | null;
  total_days?: number | null;
  bookings?: { confirmed: number; planned: number };
  nights?: { covered: number; total: number; gaps: StayGap[] };
  tonight?: { status: string; title: string | null; night_index: number | null; night_count: number | null; booking_id: string | null };
  packing?: { total: number; packed: number };
  money?: { currency: string; combined: string; budget: string | null; remaining: string | null }[];
  photos?: number;
  places?: Record<string, number>;
};

export type SavedPlace = {
  id: string;
  name: string;
  category: string;
  address: string | null;
  travel_space_id: string | null;
  status: string;
  notes: string | null;
};

export type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  travel_space_id?: string | null;
  group?: 'votes' | 'bookings' | 'money' | 'other';
};

export type GmailAccount = {
  id: string;
  email: string | null;
  /** connected, or error when Google stopped allowing access and it needs reconnecting. */
  status: string;
  last_synced_at: string | null;
};

export type Integration = {
  provider: string;
  status: string;
  scopes: string[];
  last_synced_at: string | null;
  accounts: GmailAccount[];
};

export type IngestResult = {
  status: string;
  classification: string;
  booking_id: string | null;
  detail: string;
};

export type BookingSource = {
  kind: string;
  subject: string;
  received_at: string | null;
  url: string | null;
};

export type BookingDetail = Booking & { sources: BookingSource[] };

export type CoverageNight = {
  date: string;
  status: 'booked' | 'own_stay' | 'transit' | 'gap';
  title: string | null;
  booking_id: string | null;
  stay_id: string | null;
  night_index: number | null;
  night_count: number | null;
};

export type StayGap = { start: string; end: string; nights: number };

/** A change of hotel between two different cities; same-city hotel changes never produce one. */
export type StayMove = {
  date: string;
  from_title: string;
  to_title: string;
  from_city?: string | null;
  to_city?: string | null;
  has_transport: boolean;
};

/** A town on the trip's route: from bookings ("booking") or added by the traveller ("manual"). */
export type TripCity = {
  id: string;
  name: string;
  country_code: string | null;
  arrive_on: string | null;
  leave_on: string | null;
  position: number;
  source: 'booking' | 'manual';
  booking_ids: string[];
  /** Planned nights in this city (manual cities); null means an even share of the free nights. */
  nights?: number | null;
};

/** One stop of the trip's day plan, from GET /travel-spaces/{id}/days. */
export type TripStop = {
  name: string;
  country_code: string | null;
  source: 'booking' | 'manual';
  city_id: string | null;
  arrive_on: string | null;
  leave_on: string | null;
  nights: number | null;
};

/** Where the person is on one day of the trip. */
export type TripDay = {
  date: string;
  city: string | null;
  country_code: string | null;
  source: 'booking' | 'manual' | null;
  /** Set on a travel day: the city of the night before. */
  from_city: string | null;
  /** The last day of the trip (heading home). */
  departure: boolean;
  next_city: string | null;
  next_on: string | null;
  /** False when this day is outside the viewer's own travel window (before they arrive or after they leave). */
  in_window?: boolean;
};

/** Nights where a booked stay is in another city than the plan says (end is the morning after the last night). */
export type TripConflict = {
  planned_city: string;
  booked_city: string;
  start: string;
  end: string;
  nights: number;
  booking_ids: string[];
};

export type BookingRef = { id: string; provider: string; city: string | null };

/** One person has stays in different towns on the same nights. */
export type BookingClash = {
  cities: string[];
  travellers: string[];
  start: string;
  end: string;
  nights: number;
  booking_ids: string[];
  bookings: BookingRef[];
};

export type GapPerson = { user_id: string; name: string };

/** A stay or ride that covers some of the group and not the rest. */
export type PeopleGap = {
  kind: 'stay' | 'travel';
  category: string;
  city: string | null;
  start: string;
  end: string;
  nights: number;
  missing: GapPerson[];
  covered: GapPerson[];
  bookings: BookingRef[];
  key: string;
  /** The signed-in person is one of the people with no booking. */
  you_missing?: boolean;
  /** The signed-in person is covered by this booking. */
  you_covered?: boolean;
};

export type TravelWindow = { arrives_on: string | null; leaves_on: string | null };

export type TripDays = {
  days: TripDay[];
  stops: TripStop[];
  conflicts?: TripConflict[];
  clashes?: BookingClash[];
  people_gaps?: PeopleGap[];
  /** When the signed-in person is on the trip, if that is part of it. */
  my_window?: TravelWindow | null;
};

export type StayCoverage = {
  nights: CoverageNight[];
  gaps: StayGap[];
  moves: StayMove[];
  total_nights: number;
  covered_nights: number;
};

export type PendingBooking = Booking & {
  suggested_space_id: string | null;
  suggested_space_title: string | null;
  /** Questions about details that look off, e.g. a past date or a very long stay. */
  questions?: string[];
  /** People the booking says it is for, the trip's headcount, and whether another booking is needed. */
  party_size?: number | null;
  trip_size?: number | null;
  needs_more_bookings?: boolean;
};

export type MemberRole = 'owner' | 'editor' | 'contributor' | 'viewer';

export type Member = {
  user_id: string;
  display_name: string | null;
  username?: string | null;
  email: string | null;
  role: MemberRole;
  is_you: boolean;
  arrives_on?: string | null;
  leaves_on?: string | null;
};

export type Invite = {
  id: string;
  token: string;
  role: MemberRole;
  invitee_name: string | null;
  single_use: boolean;
  used: boolean;
  expires_at: string;
  revoked: boolean;
};

export type InvitePreview = {
  trip_title: string;
  invited_by: string | null;
  invitee_name: string | null;
  role: MemberRole;
  already_member: boolean;
};

export type SlotOption = {
  id: string;
  title: string;
  notes: string | null;
  estimated_cost: number | null;
  currency: string | null;
  provider?: string | null;
  url?: string | null;
  price_observed_at?: string | null;
  free_cancellation?: boolean | null;
  breakfast_included?: boolean | null;
  rating?: number | string | null;
  score?: number | null;
  provider_id?: string | null;
  details?: Record<string, unknown> | null;
  /** The price before the last change the price watch saw (only set when it differs). */
  price_previous?: number | string | null;
  /** When the price watch last checked this option with its provider. */
  price_checked_at?: string | null;
  /** "available" or "unavailable" once checked; null for hand-added options. */
  availability?: string | null;
  /** True when the price is re-checked with the provider (a live listing). */
  live_price?: boolean;
  /** How to read the price, e.g. "Recent price, check live" for cached fares. */
  price_label?: string | null;
  suggested_by: string | null;
  votes: number;
  leading: boolean;
  chosen: boolean;
};

export type Slot = {
  id: string;
  travel_space_id: string;
  title: string;
  kind: string;
  day: string | null;
  end_day?: string | null;
  /** The city a stay, activity or restaurant is in; for a flight, where it leaves from. */
  city?: string | null;
  /** A flight's destination city. */
  to_city?: string | null;
  /** "HH:MM", when it happens; goes on that day of the itinerary once decided. */
  time?: string | null;
  deadline: string | null;
  status: 'open' | 'decided' | 'booked' | 'declined';
  label: string;
  options: SlotOption[];
  /** The suggester's message to the group. */
  note?: string | null;
  /** The Discover tile as it was suggested, so anyone can open the same detail. */
  listing?: Record<string, unknown> | null;
  /** "member" for a Discover suggestion, "assistant" for one the companion drafted. */
  source?: string | null;
  suggested_by?: string | null;
  created_by_id?: string | null;
  /** The itinerary item this put on its day, once the group said yes. */
  itinerary_item_id?: string | null;
  created_at?: string | null;
  my_vote: string | null;
  voters: number;
  voted: number;
  tie: boolean;
  decided_option_id: string | null;
  booking_id: string | null;
  booking?: { id: string; provider: string | null; confirmation_reference: string | null; booked_by_id: string | null; booked_by: string | null } | null;
  expense?: {
    id: string;
    amount: number | string;
    currency: string;
    paid_by: string | null;
    splits: { user_id?: string | null; name?: string | null; amount?: number | string }[];
  } | null;
};

export type ActivityEntry = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  entity_type: string;
  action: string;
  summary: string;
  created_at: string;
  /** For a shared expense: whether you paid or are in its split. */
  involved?: boolean | null;
};

export type TripSuggestion = {
  booking_ids: string[];
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  booking_count: number;
  headline: string;
  suggested_title: string;
};

export type LedgerMember = { user_id: string; name: string; is_you: boolean };
export type LedgerPerson = { user_id: string; name: string; amount: string }; // > 0 they owe you, < 0 you owe them
export type LedgerBalance = {
  currency: string;
  owed_to_you: string;
  you_owe: string;
  net: string;
  people: LedgerPerson[];
};
export type LedgerExpense = {
  id: string;
  name: string;
  category: string;
  spent_on: string;
  amount: string;
  currency: string;
  paid_by: string | null;
  paid_by_name: string;
  you_paid: boolean;
  involved: boolean;
  your_share: string | null;
  your_effect: string | null;
  can_delete: boolean;
  can_edit: boolean;
  booking_id: string | null;
  refund_pending: boolean;
  splits: { user_id: string | null; name: string; amount: string }[];
  split_count: number;
};
export type LedgerPayment = {
  id: string;
  from_user_id: string;
  from_name: string;
  to_user_id: string;
  to_name: string;
  amount: string;
  currency: string;
  paid_on: string;
  you_paid: boolean;
  can_delete: boolean;
};
export type LedgerEvent = {
  id: string;
  kind: 'expense' | 'payment';
  at: string;
  text: string;
  amount: string;
  currency: string;
  involved: boolean;
};
export type Ledger = {
  members: LedgerMember[];
  balances: LedgerBalance[];
  expenses: LedgerExpense[];
  payments: LedgerPayment[];
  timeline: LedgerEvent[];
  group_total?: { currency: string; amount: string }[];
};

export type BookingReview = {
  id: string;
  kind: 'cancellation' | 'modification';
  match: 'strong' | 'weak' | 'none' | 'picked';
  status: 'open' | 'applied' | 'kept';
  booking_id: string | null;
  booking_status: string | null;
  travel_space_id: string | null;
  label: string;
  email_subject: string | null;
  provider: string | null;
  found_in: string;
  changes: { field: string; old: string | null; new: string }[];
  linked_expenses: number;
  can_decide: boolean;
  created_at: string;
};

export type ForwardSender = {
  id: string | null;
  email: string;
  status: 'pending' | 'verified' | 'blocked';
  source: string;
  held: number;
};

export type Forwarding = { address: string | null; available: boolean; senders: ForwardSender[] };
