// Run with: npm test (node --test; Node 22.18+ loads the .ts module itself).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countByFilter, dayConfirmed, endsBefore, matchesFilter, rowStatus } from './rowStatus.ts';

const now = new Date(2026, 11, 16, 12, 0); // 16 Dec 2026, noon local

/** @param {Partial<import('./rowStatus.ts').StatusItem>} extra */
function item(extra) {
  return { status: 'planned', booking_id: null, starts_on: '2026-12-20', ends_on: null, starts_at: null, ...extra };
}

test('an open decision wins over everything', () => {
  assert.equal(rowStatus(item({ slot_id: 's1', booking_id: 'b1' }), now, new Set(['s1'])), 'toDecide');
});

test('a decided slot falls through to its own status', () => {
  assert.equal(rowStatus(item({ slot_id: 's1' }), now, new Set(['other'])), 'planned');
});

test('completed or past rows are done, even when booked', () => {
  assert.equal(rowStatus(item({ status: 'completed' }), now), 'done');
  assert.equal(rowStatus(item({ starts_on: '2026-12-10', booking_id: 'b1' }), now), 'done');
});

test('booking, stay or journey makes a row booked', () => {
  assert.equal(rowStatus(item({ booking_id: 'b1' }), now), 'booked');
  assert.equal(rowStatus(item({ stay_id: 'st' }), now), 'booked');
  assert.equal(rowStatus(item({ journey_id: 'j' }), now), 'booked');
});

test('confirmed and planned', () => {
  assert.equal(rowStatus(item({ status: 'confirmed' }), now), 'confirmed');
  assert.equal(rowStatus(item({}), now), 'planned');
});

test('endsBefore uses the end day, then the start, and timed ends', () => {
  assert.equal(endsBefore(item({ starts_on: '2026-12-15', ends_on: '2026-12-17' }), now), false);
  assert.equal(endsBefore(item({ starts_on: '2026-12-16' }), now), false, 'today is not over');
  assert.equal(endsBefore(item({ starts_on: null, starts_at: '2026-12-15T09:00:00Z' }), now), true);
  assert.equal(endsBefore(item({ ends_on: '2026-12-16T01:00:00Z' }), now), true);
  assert.equal(endsBefore(item({ starts_on: null }), now), false, 'no dates is never done');
});

test('day confirmed needs every row confirmed, booked or done', () => {
  assert.equal(dayConfirmed([]), false);
  assert.equal(dayConfirmed(['booked', 'confirmed', 'done']), true);
  assert.equal(dayConfirmed(['booked', 'planned']), false);
  assert.equal(dayConfirmed(['toDecide']), false);
});

test('filters and counts', () => {
  assert.equal(matchesFilter('confirmed', 'booked'), true);
  assert.equal(matchesFilter('planned', 'open'), true);
  assert.equal(matchesFilter('done', 'open'), false);
  assert.deepEqual(countByFilter(['booked', 'confirmed', 'planned', 'toDecide', 'done']), { all: 5, booked: 2, toDecide: 1, open: 1 });
});
