import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardAltText } from './altText.ts';

const trip = { title: 'Lisbon to Tokyo', days: 14, countries: 3, cities: 6, distanceKm: 12610, startDate: '2026-04-03' };

test('trip and map alt text match the API', () => {
  assert.equal(cardAltText({ object: 'trip', data: trip }), 'Trip card: Lisbon to Tokyo, 14 days, 3 countries, 6 cities, 12,610 km, April 2026.');
  assert.equal(cardAltText({ object: 'map', data: trip }), 'Map card: Lisbon to Tokyo, 14 days, 3 countries, 6 cities, 12,610 km, April 2026.');
});

test('one-city and undated trips drop the empty parts and use singulars', () => {
  const one = { title: '', days: 1, countries: 1, cities: 1, distanceKm: 0, startDate: null };
  assert.equal(cardAltText({ object: 'trip', data: one }), 'Trip card: A trip, 1 day, 1 country, 1 city.');
});

test('new country, badge and Wrapped alt text', () => {
  assert.equal(cardAltText({ object: 'new_country', data: { countryName: 'Japan', ordinal: 12, month: 'April', year: 2026 } }),
    'New country card: Japan · country #12, April 2026.');
  assert.equal(cardAltText({ object: 'milestone', data: { kind: 'daysAbroad', value: 1000, tier: 'gold', earnedMonth: 'May 2026' } }),
    'Badge card: 1,000 days abroad · Gold, May 2026.');
  assert.equal(cardAltText({ object: 'wrapped', data: { year: 2026, countries: 1, cities: 4, daysAway: 1 } }),
    'Travel Wrapped card: 2026 Wrapped, 1 country, 4 cities, 1 day away.');
});
