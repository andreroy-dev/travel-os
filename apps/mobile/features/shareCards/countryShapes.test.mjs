import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { fitName, MAINLAND_BOX, ordinalSuffix, outlineCodes, rarityCopy, shapeBox, shapeD, shortName, tallyLayout, textWidth } from './geo/countryShapes.ts';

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
  assert.deepEqual(fitName('Japan', 'Japan', 700, [200, 150, 112], true), { lines: ['JAPAN'], size: 200 });
  // JAPAN at 200 is 642 px in Archivo SemiCondensed ExtraBold: too wide for 600, so it steps down.
  assert.deepEqual(fitName('Japan', 'Japan', 600, [200, 150, 112], true), { lines: ['JAPAN'], size: 150 });
  assert.ok(fitName('Switzerland', 'Switzerland', 600, [200, 150, 112], true).size <= 112);
  assert.deepEqual(fitName('Papua New Guinea', 'Papua N. Guinea', 700, [200, 150, 112], true).lines, ['PAPUA NEW', 'GUINEA']);
  assert.deepEqual(fitName('Papua New Guinea', 'Papua N. Guinea', 600, [200, 150, 112], true).lines, ['PAPUA N.', 'GUINEA']);
  const bh = fitName('Bosnia and Herzegovina', shortName('BA', 'Bosnia and Herzegovina'), 600, [200, 150, 112], true);
  assert.deepEqual(bh, { lines: ['BOSNIA', '& HERZ.'], size: 112 });
  assert.equal(shortName('fr', 'France'), 'France');
});

test('title widths come from the font: never narrower than the real advance widths', () => {
  // Sums of hmtx advances (1/1000 em) of ArchivoSemiCondensed-ExtraBold.ttf.
  const real = { JAPAN: 3212, 'BOSNIA & HERZ.': 7584, 'Bosnia & Herz.': 6536, WWWW: 3552 };
  for (const [text, units] of Object.entries(real)) {
    assert.ok(textWidth(text, 1000) >= units, text);
    assert.ok(textWidth(text, 1000) <= units * 1.1, `${text} not wildly over`);
  }
  // Accented letters measure as their base letter.
  assert.equal(textWidth('CÔTE', 100), textWidth('COTE', 100));
});

// Name boxes as the templates size them: [max width, size steps, caps].
const NAME_BOXES = {
  'stamp 9x16': [716, [200, 150, 112], true],
  'stamp 4x5': [616, [200, 150, 112], true],
  'stamp 1x1': [516, [150, 112, 90], true],
  // Unlock: card width minus the measured "#{n}" and a 40 gap; worst case is a three-digit country number.
  'unlock 9x16 / 4x5': [476, [190, 150, 112], false],
  'unlock 1x1': [597, [140, 112, 90], false],
  'tally 9x16 / 4x5': [676, [104, 83, 69], false],
  'tally 1x1': [741, [78, 62, 51], false],
};
const LONG_NAMES = [
  ['JP', 'Japan'],
  ['BA', 'Bosnia and Herzegovina'],
  ['GS', 'South Georgia and the South Sandwich Islands'],
  ['HM', 'Heard Island and McDonald Islands'],
  ['IO', 'British Indian Ocean Territory'],
  ['CF', 'Central African Republic'],
  ['CD', 'Democratic Republic of the Congo'],
  ['MP', 'Northern Mariana Islands'],
  ['VC', 'Saint Vincent and the Grenadines'],
  ['LI', 'Liechtenstein'],
  ['TM', 'Turkmenistan'],
  ['CI', "Côte d'Ivoire"],
];

test('country names fit their box on every format, so nothing is cut off with an ellipsis', () => {
  for (const [box, [width, steps, caps]] of Object.entries(NAME_BOXES)) {
    for (const [code, name] of LONG_NAMES) {
      const label = box.startsWith('tally') ? `${name} is #41` : name;
      const short = box.startsWith('tally') ? `${shortName(code, name)} is #41` : shortName(code, name);
      const fit = fitName(label, short, width, steps, caps);
      assert.ok(fit.lines.length <= 2, `${box}: ${name} uses at most two lines`);
      assert.ok(fit.size > 0 && fit.size <= steps[0], `${box}: ${name} size`);
      for (const line of fit.lines) assert.ok(textWidth(line, fit.size) <= width, `${box}: "${line}" at ${fit.size} fits ${width}`);
    }
  }
  // The short forms from the bug report fit whole (wrapping at a space when that keeps them bigger).
  for (const [text, width, steps, caps] of [['Bosnia & Herz.', 716, [200, 150, 112], true], ['Bosnia & Herz.', 546, [190, 150, 112], false], ['Bosnia & Herz.', 516, [150, 112, 90], true]]) {
    const fit = fitName(text, text, width, steps, caps);
    assert.equal(fit.lines.join(' '), caps ? text.toUpperCase() : text);
    for (const line of fit.lines) assert.ok(textWidth(line, fit.size) <= width, `${line} @ ${fit.size}`);
  }
  assert.deepEqual(fitName('Japan', 'Japan', 616, [200, 150, 112], true), { lines: ['JAPAN'], size: 150 });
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
