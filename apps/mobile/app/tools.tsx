import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CurrencyPicker } from '@/components/Pickers';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, ErrorNote, Field, Muted, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadCached } from '@/lib/cache';
import { useSession } from '@/lib/session';
import { lockedSpace, pickSpace, type Suggestion, withoutListed } from '@/lib/spaceLock';
import type { Booking, TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Item = { id: string; kind: string; label: string; packed: boolean };
type Quote = { home_currency: string; total: string | null; note: string; rate_date: string | null };

function zoneTime(zone: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: zone,
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return null;
  }
}

function inclusiveDays(start: string, end: string) {
  const from = new Date(`${start}T00:00:00`).getTime();
  const to = new Date(`${end}T00:00:00`).getTime();
  if (to < from) return null;
  return Math.round((to - from) / 86400000) + 1;
}

export default function ToolsScreen() {
  useScheme();
  const { space, part } = useLocalSearchParams<{ space?: string; part?: string }>();
  const view = part === 'clocks' || part === 'converter' ? part : 'packing';
  const { token } = useSession();
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  // Opened from a trip (?space=): only that trip's list, no trip picker.
  const locked = lockedSpace(space);
  const [spaceId, setSpaceId] = useState<string | null>(locked);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [homeZone, setHomeZone] = useState('UTC');
  const [zones, setZones] = useState<string[]>([]);
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState('EUR');
  const [to, setTo] = useState('INR');
  const [converted, setConverted] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<'packing' | 'document'>('packing');
  const [sheet, setSheet] = useState<'item' | 'convert' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const trips = await loadCached(`tools-trips:${token}`, () => api<TravelSpace[]>('/travel-spaces', { token }));
    const open = trips.filter((trip) => trip.status !== 'archived');
    setSpaces(open);
    const chosen = pickSpace(locked, spaceId, open.map((trip) => trip.id));
    setSpaceId(chosen);
    const preferences = await api<{ home_currency: string; timezone: string }>('/preferences', { token });
    setHomeZone(preferences.timezone);
    setTo(preferences.home_currency);
    if (!chosen) return;
    const [list, bookings] = await loadCached(`tools:${chosen}:${token}`, () =>
      Promise.all([
        api<Item[]>(`/packing?travel_space_id=${chosen}`, { token }),
        api<Booking[]>(`/bookings?travel_space_id=${chosen}`, { token }),
      ]),
    );
    setItems(list);
    setSuggestions(
      locked
        ? await api<Suggestion[]>(`/packing/suggestions?travel_space_id=${chosen}`, { token }).catch(() => [])
        : [],
    );
    setZones([...new Set(bookings.map((booking) => booking.timezone).filter((zone): zone is string => Boolean(zone)))]);
  }, [spaceId, token, locked]);

  useFocusEffect(
    useCallback(() => {
      load().catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load tools.'));
    }, [load]),
  );

  async function addItem() {
    if (!token || !spaceId) return;
    setBusy(true);
    try {
      await api('/packing', { token, body: { travel_space_id: spaceId, label, kind } });
      setLabel('');
      setSheet(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add that.');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item: Item) {
    if (!token) return;
    try {
      await api(`/packing/${item.id}`, { method: 'PATCH', token, body: { packed: !item.packed } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update that.');
    }
  }

  async function convert() {
    if (!token) return;
    setBusy(true);
    setConverted(null);
    try {
      const quote = await api<Quote>(`/fx/convert?amount=${amount}&from_currency=${from}&to_currency=${to}`, { token });
      setConverted(quote.total ? `${quote.home_currency} ${quote.total}` : quote.note);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not convert that amount.');
    } finally {
      setBusy(false);
    }
  }

  const shown = withoutListed(suggestions, items.map((item) => item.label));

  async function addSuggestion(suggestion: Suggestion) {
    if (!token || !spaceId) return;
    setSuggestions((list) => list.filter((entry) => entry.label !== suggestion.label));
    try {
      await api('/packing', { token, body: { travel_space_id: spaceId, label: suggestion.label, kind: suggestion.kind } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add that.');
      await load().catch(() => undefined);
    }
  }

  const clocks = [...new Set([homeZone, ...zones])];

  return (
    <Screen onRefresh={load}>
      <Text style={styles.heading}>{view === 'clocks' ? 'Clocks' : view === 'converter' ? 'Converter' : 'Packing'}</Text>
      {locked ? <Text style={styles.tripName}>{spaces.find((trip) => trip.id === locked)?.title}</Text> : null}
      <Muted>{view === 'clocks' ? 'Times use the zone on your profile and any zone saved on a booking.' : view === 'converter' ? 'Convert an amount using the published rate.' : 'What to pack and which documents to bring, per trip.'}</Muted>
      <ErrorNote message={error} />
      {view !== 'converter' && !locked ? (
        <View style={styles.chips}>
          {spaces.map((item) => (
            <Pressable key={item.id} onPress={() => setSpaceId(item.id)} style={[styles.chip, spaceId === item.id && styles.chipOn]}>
              <Text style={spaceId === item.id ? styles.chipOnText : styles.chipText}>{item.title}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {view === 'packing' ? (
        <>
          {items.length === 0 ? (
            <Empty icon="suitcase.fill" title="Nothing on the list yet" body="Add what to pack and the documents to bring, then tick them off as you go." />
          ) : null}
          {items.some((item) => item.kind === 'packing') ? <Text style={styles.section}>To pack</Text> : null}
          {items.filter((item) => item.kind === 'packing').map((item) => (
            <Pressable key={item.id} onPress={() => toggle(item)} style={styles.lineRow} accessibilityRole="checkbox" accessibilityState={{ checked: item.packed }}>
              <SymbolView name={item.packed ? 'checkmark.circle.fill' : 'circle'} tintColor={item.packed ? theme.moss : theme.muted} size={22} />
              <Text style={[styles.line, item.packed && styles.done]}>{item.label}</Text>
            </Pressable>
          ))}
          {items.some((item) => item.kind === 'document') ? <Text style={styles.section}>Documents to bring</Text> : null}
          {items.filter((item) => item.kind === 'document').map((item) => (
            <Pressable key={item.id} onPress={() => toggle(item)} style={styles.lineRow} accessibilityRole="checkbox" accessibilityState={{ checked: item.packed }}>
              <SymbolView name={item.packed ? 'checkmark.circle.fill' : 'circle'} tintColor={item.packed ? theme.moss : theme.muted} size={22} />
              <Text style={[styles.line, item.packed && styles.done]}>{item.label}</Text>
            </Pressable>
          ))}
          <Button label="Add an item" onPress={() => setSheet('item')} />
          {locked && shown.length > 0 ? (
            <>
              <Text style={styles.section}>From your past trips</Text>
              <Muted>Things you packed before that aren’t on this list yet.</Muted>
              {shown.map((suggestion) => (
                <View key={suggestion.label.toLowerCase()} style={styles.lineRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.line}>{suggestion.label}</Text>
                    <Muted>{suggestion.trips > 1 ? `Packed on ${suggestion.trips} trips` : `Packed for ${suggestion.from_trip}`}</Muted>
                  </View>
                  <Pressable onPress={() => void addSuggestion(suggestion)} accessibilityRole="button" accessibilityLabel={`Add ${suggestion.label}`} style={styles.chip}>
                    <Text style={styles.chipText}>Add</Text>
                  </Pressable>
                </View>
              ))}
            </>
          ) : null}
        </>
      ) : null}

      {view === 'clocks'
        ? clocks.map((zone) => (
            <View key={zone} style={styles.lineRow}>
              <Text style={styles.line}>{zone.split('/').pop()?.replaceAll('_', ' ')}</Text>
              <Text style={styles.line}>{zoneTime(zone) ?? zone}</Text>
            </View>
          ))
        : null}

      {view === 'converter' ? (
        <>
          <Button label="Convert an amount" tone="quiet" onPress={() => setSheet('convert')} />
          {converted ? <Muted>{converted}</Muted> : null}
        </>
      ) : null}

      <Sheet visible={sheet === 'item'} title="Add an item" onClose={() => setSheet(null)}>
        <Field label="Item" value={label} onChangeText={setLabel} placeholder="Charger, passport, insurance" />
        <View style={styles.chips}>
          {(['packing', 'document'] as const).map((value) => (
            <Pressable key={value} onPress={() => setKind(value)} style={[styles.chip, kind === value && styles.chipOn]}>
              <Text style={kind === value ? styles.chipOnText : styles.chipText}>{value === 'packing' ? 'Packing' : 'Document'}</Text>
            </Pressable>
          ))}
        </View>
        <Button label="Save" onPress={addItem} busy={busy} />
      </Sheet>
      <Sheet visible={sheet === 'convert'} title="Convert" onClose={() => setSheet(null)}>
        <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="10" keyboardType="decimal-pad" />
        <CurrencyPicker value={from} onChange={setFrom} />
        <CurrencyPicker value={to} onChange={setTo} />
        <Button label="Convert" onPress={convert} busy={busy} />
        {converted ? <Text style={styles.amount}>{converted}</Text> : null}
        <Muted>The rate is the same European Central Bank table used on Expenses. It refreshes every hour.</Muted>
      </Sheet>
    </Screen>
  );
}

const styles = createStyles(() => ({
  heading: { fontSize: 32, fontWeight: '800', color: theme.ink, letterSpacing: -0.4 },
  tripName: { color: theme.muted, fontSize: 16, fontWeight: '700' },
  section: { fontSize: 18, fontWeight: '700', color: theme.ink, marginTop: 8 },
  card: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 6, borderWidth: 1, borderColor: theme.line },
  amount: { color: theme.ink, fontSize: 24, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  chipText: { color: theme.ink, fontWeight: '600' },
  chipOnText: { color: theme.onAccent, fontWeight: '600' },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, backgroundColor: theme.card, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: theme.line },
  line: { color: theme.ink, fontSize: 16, fontWeight: '600', flex: 1 },
  done: { color: theme.muted, textDecorationLine: 'line-through' },
}));
