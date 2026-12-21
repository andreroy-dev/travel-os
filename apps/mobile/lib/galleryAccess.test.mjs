import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BLOCKED_MESSAGE, choosePlan, classifyPermission } from './galleryAccess.ts';

test('granted and limited access both let the picker open', () => {
  assert.equal(classifyPermission({ granted: true, canAskAgain: true }), 'granted');
  assert.equal(classifyPermission({ granted: false, canAskAgain: false, accessPrivileges: 'limited' }), 'granted');
});

test('undetermined or re-askable permission asks, denied-for-good is blocked', () => {
  assert.equal(classifyPermission({ granted: false, canAskAgain: true, status: 'undetermined' }), 'ask');
  assert.equal(classifyPermission({ granted: false, canAskAgain: false, status: 'denied' }), 'blocked');
  assert.match(BLOCKED_MESSAGE, /Settings/);
});

test('without trip dates the picker lists recent photos instead of doing nothing', () => {
  assert.equal(choosePlan(false), 'recent');
  assert.equal(choosePlan(true), 'trip');
});
