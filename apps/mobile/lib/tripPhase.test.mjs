import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countdownLabel, firstDeparture, inLastHours, openBalance, phaseAt, photosByCity, readyToGo, todayPlan, zoneOn } from './tripPhase.ts';

const space = (over = {}) => ({
  start_date: '2026-12-30',
  end_date: '2027-01-31',
  trip_phase: { name: 'before', starts_on: '2026-12-29', ends_on: '2027-01-31', start_timezone: 'Asia/Kolkata', end_timezone: 'Europe/Berlin', today: '2026-12-16', day: null, days: 34 },
  ...over,
});
const at = (iso) => new Date(iso);
const flight = { id: 'f', category: 'flight', provider: 'Air', status: 'confirmed', starts_at: '2026-12-29T14:05:00Z', ends_at: '2026-12-30T05:00:00Z', timezone: 'Asia/Kolkata', details: { segments: [{ flight_number: 'XX 12', origin_code: 'DEL', destination_code: 'MUC' }] } };

test('the trip starts at midnight in the first zone, not on the phone', () => {
  assert.equal(phaseAt(space(), at('2026-12-28T18:29:00Z'), 'America/New_York').name, 'before');
  const started = phaseAt(space(), at('2026-12-28T18:31:00Z'), 'America/New_York');
  assert.equal(started.name, 'during');
  assert.equal(started.day, 1);
  assert.equal(started.days, 34);
});

test('the trip ends the day after its last date in the last zone', () => {
  assert.equal(phaseAt(space(), at('2027-01-31T22:59:00Z'), 'UTC').name, 'during');
  assert.equal(phaseAt(space(), at('2027-01-31T23:01:00Z'), 'UTC').name, 'after');
});

test('no dates always means planning, and no end date never finishes', () => {
  const none = { start_date: null, end_date: null, trip_phase: null };
  assert.equal(phaseAt(none, at('2026-12-17T10:00:00Z'), 'UTC').name, 'before');
  const open = phaseAt({ start_date: '2026-01-01', end_date: null }, at('2026-12-17T10:00:00Z'), 'UTC');
  assert.equal(open.name, 'during');
  assert.equal(open.days, null);
});

test('the countdown turns into the departure time in the last 48 hours', () => {
  const far = at('2026-12-16T10:00:00Z');
  assert.equal(countdownLabel(phaseAt(space(), far, 'UTC'), flight, far), 'In 13 days');
  const near = at('2026-12-28T06:00:00Z');
  const state = phaseAt(space(), near, 'UTC');
  assert.equal(firstDeparture([flight], state.startsOn)?.id, 'f');
  assert.equal(inLastHours(state, flight, near), true);
  assert.equal(countdownLabel(state, flight, near), 'Leaves tomorrow, 19:35');
  assert.equal(countdownLabel(state, null, near), 'Starts tomorrow');
});

const item = (id, time, over = {}) => ({ id, title: id, kind: 'activity', starts_on: '2026-12-31', starts_at: time && `2026-12-31T${time}:00Z`, timezone: 'Europe/Berlin', booking_id: null, ...over });

test('today finds the stop you are at and the free time after it', () => {
  const bookings = new Map([['b', { id: 'b', ends_at: '2026-12-31T14:00:00Z' }]]);
  const items = [item('dinner', '18:00'), item('museum', '10:00', { booking_id: 'b' }), item('walk', '08:00'), item('someday', null)];
  const plan = todayPlan(items, bookings, '2026-12-31', at('2026-12-31T12:40:00Z'), 'Europe/Berlin');
  assert.deepEqual(plan.stops.map((s) => `${s.item.id}:${s.state}`), ['walk:done', 'museum:now', 'dinner:later', 'someday:later']);
  assert.equal(plan.index, 2);
  assert.equal(plan.line, 'Free 15:00 – 19:00, then dinner');
});

test('with no known end the next line makes no claim about free time', () => {
  const plan = todayPlan([item('a', '10:00'), item('b', '18:00')], new Map(), '2026-12-31', at('2026-12-31T10:30:00Z'), 'Europe/Berlin');
  assert.equal(plan.line, '19:00 · b');
});

test('between stops nothing is current and the next one leads', () => {
  const plan = todayPlan([item('a', '08:00'), item('b', '18:00')], new Map(), '2026-12-31', at('2026-12-31T13:00:00Z'), 'Europe/Berlin');
  assert.equal(plan.current, null);
  assert.equal(plan.next?.item.id, 'b');
  assert.equal(plan.index, 2);
});

test('a time typed by hand is local to the trip, not UTC', () => {
  const typed = [item('market', '09:30', { timezone: 'UTC' }), item('park', '11:00', { timezone: null }), item('tour', '13:00')];
  const during = todayPlan(typed, new Map(), '2026-12-31', at('2026-12-31T08:32:00Z'), 'Europe/Berlin');
  assert.deepEqual(during.stops.map((s) => `${s.time}:${s.state}`), ['09:30:now', '11:00:later', '14:00:later']);
  const abroad = todayPlan(typed.slice(0, 2), new Map(), '2026-12-31', at('2026-12-31T01:00:00Z'), 'Asia/Tokyo');
  assert.deepEqual(abroad.stops.map((s) => s.state), ['now', 'later']);
});

test('the clock follows the city the trip is in today', () => {
  const trip = { trip_phase: { ...space().trip_phase, today: '2026-12-31', today_timezone: 'Europe/Berlin' } };
  const typed = [item('market', '09:30', { timezone: 'UTC' })];
  assert.equal(zoneOn(trip, typed, '2026-12-31', 'America/New_York'), 'Europe/Berlin');
  assert.equal(zoneOn(trip, [...typed, item('train', '10:00', { timezone: 'Europe/London' })], '2027-01-01', 'UTC'), 'Asia/Kolkata');
  assert.equal(zoneOn(null, typed, '2026-12-31', 'America/New_York'), 'America/New_York');
});

test('ready to go counts what is done', () => {
  const rows = readyToGo({ documents: 2, packing: { total: 24, packed: 18 }, firstStay: 'Hotel', departure: flight, transfer: null, now: at('2026-12-28T06:00:00Z') });
  assert.deepEqual(rows.map((r) => [r.key, r.done]), [['wallet', true], ['night', true], ['packing', false], ['checkin', false], ['transfer', false]]);
  assert.equal(rows[3].title, 'Check-in usually opens 19:35 today');
  assert.equal(rows[4].detail, 'MUC → Hotel');
});

test('photos are counted per city and balances pick the biggest', () => {
  assert.deepEqual(photosByCity([{ taken_on: '2' }, { taken_on: '1' }, { taken_on: null }, { taken_on: '2' }], (d) => ({ 1: 'A', 2: 'B' })[d]), [{ city: 'A', count: 1 }, { city: 'B', count: 2 }]);
  assert.equal(openBalance([{ currency: 'EUR', people: [{ name: 'Z', amount: '0.00' }] }]), null);
  assert.deepEqual(openBalance([{ currency: 'EUR', people: [{ name: 'A', amount: '-3' }, { name: 'B', amount: '9.5' }] }]), { name: 'B', amount: 9.5, currency: 'EUR', others: 1 });
});
