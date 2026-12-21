/**
 * Country outlines for Country Fill, from GET /geo/countries. The server marks them immutable,
 * so each code is fetched once and kept in memory and AsyncStorage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FeatureCollection, Geometry } from 'geojson';

import { api } from '@/lib/api';

import type { CountryFeature } from './projection';

const KEY = 'share:geo:v1:';
const memory = new Map<string, CountryFeature>();

export async function loadOutlines(codes: string[], token: string | null): Promise<CountryFeature[]> {
  const want = [...new Set(codes.map((c) => c.toUpperCase()))].filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 60);
  const missing = want.filter((c) => !memory.has(c));
  if (missing.length) {
    const stored = await AsyncStorage.multiGet(missing.map((c) => KEY + c)).catch(() => [] as readonly [string, string | null][]);
    for (const [k, v] of stored) {
      if (v) memory.set(k.slice(KEY.length), JSON.parse(v) as CountryFeature);
    }
  }
  const fetchCodes = want.filter((c) => !memory.has(c));
  if (fetchCodes.length) {
    const fc = await api<FeatureCollection<Geometry, { code: string; name: string }>>(`/geo/countries?codes=${fetchCodes.join(',')}`, { token });
    const pairs: [string, string][] = [];
    for (const f of fc.features) {
      memory.set(f.properties.code, f);
      pairs.push([KEY + f.properties.code, JSON.stringify(f)]);
    }
    void AsyncStorage.multiSet(pairs).catch(() => {});
  }
  return want.map((c) => memory.get(c)).filter((f): f is CountryFeature => !!f);
}
