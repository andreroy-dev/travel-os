/** Travel Wrapped fixtures (spec 19) for the share card lab. */
import type { WrappedData } from './types';

export const wrapped2026: WrappedData = {
  year: 2026, countries: 6, cities: 17, daysAway: 58, trips: 4,
  topDestinations: [
    { countryName: 'Japan', days: 10 }, { countryName: 'Portugal', days: 9 }, { countryName: 'Iceland', days: 7 },
    { countryName: 'Türkiye', days: 4 }, { countryName: 'Spain', days: 4 },
  ],
  daysPerMonth: [0, 3, 0, 14, 2, 0, 9, 11, 0, 5, 7, 7],
  personality: {
    name: 'The Slow Explorer', line: '3.1 nights per city · trains over flights 7 to 3',
    traits: [{ label: 'Pace', value: 'Slow', position: 0.25 }, { label: 'Getting around', value: 'Rail-first', position: 0.7 }, { label: 'Days out', value: 'Early starts', position: 0.65 }],
  },
};

export const WRAPPED_FIXTURES: { title: string; data: WrappedData }[] = [{ title: 'wrapped2026', data: wrapped2026 }];
