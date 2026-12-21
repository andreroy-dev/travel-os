import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanPhotoPlan, PHOTO_MAX_EDGE, PHOTO_PICKER_OPTIONS } from './photoPrivacy.ts';

test('the photo picker never asks for EXIF', () => {
  assert.equal(PHOTO_PICKER_OPTIONS.exif, false);
  assert.deepEqual([...PHOTO_PICKER_OPTIONS.mediaTypes], ['images']);
});

test('every chosen photo is re-encoded to a fresh JPEG, so no EXIF or GPS reaches the card', () => {
  for (const [w, h] of [[800, 600], [2160, 1440], [4032, 3024], [3024, 4032], [undefined, undefined]]) {
    const plan = cleanPhotoPlan(w, h);
    // The re-encode is unconditional: even a small photo that needs no resize goes through it.
    assert.deepEqual(plan.save, { compress: 0.9, format: 'jpeg' }, `${w}x${h}`);
  }
});

test('large photos are capped at 2160 px on the long side; small ones keep their size', () => {
  assert.equal(PHOTO_MAX_EDGE, 2160);
  assert.deepEqual(cleanPhotoPlan(800, 600).actions, []);
  assert.deepEqual(cleanPhotoPlan(2160, 1440).actions, []);
  assert.deepEqual(cleanPhotoPlan(4032, 3024).actions, [{ resize: { width: 2160 } }]);
  assert.deepEqual(cleanPhotoPlan(3024, 4032).actions, [{ resize: { height: 2160 } }]);
});
