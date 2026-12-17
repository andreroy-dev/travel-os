import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accountGaps, fullName, isPlaceholderName, looksLikeEmail, shownEmail, usernameFrom } from './accountDetails.ts';

const person = (over = {}) => ({ id: 'u', email: 'sam@example.com', contact_email: null, display_name: 'Sam Lee', username: 'sam.lee', home_base: null, ...over });
const relay = 'abc123@privaterelay.appleid.com';

test('a complete account is not asked anything', () => {
  assert.equal(accountGaps(person()).ask, false);
});

test('name and email known: only the username is asked', () => {
  assert.deepEqual(accountGaps(person({ username: null })), { username: true, name: false, email: null, ask: true });
});

test('Apple with nothing shared: everything is asked', () => {
  assert.deepEqual(accountGaps(person({ email: null, display_name: 'Traveller', username: null })), { username: true, name: true, email: 'required', ask: true });
});

test('a hidden Apple address is offered, but never stops someone on its own', () => {
  assert.equal(accountGaps(person({ email: relay })).ask, false);
  assert.equal(accountGaps(person({ email: relay, username: null })).email, 'hidden');
  assert.equal(accountGaps(person({ email: relay, username: null, contact_email: 's@example.com' })).email, null);
});

test('an older server without contact emails is never asked to save one', () => {
  assert.equal(accountGaps(person({ email: null, contact_email: undefined })).ask, false);
});

test('a name copied from the email is a placeholder', () => {
  assert.equal(isPlaceholderName({ display_name: 'sam', email: 'sam@example.com' }), true);
  assert.equal(isPlaceholderName({ display_name: 'Sam Lee', email: 'sam@example.com' }), false);
});

test('the profile never shows a relay address', () => {
  assert.equal(shownEmail(person({ email: relay })), null);
  assert.equal(shownEmail(person({ email: relay, contact_email: 's@example.com' })), 's@example.com');
  assert.equal(shownEmail(person()), 'sam@example.com');
});

test('names, emails and username ideas', () => {
  assert.equal(fullName(' Ana  Maria ', ' Silva'), 'Ana Maria Silva');
  assert.equal(usernameFrom('José', "O'Neill"), 'jose.oneill');
  assert.equal(usernameFrom('李', '明'), '');
  assert.equal(looksLikeEmail('a@b.co'), true);
  for (const bad of ['a@b', 'a b@c.co', '@b.co', 'a@b..co']) assert.equal(looksLikeEmail(bad), false);
});
