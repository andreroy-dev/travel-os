import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildLinkMeta, linkCacheKey, linkErrorToast, linkObject, linkObjectLabel, sharedOn, shareMessage, stopSharingLabel,
  templateToken, uploadFile, TOAST_LINK_RATE_LIMITED,
} from './linkLogic.ts';

const teal = { kind: 'solid', color: 'teal' };
const clear = { kind: 'clear' };
const photo = { kind: 'photo', uri: 'file:///p.jpg' };

test('app objects map to the API names', () => {
  assert.equal(linkObject('trip'), 'trip');
  assert.equal(linkObject('map'), 'map');
  assert.equal(linkObject('newCountry'), 'new_country');
  assert.equal(linkObject('badge'), 'milestone');
  assert.equal(linkObject('wrapped'), 'wrapped');
});

test('template ids become the short names the API accepts', () => {
  assert.equal(templateToken('trip.ledger'), 'ledger');
  assert.equal(templateToken('map.routeLine'), 'routeLine');
  assert.equal(templateToken('wrapped.bigNumber-card2'), 'bigNumber-card2');
  assert.equal(templateToken('odd name!'), 'odd-name');
  assert.equal(templateToken(''), 'card');
  assert.ok(templateToken('x'.repeat(50)).length <= 32);
  assert.match(templateToken('trip.route poster/1'), /^[A-Za-z0-9_-]{1,32}$/);
});

test('meta carries object, ref, template, format, background name and sorted toggles', () => {
  const meta = buildLinkMeta({
    object: 'trip', refId: 'abc', template: 'trip.ledger', format: '9x16', background: teal, toggles: { days: true, cities: false },
  });
  assert.deepEqual(meta, { object: 'trip', refId: 'abc', template: 'ledger', format: '9x16', background: 'teal', toggles: { cities: false, days: true } });
  assert.deepEqual(Object.keys(meta.toggles), ['cities', 'days']);
  assert.equal(buildLinkMeta({ object: 'badge', refId: 'countries', template: 'milestone.medal', format: '1x1', background: photo }).background, 'photo');
  assert.deepEqual(buildLinkMeta({ object: 'badge', refId: 'countries', template: 'milestone.medal', format: '1x1', background: clear, toggles: null }).toggles, {});
});

test('cache key changes with the card and ignores toggle key order', () => {
  const base = { object: 'trip', refId: 'abc', template: 'trip.ledger', format: '9x16', background: teal };
  const a = linkCacheKey(buildLinkMeta({ ...base, toggles: { days: true, cities: true } }));
  const b = linkCacheKey(buildLinkMeta({ ...base, toggles: { cities: true, days: true } }));
  assert.equal(a, b);
  assert.notEqual(a, linkCacheKey(buildLinkMeta({ ...base, toggles: { cities: false, days: true } })));
  assert.notEqual(a, linkCacheKey(buildLinkMeta({ ...base, format: '1x1', toggles: { days: true, cities: true } })));
  assert.notEqual(a, linkCacheKey(buildLinkMeta({ ...base, toggles: { days: true, cities: true } }), 'dark'));
});

test('upload type: JPEG for photo and colour, PNG for clear', () => {
  assert.deepEqual(uploadFile(teal), { name: 'card.jpg', type: 'image/jpeg' });
  assert.deepEqual(uploadFile(photo), { name: 'card.jpg', type: 'image/jpeg' });
  assert.deepEqual(uploadFile(clear), { name: 'card.png', type: 'image/png' });
});

test('share text', () => {
  assert.equal(shareMessage('trip', 'https://vyago.app/c/abc'), 'See my trip on Vyago: https://vyago.app/c/abc');
  assert.equal(shareMessage('map', 'u'), 'See my trip on Vyago: u');
  assert.equal(shareMessage('badge', 'u'), 'See it on Vyago: u');
  assert.equal(shareMessage('wrapped', 'u'), 'See it on Vyago: u');
});

test('only a rate limit gets its own toast', () => {
  assert.equal(linkErrorToast(429), TOAST_LINK_RATE_LIMITED);
  assert.equal(linkErrorToast(0), null);
  assert.equal(linkErrorToast(500), null);
  assert.equal(linkErrorToast(undefined), null);
});

test('Shared links labels', () => {
  assert.equal(linkObjectLabel('new_country'), 'New country card');
  assert.equal(linkObjectLabel('milestone'), 'Badge card');
  assert.equal(linkObjectLabel('other'), 'Card');
  assert.equal(sharedOn('2026-12-03T10:00:00Z'), 'Shared 3 Dec 2026');
  assert.equal(sharedOn(null), 'Shared');
  assert.equal(sharedOn('nonsense'), 'Shared');
  assert.equal(stopSharingLabel('Weekend in Porto'), 'Stop sharing Weekend in Porto');
  assert.equal(stopSharingLabel(''), 'Stop sharing this card');
});
