import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { buildGeometry, collapseDots, cropBox, pickLabels, routeD, fitProjection, unwrapLons, LEG_POINTS } from './geo/projection.ts';

const land = JSON.parse(readFileSync(new URL('./geo/land-110m.json', import.meta.url), 'utf8'));
const outlines = JSON.parse(readFileSync(new URL('./geo/fixtureCountries.json', import.meta.url), 'utf8')).features;
const route = [
  { name: 'Lisbon', lat: 38.72, lon: -9.14 },
  { name: 'Istanbul', lat: 41.01, lon: 28.98 },
  { name: 'Tokyo', lat: 35.68, lon: 139.69 },
  { name: 'Kyoto', lat: 35.01, lon: 135.77 },
  { name: 'Nara', lat: 34.68, lon: 135.8 },
  { name: 'Osaka', lat: 34.69, lon: 135.5 },
];

test('crop box: 10% padding and a 30 degree minimum width', () => {
  const [[w], [e]] = cropBox([[-8.61, 41.15]]);
  assert.ok(Math.abs(e - w - 36) < 1e-9);
  const [[w2], [e2]] = cropBox(route.map((c) => [c.lon, c.lat]));
  assert.ok(w2 < -9.14 && e2 > 139.69);
});

test('antimeridian: longitudes west of -150 shift east only when the span crosses the Pacific', () => {
  assert.deepEqual(unwrapLons([139.69, -157.86]), [139.69, 202.14]);
  assert.deepEqual(unwrapLons([-9.14, -74]), [-9.14, -74]);
  const g = buildGeometry({ cities: [{ name: 'Tokyo', lat: 35.68, lon: 139.69 }, { name: 'Honolulu', lat: 21.31, lon: -157.86 }], land: null, width: 936, height: 468 });
  assert.ok(g.dots[0].x < g.dots[1].x, 'Honolulu is drawn east of Tokyo');
  assert.ok(g.dots.every((d) => d.x >= 0 && d.x <= 936));
});

test('route legs: 48 interpolated points, short legs straight', () => {
  const p = fitProjection(cropBox(route.map((c) => [c.lon, c.lat])), 936, 468);
  const long = routeD(p, route.slice(0, 2));
  assert.equal(long.match(/[ML]/g).length, LEG_POINTS + 1);
  const short = routeD(p, [route[4], route[5]]);
  assert.equal(short.match(/[ML]/g).length, 2);
  assert.equal(routeD(p, route.slice(0, 1)), '');
});

test('dots closer than 14 px collapse; labels on first, first hub and last', () => {
  const dots = collapseDots([{ x: 0, y: 0, name: 'A' }, { x: 10, y: 0, name: 'B' }, { x: 40, y: 0, name: 'C' }]);
  assert.equal(dots.length, 2);
  assert.deepEqual(dots[0].members, [0, 1]);
  const g = buildGeometry({ cities: route, land, width: 936, height: 468 });
  assert.ok(g.dots.length < route.length, 'Kyoto, Nara and Osaka merge');
  assert.deepEqual(g.labels.map((l) => l.text), ['Lisbon', 'Istanbul', g.dots.at(-1).name]);
  assert.equal(pickLabels(g.dots.slice(0, 2)).length, 2);
  assert.ok(g.land.startsWith('M') && g.land.length > 1000);
  assert.ok(g.dots.every((d) => d.x > 0 && d.x < 936 && d.y > 0 && d.y < 468));
});

test('one-city trip fits the country outline', () => {
  const pt = outlines.filter((f) => f.id === 'PT');
  const g = buildGeometry({ cities: [{ name: 'Porto', lat: 41.15, lon: -8.61 }], land, countries: pt, width: 936, height: 468 });
  assert.equal(g.route, '');
  assert.equal(g.dots.length, 1);
  assert.equal(g.countries.length, 1);
  assert.ok(g.countries[0].d.length > 100);
  assert.ok(g.countries[0].width > 100, 'Portugal fills a good part of the map');
});

test('country fill: centroids inside the map, small countries flagged', () => {
  const g = buildGeometry({ cities: route, land, countries: outlines, width: 900, height: 450, fit: 'countries' });
  assert.equal(g.countries.length, 3);
  for (const c of g.countries) {
    assert.ok(c.centroid.x > 0 && c.centroid.x < 900, c.code);
    assert.equal(c.small, c.width < 14);
  }
});

test('route poster land uses the same fit as its dots', async () => {
  const { projectStops, stopsTransform } = await import('./maps.ts');
  const { geoMercator } = await import('d3-geo');
  const stops = route.map((c) => ({ city: c.name, countryCode: '', countryName: '', lat: c.lat, lon: c.lon, nights: 1 }));
  const pts = projectStops(stops, 936, 470);
  const t = stopsTransform(stops, 936, 470);
  const p = geoMercator().scale(t.scale).translate(t.translate);
  stops.forEach((s, i) => {
    const [x, y] = p([s.lon, s.lat]);
    assert.ok(Math.abs(x - pts[i].x) < 0.01 && Math.abs(y - pts[i].y) < 0.01);
  });
  assert.equal(stopsTransform([], 10, 10), null);
});

test('framing ignores far-flung islands but keeps big ones', async () => {
  const { mainland } = await import('./geo/projection.ts');
  const { geoBounds } = await import('d3-geo');
  const pt = outlines.find((f) => f.properties.code === 'PT');
  const [[w]] = geoBounds(mainland(pt));
  assert.ok(w > -10, `Portugal body starts at ${w}, Azores should be dropped`);
  const jp = outlines.find((f) => f.properties.code === 'JP');
  const [, [, n]] = geoBounds(mainland(jp));
  assert.ok(n > 44, 'Hokkaido stays in Japan');
  const g = buildGeometry({ cities: [{ name: 'Porto', lat: 41.15, lon: -8.61 }], land, countries: [pt], width: 936, height: 468 });
  const dot = g.dots[0];
  assert.ok(dot.x > 936 * 0.2 && dot.x < 936 * 0.8, `Porto dot should sit near the middle, got x=${dot.x}`);
});
