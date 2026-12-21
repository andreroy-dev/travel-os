import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  barLength, bigNumberCopy, dotScale, busiestMonth, chartTitle, dashes, daysInMonth, knobX, monthHeights, shortName, splitName, spotlightCopy,
  fitNumberSize, numberTextWidth, spotlightFactSize, wrapNumberText, traitEnds, wrappedExportId, wrappedAvailable,
} from './wrapped.ts';
import { exportFileName } from './logic.ts';

const wrapped2026 = {
  year: 2026, countries: 6, cities: 17, daysAway: 58, trips: 4,
  topDestinations: [{ countryName: 'Japan', days: 10 }, { countryName: 'Portugal', days: 9 }, { countryName: 'Iceland', days: 7 }, { countryName: 'Türkiye', days: 4 }, { countryName: 'Spain', days: 4 }],
  daysPerMonth: [0, 3, 0, 14, 2, 0, 9, 11, 0, 5, 7, 7],
  personality: { name: 'The Slow Explorer', line: '3.1 nights per city · trains over flights 7 to 3', traits: [] },
};

test('busiest month is the largest, earliest on a tie, -1 for an empty year', () => {
  assert.equal(busiestMonth(wrapped2026.daysPerMonth), 3);
  assert.equal(busiestMonth([0, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 1);
  assert.equal(busiestMonth(Array(12).fill(0)), -1);
});

test('days in month handles leap years', () => {
  assert.equal(daysInMonth(2026, 3), 30);
  assert.equal(daysInMonth(2028, 1), 29);
  assert.equal(daysInMonth(2026, 1), 28);
});

test('Wrapped is only available 1 November to 31 December', () => {
  assert.deepEqual(wrappedAvailable(new Date(2026, 9, 31)), { available: false, year: 2026 });
  assert.deepEqual(wrappedAvailable(new Date(2026, 10, 1)), { available: true, year: 2026 });
  assert.deepEqual(wrappedAvailable(new Date(2026, 11, 31, 23, 59)), { available: true, year: 2026 });
  assert.deepEqual(wrappedAvailable(new Date(2027, 0, 1)), { available: false, year: 2027 });
});

test('bar and histogram scaling', () => {
  assert.equal(barLength(10, 10, 500), 500);
  assert.equal(barLength(4, 10, 500), 200);
  assert.equal(barLength(0, 10, 500), 0);
  assert.equal(barLength(1, 1000, 500), 12);
  const h = monthHeights(wrapped2026.daysPerMonth, 640);
  assert.equal(h.length, 12);
  assert.equal(h[3], 584);
  assert.equal(h[0], 0);
  assert.equal(h[7], Math.round((11 / 14) * 584));
  assert.deepEqual(monthHeights(Array(12).fill(0), 300), Array(12).fill(0));
});

test('dashes mark only the current card', () => {
  assert.deepEqual(dashes(2), [false, false, true, false]);
});

test('Big Number copy for the four cards', () => {
  assert.deepEqual(bigNumberCopy(wrapped2026, 0), { kicker: 'This year you went to', fact: '6', accent: ['countries'], meta: 'and 17 cities over 58 days away' });
  assert.deepEqual(bigNumberCopy(wrapped2026, 1), { kicker: 'You kept coming back to', fact: 'Japan', accent: [], meta: '10 days · more than anywhere else' });
  assert.deepEqual(bigNumberCopy(wrapped2026, 2), { kicker: 'Your busiest month', fact: 'April', accent: [], meta: '14 of 30 days on the road' });
  assert.deepEqual(bigNumberCopy(wrapped2026, 3).accent, ['The Slow', 'Explorer']);
  const one = { ...wrapped2026, countries: 1, cities: 1, daysAway: 1, topDestinations: [{ countryName: 'Spain', days: 4 }, { countryName: 'Italy', days: 4 }] };
  assert.equal(bigNumberCopy(one, 0).meta, 'and 1 city over 1 day away');
  assert.deepEqual(bigNumberCopy(one, 0).accent, ['country']);
  assert.equal(bigNumberCopy(one, 1).meta, '4 days');
});

test('Spotlight copy and fact size', () => {
  assert.deepEqual(spotlightCopy(wrapped2026, 0), { label: 'countries', fact: '6', meta: '17 cities · 58 days away' });
  assert.deepEqual(spotlightCopy(wrapped2026, 1), { label: 'top destination', fact: 'Japan', meta: '10 days' });
  assert.deepEqual(spotlightCopy(wrapped2026, 2), { label: 'busiest month', fact: 'April', meta: '14 days on the road' });
  assert.equal(spotlightCopy(wrapped2026, 3).fact, 'Slow Explorer');
  assert.equal(spotlightFactSize('Japan'), 320);
  assert.equal(spotlightFactSize('Portugal'), 190);
  assert.equal(shortName('The City Hopper'), 'City Hopper');
});

test('Spotlight year and fact are sized to fit their width on every format', () => {
  // Inner widths: 1080 minus the side margins (72 at 9:16 and 4:5, 64 at 1:1).
  const formats = [{ width: 936, k: 1, year: 520 }, { width: 936, k: 260 / 320, year: 400 }, { width: 952, k: 210 / 320, year: 330 }];
  const facts = ['6', 'Japan', 'April', 'September', 'Slow Explorer', 'Weekend Warrior', 'Bosnia and Herzegovina', 'Saint Vincent and the Grenadines'];
  for (const f of formats) {
    const year = fitNumberSize('2026', f.year, f.width);
    assert.ok(year <= f.year);
    assert.ok(numberTextWidth('2026', year) <= f.width, `year ${year} fits ${f.width}`);
    for (const fact of facts) {
      const size = spotlightFactSize(fact, 320 * f.k, 190 * f.k, f.width);
      assert.ok(size > 0 && size <= (fact.length > 6 ? 190 : 320) * f.k, `${fact} keeps the spec size as a cap`);
      const lines = wrapNumberText(fact, size, f.width);
      assert.ok(lines.length <= 2, `${fact} wraps to at most two lines`);
      for (const line of lines) assert.ok(numberTextWidth(line, size) <= f.width, `${line} at ${size} fits ${f.width}`);
    }
  }
  // The 9:16 year at the spec 520 is wider than the card (4 digits ≈ 0.49 em each), so it must shrink.
  assert.ok(fitNumberSize('2026', 520, 936) < 520);
  // Short facts keep the spec sizes.
  assert.equal(spotlightFactSize('Japan', 320, 190, 936), 320);
  // As in the design, "Slow Explorer" keeps 190 and wraps onto two lines.
  assert.equal(spotlightFactSize('Slow Explorer', 320, 190, 936), 190);
  assert.deepEqual(wrapNumberText('Slow Explorer', 190, 936), ['Slow', 'Explorer']);
  // Real advance widths of the number font, in 1/1000 em: "2026" is 487+495+487+489.
  assert.ok(numberTextWidth('2026', 1000) >= 1958);
});

test('chart titles and trait tracks', () => {
  assert.equal(chartTitle(wrapped2026, 0), '6 countries, 17 cities');
  assert.equal(chartTitle(wrapped2026, 1), 'Japan, by a stretch');
  assert.equal(chartTitle(wrapped2026, 2), 'April was the big one');
  assert.equal(chartTitle(wrapped2026, 3), 'The Slow Explorer');
  assert.deepEqual(traitEnds('Pace'), ['Fast', 'Slow']);
  assert.deepEqual(traitEnds('Getting around'), ['Fly-first', 'Rail-first']);
  assert.deepEqual(traitEnds('Days out'), ['Late starts', 'Early starts']);
  assert.equal(knobX(0, 800), 20);
  assert.equal(knobX(1, 800), 780);
  assert.equal(knobX(1.5, 800), 780);
  assert.equal(knobX(0.5, 800), 400);
  assert.deepEqual(splitName('Weekender'), ['Weekender', '']);
});

test('each Wrapped card exports under its own file name with no personal data', () => {
  const name = exportFileName('wrapped', wrappedExportId('wrapped.bigNumber', 0), '9x16', { kind: 'solid', color: 'teal' });
  assert.equal(name, 'vyago-wrapped-bignumber-card1-9x16.jpg');
  assert.equal(exportFileName('wrapped', wrappedExportId('wrapped.chart', 3), '1x1', { kind: 'clear' }), 'vyago-wrapped-chart-card4-1x1.png');
});

test('dot count scale fits every dot in the chart box', () => {
  assert.equal(dotScale(6, 17, 936, 640), 1);
  assert.ok(dotScale(6, 17, 952, 300) < 1);
  assert.ok(dotScale(60, 300, 936, 640) < 0.5);
  assert.equal(dotScale(0, 0, 936, 640), 1);
});
