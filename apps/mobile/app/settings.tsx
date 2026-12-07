import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CurrencyPicker, TimeZonePicker } from '@/components/Pickers';
import { LANGUAGES } from '@/components/TravelProfile';
import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api, apiUrl } from '@/lib/api';
import { applyAppearance, type AppearanceChoice } from '@/lib/appearance';
import { select } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { Preferences, TravelSpace } from '@/lib/types';
import { applePlaceCardAvailable } from '@/modules/apple-place-card';
import { createStyles, useScheme } from '@/components/theme';

function Segment<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  useScheme();
  return (
    <View style={styles.segment}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} style={[styles.seg, value === o.value && styles.segOn]}>
          <Text style={[styles.segText, value === o.value && { color: theme.onAccent }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function SettingsScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [picker, setPicker] = useState<'currency' | 'zone' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      Promise.all([api<Preferences>('/preferences', { token }), api<TravelSpace[]>('/travel-spaces', { token })])
        .then(([p, s]) => {
          setPrefs(p);
          setSpaces(s);
        })
        .catch(() => setError('Could not load your settings.'));
    }, [token]),
  );

  async function save(patch: Partial<Preferences>) {
    if (!token) return;
    setError(null);
    try {
      const next = await api<Preferences>('/preferences', { method: 'PUT', token, body: patch });
      setPrefs(next);
    } catch {
      setError('Could not save that.');
    }
  }

  /** Switches the scheme at once, then saves it; puts the old one back if the save fails. */
  async function chooseAppearance(next: AppearanceChoice) {
    if (!token || !prefs) return;
    const previous = prefs.appearance ?? 'auto';
    if (next === previous) return;
    select();
    applyAppearance(next);
    setPrefs({ ...prefs, appearance: next });
    setError(null);
    try {
      setPrefs(await api<Preferences>('/preferences', { method: 'PUT', token, body: { appearance: next } }));
    } catch {
      applyAppearance(previous);
      setPrefs((p) => (p ? { ...p, appearance: previous } : p));
      setError('Could not save that.');
    }
  }

  async function exportCalendar(space: TravelSpace) {
    if (!token) return;
    setBusy(space.id);
    setError(null);
    try {
      const response = await fetch(apiUrl(`/travel-spaces/${space.id}/calendar.ics`), { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('export');
      const target = `${FileSystem.cacheDirectory}${space.title.replace(/[^\w-]+/g, '_') || 'trip'}.ics`;
      await FileSystem.writeAsStringAsync(target, await response.text());
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(target, { mimeType: 'text/calendar', UTI: 'public.calendar-event' });
      else setError('Sharing is not available on this device.');
    } catch {
      setError('Could not export that trip.');
    } finally {
      setBusy(null);
    }
  }

  if (!prefs) return <Screen>{error ? <ErrorNote message={error} /> : <Muted>Loading…</Muted>}</Screen>;
  const language = LANGUAGES.find((l) => l.value === prefs.locale)?.label ?? prefs.locale;
  return (
    <Screen>
      <Title>Settings</Title>
      {error ? <ErrorNote message={error} /> : null}
      <Card>
        <Row label="Language" value={language} />
        <Row label="Currency" value={prefs.home_currency} onPress={() => setPicker('currency')} />
        <Row label="Time zone" value={prefs.timezone} onPress={() => setPicker('zone')} />
      </Card>
      <Card>
        <Text style={styles.label}>Appearance</Text>
        <Segment<AppearanceChoice>
          value={prefs.appearance ?? 'auto'}
          options={[
            { value: 'auto', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          onChange={(appearance) => void chooseAppearance(appearance)}
        />
        <Row label="Preview and options" value="›" onPress={() => router.push('/appearance' as never)} />
      </Card>
      <Card>
        <Text style={styles.label}>Distance</Text>
        <Segment value={prefs.distance_unit ?? 'km'} options={[{ value: 'km', label: 'Kilometres' }, { value: 'mi', label: 'Miles' }]} onChange={(distance_unit) => void save({ distance_unit })} />
        <Text style={styles.label}>Prices from</Text>
        <Segment value={prefs.provider_priority ?? 'home'} options={[{ value: 'home', label: 'Home country' }, { value: 'destination', label: 'Destination' }]} onChange={(provider_priority) => void save({ provider_priority })} />
      </Card>
      {applePlaceCardAvailable() ? (
        <Card>
          <Text style={styles.label}>Labs</Text>
          <Row label="Free place photos" value="›" onPress={() => router.push('/place-card-lab' as never)} />
        </Card>
      ) : null}
      <Card>
        <Text style={styles.label}>Export to calendar</Text>
        <Muted>Download a trip as an .ics file for Apple Calendar, Google Calendar or Outlook.</Muted>
        {spaces.length === 0 ? <Muted>No trips yet.</Muted> : null}
        {spaces.map((space) => (
          <Button key={space.id} label={space.title} tone="quiet" busy={busy === space.id} onPress={() => void exportCalendar(space)} />
        ))}
      </Card>
      <CurrencyPicker value={prefs.home_currency} opened={picker === 'currency'} onClose={() => setPicker(null)} onChange={(home_currency) => void save({ home_currency })} />
      <TimeZonePicker value={prefs.timezone} opened={picker === 'zone'} onClose={() => setPicker(null)} onChange={(timezone) => void save({ timezone, timezone_auto: false })} />
    </Screen>
  );
}

function Row({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  useScheme();
  return (
    <Pressable onPress={onPress} style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={{ color: theme.muted }}>{value}</Text>
    </Pressable>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.ink, fontWeight: '700', fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  segment: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  seg: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  segOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  segText: { color: theme.ink, fontWeight: '600' },
}));
