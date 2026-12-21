import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  blend, brightestInRgba, contrast, coverZoneRect, greyForLuminance, luminance, scrimAlphaFromPixels, scrimKey, cityCode, dateRange, DEFAULT_TOGGLES, exportFileName, hexToRgb, metaLine, PHOTO_LABEL,
  percentileBrightest, routeStrip, scrimAlpha, SCRIM_FALLBACK, SCRIM_FLOOR, titleSize, toggleStat, visibleStats, WHITE,
} from './logic.ts';

const tripLisbonTokyo = {
  tripId: 'fixture-lis-tyo', title: 'Lisbon to Tokyo', startDate: '2026-04-03', endDate: '2026-04-16',
  days: 14, nights: 13, countries: 3, cities: 6, flights: 2, distanceKm: 12610, status: 'verified',
  stops: [
    { city: 'Lisbon', countryCode: 'PT', countryName: 'Portugal', lat: 38.72, lon: -9.14, nights: 2 },
    { city: 'Istanbul', countryCode: 'TR', countryName: 'Türkiye', lat: 41.01, lon: 28.98, nights: 2 },
    { city: 'Tokyo', countryCode: 'JP', countryName: 'Japan', lat: 35.68, lon: 139.69, nights: 4 },
    { city: 'Kyoto', countryCode: 'JP', countryName: 'Japan', lat: 35.01, lon: 135.77, nights: 3 },
    { city: 'Nara', countryCode: 'JP', countryName: 'Japan', lat: 34.68, lon: 135.8, nights: 0 },
    { city: 'Osaka', countryCode: 'JP', countryName: 'Japan', lat: 34.69, lon: 135.5, nights: 2 },
  ],
};
const tripPorto = {
  tripId: 'fixture-porto', title: 'Weekend in Porto', startDate: '2026-03-06', endDate: '2026-03-08',
  days: 3, nights: 2, countries: 1, cities: 1, flights: 0, distanceKm: 313, status: 'verified',
  stops: [{ city: 'Porto', countryCode: 'PT', countryName: 'Portugal', lat: 41.15, lon: -8.61, nights: 2 }],
};

test('title fit steps down at 18 and 30 characters', () => {
  assert.equal(titleSize('Lisbon to Tokyo', 132), 132);
  assert.equal(titleSize('A long trip around Japan', 132), 103);
  assert.equal(titleSize('Two weeks between Kyoto, Osaka and Nara', 132), 84);
});

test('date ranges', () => {
  assert.equal(dateRange('2026-04-03', '2026-04-16'), '3 – 16 Apr 2026');
  assert.equal(dateRange('2026-03-28', '2026-04-02'), '28 Mar – 2 Apr 2026');
  assert.equal(dateRange('2025-12-30', '2026-01-02'), '30 Dec 2025 – 2 Jan 2026');
  assert.equal(dateRange(null, null), '');
});

test('default stats on the sample trip, and the meta line', () => {
  assert.deepEqual(visibleStats(tripLisbonTokyo, DEFAULT_TOGGLES), ['days', 'countries', 'cities', 'distance']);
  assert.equal(metaLine(tripLisbonTokyo, DEFAULT_TOGGLES), '3 – 16 Apr 2026 · 13 nights · 2 flights');
});

test('a fifth stat is refused, and one can be swapped after turning another off', () => {
  assert.equal(toggleStat(tripLisbonTokyo, DEFAULT_TOGGLES, 'flights'), null);
  const off = toggleStat(tripLisbonTokyo, DEFAULT_TOGGLES, 'cities');
  const on = toggleStat(tripLisbonTokyo, off, 'flights');
  assert.deepEqual(visibleStats(tripLisbonTokyo, on), ['days', 'countries', 'distance', 'flights']);
});

test('one-city trip hides counts of 1 and zero, and names the country in the meta line', () => {
  assert.deepEqual(visibleStats(tripPorto, DEFAULT_TOGGLES), ['days', 'distance']);
  assert.equal(metaLine(tripPorto, DEFAULT_TOGGLES), '6 – 8 Mar 2026 · 2 nights · Portugal');
});

test('route strip codes match the design', () => {
  assert.deepEqual(routeStrip(tripLisbonTokyo.stops).map((s) => s.code), ['LIS', 'IST', 'TYO', 'KYO', 'NAR', 'OSA']);
  assert.equal(cityCode('São Tomé'), 'SAO');
});

test('route strip caps at 6 codes with a +N for the shortest stays', () => {
  const stops = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'].map((city, i) => ({
    city, countryCode: 'XX', countryName: 'X', lat: 0, lon: 0, nights: [1, 5, 0, 4, 3, 0, 2, 1][i],
  }));
  const strip = routeStrip(stops);
  assert.equal(strip.filter((s) => s.kind === 'code').length, 6);
  assert.deepEqual(strip, [
    { kind: 'code', code: 'ALP' }, { kind: 'code', code: 'BRA' }, { kind: 'more', count: 1 }, { kind: 'code', code: 'DEL' },
    { kind: 'code', code: 'ECH' }, { kind: 'more', count: 1 }, { kind: 'code', code: 'GOL' }, { kind: 'code', code: 'HOT' },
  ]);
});

test('scrim keeps labels at 4.5:1 and white numbers at 3:1 over any pixel, with the 0.35 floor', () => {
  for (const hex of ['#FFFFFF', '#F0E6C8', '#87CEEB', '#808080', '#202020', '#000000']) {
    const px = hexToRgb(hex);
    const a = scrimAlpha(px);
    assert.ok(a >= SCRIM_FLOOR);
    assert.ok(contrast(PHOTO_LABEL, blend(px, a)) >= 4.5, hex);
    assert.ok(contrast(WHITE, blend(px, a)) >= 3, hex);
  }
  assert.equal(scrimAlpha([0, 0, 0]), SCRIM_FLOOR);
  assert.equal(scrimAlpha(null), SCRIM_FALLBACK);
  // The worst case (pure white) needs about the spec's fallback value.
  assert.ok(Math.abs(scrimAlpha([255, 255, 255]) - SCRIM_FALLBACK) <= 0.02);
});

