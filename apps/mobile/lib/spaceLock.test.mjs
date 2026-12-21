import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lockedSpace, pickSpace, withoutListed } from './spaceLock.ts';

test('a space param locks the screen to that trip', () => {
  assert.equal(lockedSpace('abc'), 'abc');
  assert.equal(lockedSpace(['abc', 'def']), 'abc');
  assert.equal(lockedSpace(''), null);
  assert.equal(lockedSpace(undefined), null);
});

test('locked trips are used even when not in the open list; otherwise fall back', () => {
  assert.equal(pickSpace('x', 'a', ['a', 'b']), 'x');
  assert.equal(pickSpace(null, 'b', ['a', 'b']), 'b');
  assert.equal(pickSpace(null, 'z', ['a', 'b']), 'a');
  assert.equal(pickSpace(null, null, []), null);
});

test('suggestions already on the list are hidden', () => {
  const s = [{ label: 'Charger', kind: 'packing', trips: 2, from_trip: 'A' }, { label: 'Hat', kind: 'packing', trips: 1, from_trip: 'B' }];
  assert.deepEqual(withoutListed(s, [' charger ']).map((x) => x.label), ['Hat']);
});
