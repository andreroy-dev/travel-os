export const categoryLabels: Record<string, string> = {
  flight: 'Flights',
  accommodation: 'Accommodation',
  activity: 'Tours and guides',
  train: 'Trains',
  bus: 'Buses',
  ferry: 'Ferries',
  car_rental: 'Car rentals',
  transfer: 'Transfers',
  cruise: 'Cruises',
  insurance: 'Insurance',
  restaurant: 'Restaurants',
  other: 'Other',
};

/** Every way of getting from A to B. Shown together as "Travel"; a booking can switch between them. */
export const travelKinds: { value: string; label: string }[] = [
  { value: 'flight', label: 'Flight' },
  { value: 'bus', label: 'Bus' },
  { value: 'train', label: 'Train' },
  { value: 'ferry', label: 'Ferry' },
  { value: 'cruise', label: 'Cruise' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'car_rental', label: 'Car rental' },
];

export const travelCategories = travelKinds.map((kind) => kind.value);

/** The other types, beside Travel, in the order the type picker shows them. */
export const otherKinds: { value: string; label: string }[] = [
  { value: 'accommodation', label: 'Stay' },
  { value: 'activity', label: 'Tour or activity' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'other', label: 'Other' },
];

export function isTravel(category: string | null | undefined) {
  return !!category && travelCategories.includes(category);
}

/** "travel" for any travel kind, otherwise the category itself. */
export function categoryGroup(category: string) {
  return isTravel(category) ? 'travel' : category;
}

/** One word for a single booking's kind: "Bus", "Flight", "Stay"… */
export function kindLabel(category: string) {
  return [...travelKinds, ...otherKinds].find((kind) => kind.value === category)?.label ?? 'Booking';
}

/** Categories a group stands for: "travel" means every travel kind. */
export function groupCategories(group: string) {
  return group === 'travel' ? travelCategories : [group];
}

export const bookingSections: { label: string; categories: string[]; always: boolean }[] = [
  { label: 'Travel', categories: travelCategories, always: true },
  { label: 'Accommodation', categories: ['accommodation'], always: true },
  { label: 'Tours and guides', categories: ['activity'], always: true },
  { label: 'Restaurants', categories: ['restaurant'], always: false },
  { label: 'Insurance', categories: ['insurance'], always: false },
  { label: 'Other', categories: ['other'], always: false },
];

export const categoryFields: Record<string, { key: string; label: string }[]> = {
  flight: [
    { key: 'airline', label: 'Airline' },
    { key: 'flight_number', label: 'Flight number' },
    { key: 'origin', label: 'From' },
    { key: 'origin_code', label: 'From code' },
    { key: 'destination', label: 'To' },
    { key: 'destination_code', label: 'To code' },
    { key: 'departure_time', label: 'Departs' },
    { key: 'arrival_time', label: 'Arrives' },
    { key: 'departure_terminal', label: 'Departure terminal' },
    { key: 'arrival_terminal', label: 'Arrival terminal' },
    { key: 'cabin', label: 'Cabin' },
    { key: 'passengers', label: 'Passengers' },
  ],
  accommodation: [
    { key: 'property_name', label: 'Property' },
    { key: 'stay_kind', label: 'Type' },
    { key: 'address', label: 'Address' },
    { key: 'check_in_time', label: 'Check-in time' },
    { key: 'check_out_time', label: 'Check-out time' },
    { key: 'guests', label: 'Guests' },
    { key: 'room', label: 'Room' },
    { key: 'reservation_pin', label: 'PIN' },
  ],
  activity: [
    { key: 'experience_name', label: 'Experience' },
    { key: 'meeting_point', label: 'Meeting point' },
    { key: 'start_time', label: 'Starts' },
    { key: 'duration', label: 'Duration' },
    { key: 'participants', label: 'Participants' },
    { key: 'operator', label: 'Operator' },
  ],
  train: [
    { key: 'operator', label: 'Operator' },
    { key: 'train_number', label: 'Train' },
    { key: 'origin', label: 'From' },
    { key: 'destination', label: 'To' },
    { key: 'departure_time', label: 'Departs' },
    { key: 'arrival_time', label: 'Arrives' },
    { key: 'carriage', label: 'Carriage' },
    { key: 'seat', label: 'Seat' },
    { key: 'passengers', label: 'Passengers' },
  ],
  bus: [
    { key: 'operator', label: 'Operator' },
    { key: 'origin', label: 'From' },
    { key: 'destination', label: 'To' },
    { key: 'departure_time', label: 'Departs' },
    { key: 'arrival_time', label: 'Arrives' },
    { key: 'seat', label: 'Seat' },
    { key: 'passengers', label: 'Passengers' },
    { key: 'boarding_point', label: 'Boarding point' },
    { key: 'dropping_point', label: 'Dropping point' },
    { key: 'ticket_number', label: 'Ticket number' },
    { key: 'bus_type', label: 'Bus type' },
  ],
  ferry: [
    { key: 'operator', label: 'Operator' },
    { key: 'vessel', label: 'Vessel' },
    { key: 'origin', label: 'From' },
    { key: 'destination', label: 'To' },
    { key: 'departure_time', label: 'Departs' },
    { key: 'arrival_time', label: 'Arrives' },
    { key: 'seat', label: 'Seat' },
    { key: 'passengers', label: 'Passengers' },
  ],
  car_rental: [
    { key: 'vehicle', label: 'Vehicle' },
    { key: 'pickup_location', label: 'Pick-up' },
    { key: 'dropoff_location', label: 'Drop-off' },
    { key: 'pickup_time', label: 'Pick-up time' },
    { key: 'dropoff_time', label: 'Drop-off time' },
  ],
  transfer: [
    { key: 'pickup_location', label: 'Pick-up' },
    { key: 'dropoff_location', label: 'Drop-off' },
    { key: 'pickup_time', label: 'Pick-up time' },
    { key: 'passengers', label: 'Passengers' },
  ],
  cruise: [
    { key: 'ship', label: 'Ship' },
    { key: 'embarkation', label: 'Embarks' },
    { key: 'disembarkation', label: 'Disembarks' },
    { key: 'cabin', label: 'Cabin' },
    { key: 'passengers', label: 'Passengers' },
  ],
  insurance: [
    { key: 'policy_number', label: 'Policy' },
    { key: 'coverage', label: 'Coverage' },
  ],
  restaurant: [
    { key: 'venue', label: 'Venue' },
    { key: 'party_size', label: 'Party size' },
    { key: 'reservation_time', label: 'Time' },
  ],
  other: [{ key: 'title', label: 'Title' }],
};
