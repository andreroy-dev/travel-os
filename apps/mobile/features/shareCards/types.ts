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
