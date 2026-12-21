import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { fitName, MAINLAND_BOX, ordinalSuffix, outlineCodes, rarityCopy, shapeBox, shapeD, shortName, tallyLayout } from './geo/countryShapes.ts';

const visited = JSON.parse(readFileSync(new URL('./geo/fixtureVisited.json', import.meta.url), 'utf8')).features;
const shape = (code) => visited.find((f) => f.properties.code === code);

test('rarity copy: rare under 25%, company from 25%, hidden when null', () => {
  assert.equal(rarityCopy(11), 'Only 11% of Vyago travellers have been here');
  assert.equal(rarityCopy(24.9), 'Only 24% of Vyago travellers have been here');
  assert.equal(rarityCopy(25), 'You join 25% of Vyago travellers here');
  assert.equal(rarityCopy(0), 'Only 1% of Vyago travellers have been here');
  assert.equal(rarityCopy(null), null);
  assert.equal(rarityCopy(undefined), null);
});

test('ordinal suffixes', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 25, 101, 111, 112].map(ordinalSuffix),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '25th', '101st', '111th', '112th']);
});

test('mainland boxes leave out far territories; other countries fall back to their geometry', () => {
  const fr = shapeBox('FR', shape('FR'));
  assert.deepEqual(fr, MAINLAND_BOX.FR);
  const us = shapeBox('us', shape('US'));
  assert.ok(us[0][0] > -130 && us[1][1] < 50, 'lower 48 only');
  const no = shapeBox('NO', shape('NO'));
  assert.ok(no[1][1] < 72, 'no Svalbard');
  const pt = shapeBox('PT', shape('PT'));
  assert.ok(pt[0][0] > -10, 'no Azores or Madeira');
  const jp = shapeBox('JP', shape('JP'));
  assert.ok(jp[0][0] > 120 && jp[1][0] < 150 && jp[1][1] - jp[0][1] > 10, 'Japan from its own geometry');
});

test('shapes fit their box and draw', () => {
  for (const code of ['FR', 'US', 'JP', 'NO']) {
    const d = shapeD(code, shape(code), 120, 120);
    assert.ok(d.startsWith('M') && d.length > 50, code);
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
    assert.ok(nums.every((v) => v >= -2 && v <= 122), `${code} stays inside the tile`);
  }
  assert.equal(shapeD('FR', undefined, 120, 120), '');
});

test('long names: size steps, then two lines, then the short name', () => {
  assert.deepEqual(fitName('Japan', 'Japan', 600, [200, 150, 112], true), { lines: ['JAPAN'], size: 200 });
  assert.deepEqual(fitName('Switzerland', 'Switzerland', 600, [200, 150, 112], true).size, 112);
  assert.deepEqual(fitName('Papua New Guinea', 'Papua N. Guinea', 600, [200, 150, 112], true).lines, ['PAPUA NEW', 'GUINEA']);
  const bh = fitName('Bosnia and Herzegovina', shortName('BA', 'Bosnia and Herzegovina'), 600, [200, 150, 112], true);
  assert.deepEqual(bh, { lines: ['BOSNIA & HERZ.'], size: 112 });
  assert.equal(shortName('fr', 'France'), 'France');
});

test('tally: up to 25 tiles, then last 24 and "+N more", dots over 60, new country last', () => {
  const codes = Array.from({ length: 25 }, (_, i) => `C${i}`);
  const small = tallyLayout(codes, 'C3');
  assert.equal(small.tiles.length, 25);
  assert.deepEqual(small.tiles.at(-1), { code: 'C3', isNew: true });
  assert.equal(small.more, 0);
  const forty = Array.from({ length: 40 }, (_, i) => `D${i}`);
  const mid = tallyLayout(forty, 'D39');
  assert.equal(mid.tiles.length, 24);
  assert.equal(mid.more, 16);
  assert.equal(mid.tiles[0].code, 'D16');
  assert.ok(mid.outlines);
  const many = tallyLayout(Array.from({ length: 70 }, (_, i) => `E${i}`), 'E69');
  assert.equal(many.outlines, false);
  assert.equal(many.more, 46);
  assert.deepEqual(outlineCodes(Array.from({ length: 70 }, (_, i) => `E${i}`), 'e69'), ['E69']);
  assert.equal(outlineCodes(forty, 'D39').length, 24);
});
