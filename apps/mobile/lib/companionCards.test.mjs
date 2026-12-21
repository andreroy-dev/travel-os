import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardTarget, serverChips } from './companionCards.ts';

test('a card with a listing opens Discover, flights open the flight screen', () => {
  assert.deepEqual(cardTarget({ listing: { name: 'Cafe' } }, true).pathname, '/discover/listing');
  assert.equal(cardTarget({ listing: { name: 'BA 1', kind: 'flight' } }, true).pathname, '/discover/flight');
  assert.equal(cardTarget({ listing: { name: 'BA 1', tab: 'flight' } }, false).pathname, '/discover/flight');
});

test('an itinerary card without a listing opens the trip', () => {
  assert.equal(cardTarget({ listing: null }, true).type, 'itinerary');
  assert.equal(cardTarget({ listing: {} }, true).type, 'itinerary');
  assert.equal(cardTarget({}, false).type, 'none');
});

test('chips come from the server only', () => {
  assert.deepEqual(serverChips(undefined), []);
  assert.deepEqual(serverChips(['a', ' a ', '', 'b', 'c', 'd']), ['a', 'b', 'c']);
  assert.deepEqual(serverChips('x'), []);
});
