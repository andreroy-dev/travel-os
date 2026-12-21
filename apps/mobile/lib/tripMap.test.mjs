import assert from 'node:assert/strict';
import { test } from 'node:test';

import { itineraryMapHref, mapMode, mapPointsPath, missedLabel, pinSubtitle } from './tripMap.ts';

test('a trip always opens the itinerary-only map', () => {
  assert.equal(mapMode('abc', undefined), 'itinerary');
  assert.equal(mapMode(undefined, 'itinerary'), 'itinerary');
  assert.equal(mapMode(undefined, undefined), 'all');
});

test('points path carries the trip and mode', () => {
  assert.equal(mapPointsPath('abc', 'itinerary'), '/map/points?travel_space_id=abc&mode=itinerary');
  assert.equal(mapPointsPath(null, 'all'), '/map/points');
  assert.equal(itineraryMapHref('abc'), '/map?space=abc&mode=itinerary');
});

test('labels', () => {
  assert.equal(pinSubtitle({ day: 2, subtitle: 'activity' }), 'Day 2 · Activity');
  assert.equal(pinSubtitle({ day: null, subtitle: 'stay' }), 'Stay');
  assert.equal(missedLabel(1), '1 place couldn’t be found');
  assert.equal(missedLabel(3), '3 places couldn’t be found');
});
