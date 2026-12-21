import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  metaAppId, primaryAction, shareRow, showInstagram, stickerNeedsOffscreen, storyPayload, SHARE_ACTION_LABEL, SHARE_ACTION_ORDER,
  STORY_BOTTOM_COLOR, STORY_TOP_COLOR,
} from './shareActions.ts';

const phone = { platform: 'ios', appId: 'app-id', instagramReady: true };
const photo = { kind: 'photo', uri: 'file:///p.jpg' };
const teal = { kind: 'solid', color: 'teal' };
const clear = { kind: 'clear' };

test('share row keeps the spec order and shows every action on a ready phone', () => {
  assert.deepEqual(shareRow(phone), ['share', 'sticker', 'instagram', 'save', 'link']);
  assert.deepEqual([...SHARE_ACTION_ORDER], ['share', 'sticker', 'instagram', 'save', 'link']);
  assert.deepEqual(shareRow({ ...phone, platform: 'android' }), ['share', 'sticker', 'instagram', 'save', 'link']);
});

test('Instagram is hidden without an app id, on web, or when Instagram is not installed', () => {
  assert.equal(showInstagram({ ...phone, appId: '' }), false);
  assert.equal(showInstagram({ ...phone, platform: 'web' }), false);
  assert.equal(showInstagram({ ...phone, instagramReady: false }), false);
  assert.deepEqual(shareRow({ ...phone, appId: '' }), ['share', 'sticker', 'save', 'link']);
  assert.deepEqual(shareRow({ ...phone, platform: 'web' }), ['share', 'save']);
});

test('Copy link is last and is hidden on web, where the card cannot be exported to a file', () => {
  assert.equal(shareRow(phone).at(-1), 'link');
  assert.equal(shareRow({ ...phone, platform: 'web' }).includes('link'), false);
  assert.equal(SHARE_ACTION_LABEL.link, 'Copy link');
});

test('metaAppId trims and treats missing as empty', () => {
  assert.equal(metaAppId(undefined), '');
  assert.equal(metaAppId(null), '');
  assert.equal(metaAppId('   '), '');
  assert.equal(metaAppId(' 123 '), '123');
});

test('the filled button follows the background', () => {
  const row = shareRow(phone);
  assert.equal(primaryAction(clear, row), 'sticker');
  assert.equal(primaryAction(photo, row), 'instagram');
  assert.equal(primaryAction(teal, row), 'instagram');
  assert.equal(primaryAction(teal, shareRow({ ...phone, instagramReady: false })), 'share');
  assert.equal(primaryAction(clear, shareRow({ ...phone, platform: 'web' })), 'share');
});

test('Copy sticker needs the off-screen Clear render only for photo and colour cards', () => {
  assert.equal(stickerNeedsOffscreen(clear), false);
  assert.equal(stickerNeedsOffscreen(photo), true);
  assert.equal(stickerNeedsOffscreen(teal), true);
});

test('Story payload: photo and colour as background image, clear as sticker over the two greens', () => {
  assert.deepEqual(storyPayload(photo, 'file:///c.jpg', 'id'), {
    appId: 'id', backgroundImage: 'file:///c.jpg', backgroundTopColor: STORY_TOP_COLOR, backgroundBottomColor: STORY_BOTTOM_COLOR,
  });
  assert.equal(storyPayload(teal, 'file:///c.jpg', 'id').stickerImage, undefined);
  const sticker = storyPayload(clear, 'file:///c.png', 'id');
  assert.equal(sticker.stickerImage, 'file:///c.png');
  assert.equal(sticker.backgroundImage, undefined);
  assert.equal(STORY_TOP_COLOR, '#0E3B35');
  assert.equal(STORY_BOTTOM_COLOR, '#0F1A18');
});
