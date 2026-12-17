import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayLayout, openingLabel } from './dayCalendar.ts';

const stop = (id, time, endTime = null) => ({ item: { id }, time, endTime, state: 'later' });

test('blocks and the open stretches between them', () => {
  const day = dayLayout([stop('a', '10:00', '12:00'), stop('b', '18:00', '20:30')]);
  assert.deepEqual(day.blocks.map((b) => [b.stop.item.id, b.start, b.end, b.lanes]), [['a', 600, 720, 1], ['b', 1080, 1230, 1]]);
  assert.deepEqual(day.openings, [{ start: 720, end: 1080 }]);
  assert.equal(openingLabel(day.openings[0]), 'Open · 6 h');
  assert.deepEqual([day.from, day.to], [540, 1380]);
});

test('overlapping plans share the width; the next one gets it all back', () => {
  const day = dayLayout([stop('a', '10:00', '13:00'), stop('b', '11:00', '12:00'), stop('c', '14:00', '15:00')]);
  assert.deepEqual(day.blocks.map((b) => [b.lane, b.lanes]), [[0, 2], [1, 2], [0, 1]]);
});

test('no end time lasts two hours, or until the next plan', () => {
  const day = dayLayout([stop('a', '10:00'), stop('b', '11:00'), stop('c', '15:00')]);
  assert.deepEqual(day.blocks.map((b) => b.end), [660, 780, 1020]);
});

test('early and overnight plans stretch the grid', () => {
  const day = dayLayout([stop('early', '05:20', '06:00'), stop('night', '21:35', '06:40')]);
  assert.deepEqual([day.from, day.to], [300, 1440]);
  assert.equal(day.blocks[1].end, 1440);
});

test('today only offers time that is still ahead, a past day none', () => {
  const stops = [stop('a', '18:00', '21:00')];
  assert.deepEqual(dayLayout(stops, { nowMinutes: 13 * 60 + 40 }).openings, [{ start: 840, end: 1080 }]);
  assert.deepEqual(dayLayout(stops, { past: true }).openings, []);
});

test('an empty day is one open stretch and plans without a time sit apart', () => {
  const day = dayLayout([stop('x', '')]);
  assert.deepEqual(day.untimed.length, 1);
  assert.deepEqual(day.openings, [{ start: 540, end: 1320 }]);
});
