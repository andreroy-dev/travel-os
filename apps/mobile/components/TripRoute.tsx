import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { SearchPicker, type PickItem } from '@/components/SearchPicker';
import { createStyles, useScheme } from '@/components/theme';
import { ErrorNote, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { regionsOf } from '@/lib/regions';
import type { TripCity } from '@/lib/types';

function dates(city: TripCity) {
  if (city.arrive_on && city.leave_on && city.leave_on !== city.arrive_on) return `${prettyDay(city.arrive_on)} – ${prettyDay(city.leave_on)}`;
  return city.arrive_on ? prettyDay(city.arrive_on) : '';
}

/**
 * The towns the trip visits, in order. Booked stops come from bookings (a flight's arrival,
 * a hotel's town) and update by themselves; the traveller can add planned ones and remove them.
 */
export function TripRoute({
  token,
  spaceId,
  countryCode,
  version,
}: {
  token: string | null;
  spaceId: string;
  countryCode?: string | null;
  version: string;
}) {
  useScheme();
  const [cities, setCities] = useState<TripCity[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api<TripCity[]>(`/travel-spaces/${spaceId}/cities`, { token })
      .then(setCities)
      .catch(() => setCities(null));
  }, [token, spaceId, version]);

  const suggestions = useMemo<PickItem[]>(() => {
    const taken = new Set((cities ?? []).map((c) => c.name.toLowerCase()));
    return regionsOf(countryCode)
      .filter((name) => !taken.has(name.toLowerCase()))
      .map((name) => ({ key: name, label: name }));
  }, [cities, countryCode]);

  if (!cities) return null;

  async function add(item: PickItem) {
    if (!token) return;
    setPicking(false);
    setError(null);
    try {
      const next = await api<TripCity[]>(`/travel-spaces/${spaceId}/cities`, {
        method: 'POST',
        token,
        body: { name: item.label, country_code: countryCode ?? undefined },
      });
      setCities(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add that city.');
    }
  }

  async function remove(city: TripCity) {
    if (!token) return;
    const ok = await confirmAction('Remove this city?', `${city.name} will be taken off the route.`, 'Remove');
    if (!ok) return;
    try {
      await api(`/travel-spaces/${spaceId}/cities/${city.id}`, { method: 'DELETE', token });
      setCities((list) => (list ?? []).filter((c) => c.id !== city.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove that city.');
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Route</Text>
      {cities.length ? (
        <View style={styles.stops}>
          {cities.map((city, index) => (
            <View key={city.id} style={styles.stop}>
              <Text style={styles.arrow}>{index === 0 ? '●' : '→'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{city.name}</Text>
                <Muted>{[dates(city), city.source === 'manual' ? 'planned' : 'booked'].filter(Boolean).join(' · ')}</Muted>
              </View>
              {city.source === 'manual' ? (
                <PressableScale onPress={() => void remove(city)} accessibilityLabel={`Remove ${city.name} from the route`}>
                  <Text style={styles.remove}>Remove</Text>
                </PressableScale>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Muted>No cities yet. They appear as bookings arrive, or add the places you plan to visit.</Muted>
      )}
      <PressableScale onPress={() => setPicking(true)} style={styles.add} accessibilityLabel="Add a city to the route">
        <Text style={styles.addLabel}>+ Add a city</Text>
      </PressableScale>
      <ErrorNote message={error} />
      <SearchPicker
        visible={picking}
        title="Add a city"
        items={suggestions}
        allowTyped
        onPick={(item) => void add(item)}
        onClose={() => setPicking(false)}
      />
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: theme.line },
  title: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  stops: { gap: 8 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  arrow: { color: theme.moss, fontWeight: '800', width: 16, textAlign: 'center' },
  name: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  remove: { color: theme.danger, fontWeight: '600' },
  add: { alignSelf: 'flex-start', backgroundColor: theme.mossSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  addLabel: { color: theme.moss, fontWeight: '700' },
}));
