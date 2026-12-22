import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  badgeRow, canShareTrip, endedPromptKey, endedRecently, FIRST_TARGETS, firstTierText, isDraftTrip, localIso, shareableTrips, wrappedYears,
} from './entryLogic.ts';
import { TIER_TARGETS } from './milestones.ts';

test('the after-trip prompt shows for 14 days after the last day', () => {
  assert.equal(endedRecently('2026-12-10', '2026-12-10'), false);
  assert.equal(endedRecently('2026-12-10', '2026-12-11'), true);
  assert.equal(endedRecently('2026-12-10', '2026-12-24'), true);
  assert.equal(endedRecently('2026-12-10', '2026-12-25'), false);
  assert.equal(endedRecently(null, '2026-12-25'), false);
  assert.equal(endedRecently('soon', '2026-12-25'), false);
  assert.equal(endedPromptKey('abc'), 'share:ended-prompt:abc');
  assert.equal(localIso(new Date(2026, 0, 5)), '2026-01-05');
});

test('empty trips cannot be shared', () => {
  assert.equal(canShareTrip(0), false);
  assert.equal(canShareTrip(0, '  '), false);
  assert.equal(canShareTrip(1), true);
  assert.equal(canShareTrip(0, 'Lisbon'), true);
});

test('Profile › Share lists live trips with somewhere to show, newest first', () => {
  const t = (id, start, extra = {}) => ({ id, title: id, status: 'active', start_date: start, end_date: start, destination_name: 'X', ...extra });
  const out = shareableTrips([
    t('old', '2024-01-01'), t('new', '2026-05-01'), t('undated', null), t('archived', '2026-06-01', { status: 'archived' }),
    t('empty', '2026-07-01', { destination_name: null }), t('coded', '2025-01-01', { destination_name: null, country_code: 'JP' }),
    t('cities', '2024-06-01', { destination_name: null, has_cities: true }),
  ]);
  assert.deepEqual(out.map((x) => x.id), ['new', 'coded', 'cities', 'old', 'undated']);
  assert.equal(isDraftTrip({ start_date: '2026-01-01', end_date: null }), true);
  assert.equal(isDraftTrip({ start_date: '2026-01-01', end_date: '2026-01-02' }), false);
});

test('locked badges show the first tier to reach', () => {
  for (const kind of Object.keys(FIRST_TARGETS)) assert.equal(FIRST_TARGETS[kind], TIER_TARGETS[kind][0]);
  assert.equal(firstTierText('countries'), '10 countries');
  assert.equal(firstTierText('daysAbroad'), '100 days abroad');
  assert.equal(firstTierText('continents'), 'First new continent');
  assert.deepEqual(badgeRow({ kind: 'countries', tier: null, value: 4, firstTarget: 10 }),
    { kind: 'countries', label: 'Countries', detail: 'Locked · 10 countries', locked: true });
  assert.deepEqual(badgeRow({ kind: 'daysAbroad', tier: 'silver', value: 1250, firstTarget: 100 }),
    { kind: 'daysAbroad', label: 'Days abroad', detail: 'Silver · 1,250', locked: false });
});

test('Wrapped years: the open year, then earlier trip years', () => {
  const trips = [{ start_date: '2024-03-01', end_date: '2024-03-05' }, { start_date: '2027-01-01', end_date: '2027-01-02' },
    { start_date: '2025-01-01', end_date: null }];
  assert.deepEqual(wrappedYears(2026, trips), [2026, 2024]);
});

test('network failures read as offline, other errors keep their message', async () => {
  const { loadErrorText, OFFLINE_TEXT } = await import('./entryLogic.ts');
  assert.equal(loadErrorText(0, 'Could not load this trip.'), OFFLINE_TEXT);
  assert.equal(OFFLINE_TEXT, "You're offline. Your card will be here when you're back.");
  assert.equal(loadErrorText(404, 'Could not load this trip.'), 'Could not load this trip.');
  assert.equal(loadErrorText(undefined, 'x'), 'x');
});
