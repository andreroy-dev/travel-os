/** Sample Map Sticker data for the dev-only share card lab (spec 19). Outlines come from a bundled PT/TR/JP subset. */
import fixtureCountries from './geo/fixtureCountries.json';
import type { CountryFeature } from './geo/projection';
import type { MapCard } from './types';

const OUTLINES = (fixtureCountries as unknown as { features: CountryFeature[] }).features;
const pick = (...codes: string[]) => codes.map((c) => OUTLINES.find((f) => f.properties.code === c)).filter((f): f is CountryFeature => !!f);

export const MAP_FIXTURES: MapCard[] = [
  {
    tripId: 'fixture-lis-tyo', title: 'Lisbon to Tokyo', startDate: '2026-04-03', endDate: '2026-04-16',
    days: 14, distanceKm: 12610, status: 'verified',
    cities: [
      { name: 'Lisbon', countryCode: 'PT', lat: 38.72, lon: -9.14 },
      { name: 'Istanbul', countryCode: 'TR', lat: 41.01, lon: 28.98 },
      { name: 'Tokyo', countryCode: 'JP', lat: 35.68, lon: 139.69 },
      { name: 'Kyoto', countryCode: 'JP', lat: 35.01, lon: 135.77 },
      { name: 'Nara', countryCode: 'JP', lat: 34.68, lon: 135.8 },
      { name: 'Osaka', countryCode: 'JP', lat: 34.69, lon: 135.5 },
    ],
    countries: [{ code: 'PT', name: 'Portugal' }, { code: 'TR', name: 'Türkiye' }, { code: 'JP', name: 'Japan' }],
    outlines: pick('PT', 'TR', 'JP'),
  },
  {
    tripId: 'fixture-porto', title: 'Weekend in Porto', startDate: '2026-03-06', endDate: '2026-03-08',
    days: 3, distanceKm: 313, status: 'verified',
    cities: [{ name: 'Porto', countryCode: 'PT', lat: 41.15, lon: -8.61 }],
    countries: [{ code: 'PT', name: 'Portugal' }],
    outlines: pick('PT'),
  },
];
