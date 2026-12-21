/** Sample trips from spec section 19, for the dev-only share card lab. */
import type { TripCardData } from './types';

export const FIXTURES: TripCardData[] = [
  {
    tripId: 'fixture-lis-tyo', title: 'Lisbon to Tokyo', startDate: '2026-04-03', endDate: '2026-04-16',
    days: 14, nights: 13, countries: 3, cities: 6, flights: 2, distanceKm: 12610, status: 'verified',
    stops: [
      { city: 'Lisbon', countryCode: 'PT', countryName: 'Portugal', lat: 38.72, lon: -9.14, nights: 2 },
      { city: 'Istanbul', countryCode: 'TR', countryName: 'Türkiye', lat: 41.01, lon: 28.98, nights: 2 },
      { city: 'Tokyo', countryCode: 'JP', countryName: 'Japan', lat: 35.68, lon: 139.69, nights: 4 },
      { city: 'Kyoto', countryCode: 'JP', countryName: 'Japan', lat: 35.01, lon: 135.77, nights: 3 },
      { city: 'Nara', countryCode: 'JP', countryName: 'Japan', lat: 34.68, lon: 135.8, nights: 0 },
      { city: 'Osaka', countryCode: 'JP', countryName: 'Japan', lat: 34.69, lon: 135.5, nights: 2 },
    ],
  },
  {
    tripId: 'fixture-porto', title: 'Weekend in Porto', startDate: '2026-03-06', endDate: '2026-03-08',
    days: 3, nights: 2, countries: 1, cities: 1, flights: 0, distanceKm: 313, status: 'verified',
    stops: [{ city: 'Porto', countryCode: 'PT', countryName: 'Portugal', lat: 41.15, lon: -8.61, nights: 2 }],
  },
  {
    tripId: 'fixture-draft', title: 'Two weeks between Kyoto, Osaka and Nara', startDate: '2026-10-01', endDate: '2026-10-14',
    days: 14, nights: 13, countries: 1, cities: 3, flights: 2, distanceKm: 19400, status: 'draft',
    stops: [
      { city: 'Kyoto', countryCode: 'JP', countryName: 'Japan', lat: 35.01, lon: 135.77, nights: 6 },
      { city: 'Nara', countryCode: 'JP', countryName: 'Japan', lat: 34.68, lon: 135.8, nights: 1 },
      { city: 'Osaka', countryCode: 'JP', countryName: 'Japan', lat: 34.69, lon: 135.5, nights: 6 },
    ],
  },
];
