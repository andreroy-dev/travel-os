import assert from 'node:assert/strict';
import { test } from 'node:test';

import { batches, cleanProps, entryPoint, statsOn } from './analyticsLogic.ts';

test('unknown events are refused', () => {
  assert.equal(cleanProps('share_secret', { object: 'trip' }), null);
  assert.equal(cleanProps('web_card_viewed', { object: 'trip' }), null);
});

test('only allowed names and values are kept', () => {
  assert.deepEqual(cleanProps('share_screen_opened', { object: 'trip', entry_point: 'trip_menu', title: 'Lisbon to Tokyo' }), {
    object: 'trip', entry_point: 'trip_menu',
  });
  assert.deepEqual(cleanProps('share_template_changed', { object: 'Lisbon', template: 'https://x.test/p.jpg' }), {});
  assert.deepEqual(cleanProps('share_format_changed', { value: '2026-04-03' }), {});
  assert.deepEqual(cleanProps('share_background_changed', { value: 'paper' }), { value: 'paper' });
  assert.deepEqual(cleanProps('share_photo_changed', { source: 'library', uri: 'file:///p.jpg' }), { source: 'library' });
  assert.deepEqual(cleanProps('share_stats_changed', { stats_on: ['distance', 'Tokyo', 'days', 'days', 4] }), { stats_on: ['days', 'distance'] });
  assert.deepEqual(cleanProps('share_action', {
    action: 'save_all', object: 'wrapped', template: 'bigNumber', format: '9x16', background: 'night', place: 'Kyoto',
  }), { action: 'save_all', object: 'wrapped', template: 'bigNumber', format: '9x16', background: 'night' });
  assert.deepEqual(cleanProps('share_action', null), {});
});

test('entry points fall back to other', () => {
  assert.equal(entryPoint('trip_ended'), 'trip_ended');
  assert.equal(entryPoint(['profile']), 'profile');
  assert.equal(entryPoint('somewhere'), 'other');
  assert.equal(entryPoint(undefined), 'other');
});

test('stats on lists switched-on names only, sorted', () => {
  assert.deepEqual(statsOn({ nights: true, days: true, distance: false }), ['days', 'nights']);
});

test('batches split by request size and cap a runaway queue', () => {
  const q = Array.from({ length: 45 }, (_, i) => i);
  assert.deepEqual(batches(q).map((b) => b.length), [20, 20, 5]);
  assert.equal(batches(Array.from({ length: 500 }, () => 0)).flat().length, 100);
  assert.deepEqual(batches([]), []);
});
