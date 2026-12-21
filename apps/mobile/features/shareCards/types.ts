/** Share cards: the images people post of their trips. Spec: Vyago share cards build prompt, section 5. */
import type { CountryFeature } from './geo/projection';

export type Format = '9x16' | '4x5' | '1x1';
export type SolidColor = 'teal' | 'night' | 'paper';
export type Background = { kind: 'photo'; uri: string } | { kind: 'solid'; color: SolidColor } | { kind: 'clear' };
export type ShareObject = 'trip' | 'map' | 'newCountry' | 'badge' | 'wrapped';
export type SlotName = 'photo' | 'logo' | 'title' | 'stat1' | 'stat2' | 'stat3' | 'stat4' | 'map' | 'badge';

/** lat/lon are the public city centroid from the server, used only to draw maps. Never printed. */
export interface CityStop {
  city: string;
  countryCode: string;
  countryName: string;
  lat: number | null;
  lon: number | null;
  nights: number;
}

export interface TripCardData {
  tripId: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  days: number;
  nights: number;
  countries: number;
  cities: number;
  flights: number;
  distanceKm: number;
  stops: CityStop[];
  status: 'verified' | 'draft';
}

export type StatKey = 'days' | 'countries' | 'cities' | 'distance' | 'flights' | 'nights';

export interface StatToggleState {
  days: boolean;
  countries: boolean;
  cities: boolean;
  distance: boolean;
  flights: boolean;
  nights: boolean;
  routeStrip: boolean;
  dates: boolean;
}

/** Map Sticker data from GET /share-cards/map/{id}. City coordinates are public centres at 2 dp, for drawing only. */
export interface MapCardData {
  tripId: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  days: number;
  distanceKm: number;
  cities: { name: string; countryCode: string; lat: number; lon: number }[];
  countries: { code: string; name: string }[];
  status: 'verified' | 'draft';
}

/** What the map templates draw from: the DTO plus country outlines from GET /geo/countries (empty until loaded). */
export interface MapCard extends MapCardData {
  outlines: CountryFeature[];
}

/** New Country data from GET /share-cards/new-country/{code}. Country and city names only. */
export interface NewCountryData {
  countryCode: string;
  countryName: string;
  /** This was the nth country the person visited, by first trip date (home country left out). */
  ordinal: number;
  /** Month name and year of the first visit, e.g. "April" and 2026. */
  month: string;
  year: number;
  firstCity: string;
  /** Whole percent of active travellers who have been there; null below the server's traveller threshold. */
  rarityPct: number | null;
  /** Every country visited, in first-visit order. */
  visitedCodes: string[];
  status: 'verified' | 'draft';
}

/** What the New Country templates draw from: the DTO plus outlines for the country and the tally tiles. */
export interface NewCountryCard extends NewCountryData {
  outlines: CountryFeature[];
}

/** Milestone badge kinds (spec 5.3). */
export type BadgeKind = 'countries' | 'daysAbroad' | 'continents';
export type Tier = 'bronze' | 'silver' | 'gold';

/** Milestone badge data from GET /share-cards/milestone/{kind}. Places are a country, continent or city name. */
export interface MilestoneData {
  kind: BadgeKind;
  /** Highest tier earned. */
  tier: Tier;
  value: number;
  /** Target of the next tier; null after gold. */
  nextTarget: number | null;
  /** When the highest tier was crossed, e.g. "April 2026". */
  earnedMonth: string;
  /** Where it was crossed: a country (countries), a continent (continents) or a city (days abroad). */
  earnedPlace: string;
  tiersEarned: Tier[];
}

/** One trait row on the personality card: a label, the pole it leans to and where it sits on a 0–1 axis. */
export interface WrappedTrait {
  label: string;
  value: string;
  position: number;
}

/** Travel Wrapped data from GET /share-cards/wrapped/{year} (spec 5.3). Country and city counts only. */
export interface WrappedData {
  year: number;
  countries: number;
  cities: number;
  daysAway: number;
  trips: number;
  /** Top countries by days in the year, most first (home country left out). */
  topDestinations: { countryCode?: string; countryName: string; days: number }[];
  /** Days away per month, January first; always 12 entries. */
  daysPerMonth: number[];
  personality: { name: string; line: string; traits: WrappedTrait[] };
  /** Memories photo ids per card, owned by the person and from that year's trips; null when none. */
  photos?: { totals: string | null; topDestination: string | null; busiestMonth: string | null; personality: string | null };
}