test('95th percentile ignores a few blown-out pixels', () => {
  const pixels = [...Array(99).fill([40, 40, 40]), [255, 255, 255]];
  assert.deepEqual(percentileBrightest(pixels), [40, 40, 40]);
});

test('export file names never carry trip details', () => {
  assert.equal(exportFileName('trip', 'trip.ledger', '9x16', { kind: 'photo', uri: 'x' }), 'vyago-trip-ledger-9x16.jpg');
  assert.equal(exportFileName('trip', 'trip.routePoster', '1x1', { kind: 'clear' }), 'vyago-trip-routeposter-1x1.png');
});

test('route map fits every stop inside the box, west to east', async () => {
  const { projectStops, routePath } = await import('./maps.ts');
  const pts = projectStops(tripLisbonTokyo.stops, 936, 470);
  assert.equal(pts.length, 6);
  for (const p of pts) {
    assert.ok(p.x >= 0 && p.x <= 936 && p.y >= 0 && p.y <= 470, JSON.stringify(p));
  }
  assert.ok(pts[0].x < pts[1].x && pts[1].x < pts[2].x);
  assert.match(routePath(pts), /^M[\d.]+ [\d.]+( Q[\d. ]+){5}$/);
  // One city is centred and draws no line.
  const one = projectStops(tripPorto.stops, 936, 470);
  assert.equal(one.length, 1);
  assert.equal(routePath(one), '');
});

// Spec 7 samples, measured from the design kit's photo-landscape.jpg / photo-portrait.jpg (270 px wide,
// 9x16 card, Ledger zone 0.40): the 95th-percentile pixel of each text zone.
const LANDSCAPE_P95 = [244, 198, 150]; // bright sunset, luminance ≈ 0.62
const PORTRAIT_P95 = [93, 97, 103]; // shaded street, luminance ≈ 0.12

test('scrim matches the spec samples: landscape about 0.59, portrait the 0.35 floor', () => {
  assert.ok(Math.abs(luminance(LANDSCAPE_P95) - 0.618) < 0.005);
  assert.ok(Math.abs(scrimAlpha(LANDSCAPE_P95) - 0.59) <= 0.01);
  assert.equal(scrimAlpha(PORTRAIT_P95), SCRIM_FLOOR);
  // The portrait zone needs no scrim at all before the floor.
  assert.ok(contrast(PHOTO_LABEL, PORTRAIT_P95) >= 4.5 && contrast(WHITE, PORTRAIT_P95) >= 3);
  // Same answer from a luminance alone, via the matching grey.
  assert.ok(Math.abs(luminance(greyForLuminance(0.618)) - 0.618) < 0.005);
  assert.equal(scrimAlpha(greyForLuminance(0.12)), SCRIM_FLOOR);
});

test('cover crop zone matches contentFit cover', () => {
  // Landscape 270x180 on a 1080x1920 card: full height, centred width 101.25 px.
  assert.deepEqual(coverZoneRect(270, 180, 1080, 1920, 0.4), { x: 84, y: 72, width: 102, height: 108 });
  // Portrait 270x405 on a square card: full width, centred height 270 px, zone from 0.22.
  assert.deepEqual(coverZoneRect(270, 405, 1080, 1080, 0.22), { x: 0, y: 126, width: 270, height: 212 });
  assert.equal(coverZoneRect(0, 180, 1080, 1920, 0.4), null);
});

function rgbaImage(w, h, pick) {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const [r, g, b] = pick(x, y);
    out.set([r, g, b, 255], (y * w + x) * 4);
  }
  return out;
}

test('measured alpha reads only the text zone and the 95th percentile', () => {
  const card = { width: 1080, height: 1920 };
  // White sky above the zone must not count; the zone is the landscape sample colour.
  const img = rgbaImage(270, 180, (_x, y) => (y < 72 ? [255, 255, 255] : LANDSCAPE_P95));
  assert.ok(Math.abs(scrimAlphaFromPixels(img, 270, 180, card, 0.4) - 0.59) <= 0.01);
  // A few blown highlights (under 5%) in a dark zone keep the floor.
  const dark = rgbaImage(100, 100, (x, y) => (x === 0 && y % 10 === 0 ? [255, 255, 255] : PORTRAIT_P95));
  assert.deepEqual(brightestInRgba(dark, 100, { x: 0, y: 0, width: 100, height: 100 }), PORTRAIT_P95);
  assert.equal(scrimAlphaFromPixels(dark, 100, 100, { width: 1080, height: 1080 }, 0.22), SCRIM_FLOOR);
});

test('measurement failures fall back to 0.68 and memo keys separate format and zone', () => {
  const card = { width: 1080, height: 1080 };
  assert.equal(scrimAlphaFromPixels(null, 10, 10, card, 0.3), SCRIM_FALLBACK);
  assert.equal(scrimAlphaFromPixels(new Uint8Array(12), 10, 10, card, 0.3), SCRIM_FALLBACK);
  assert.equal(scrimAlphaFromPixels(new Uint8Array(400), 10, 10, card, 1), SCRIM_FALLBACK);
  assert.notEqual(scrimKey('file:///a.jpg', '9x16', 0.4), scrimKey('file:///a.jpg', '4x5', 0.4));
  assert.notEqual(scrimKey('file:///a.jpg', '9x16', 0.4), scrimKey('file:///a.jpg', '9x16', 0.3));
});
