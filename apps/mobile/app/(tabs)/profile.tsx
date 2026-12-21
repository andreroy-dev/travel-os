import { type ReactNode, useCallback, useState } from 'react';
import { Platform, Pressable, Share, Switch, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { TimeZonePicker } from '@/components/Pickers';
import { ErrorNote, Muted, Screen, theme } from '@/components/ui';
import { useHapticsEnabled } from '@/lib/haptics';
import { shownEmail } from '@/lib/accountDetails';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currencyByCode } from '@/lib/currencies';
import { useSession } from '@/lib/session';
import { SHARE_CARDS } from '@/lib/flags';
import { wrappedAvailable } from '@/features/shareCards/wrapped';
import type { Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

export default function ProfileScreen() {
  useScheme();
  const [haptics, setHaptics] = useHapticsEnabled();
  const { token, user, signOut } = useSession();
  const router = useRouter();
  // Travel Wrapped (share cards, flag-gated): only offered 1 November to 31 December.
  const { available: wrappedOpen, year: wrappedYear } = wrappedAvailable(new Date());
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [timezone, setTimezone] = useState('UTC');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'export' | 'delete' | 'prefs' | null>(null);
  const [editingZone, setEditingZone] = useState(false);

  async function exportData() {
    if (!token) return;
    setBusy('export');
    try {
      const data = await api<unknown>('/users/me/export', { token });
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'travel-os-export.json';
        link.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: 'Vyago export', message: json });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export your data.');
    } finally {
      setBusy(null);
    }
  }

  async function deleteAccount() {
    if (!token) return;
    const first = await confirmAction(
      'Delete your account?',
      'This permanently deletes your Travel Spaces, bookings, itinerary, saved places and assistant history, and disconnects Gmail. It cannot be undone. Bookings with airlines and hotels are not affected.',
      'Continue',
    );
    if (!first) return;
    const second = await confirmAction('Are you sure?', 'Your account and all its data will be deleted now.', 'Delete account');
    if (!second) return;
    setBusy('delete');
    try {
      await api('/users/me', { method: 'DELETE', token });
      await signOut();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete your account.');
      setBusy(null);
    }
  }

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const preferences = await api<Preferences>('/preferences', { token });
      setPrefs(preferences);
      setTimezone(preferences.timezone);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load profile.');
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function toggleReminders(on: boolean) {
    if (!token || !prefs) return;
    const next = { ...prefs, notifications_enabled: on };
    setPrefs(next);
    try {
      setPrefs(await api<Preferences>('/preferences', { method: 'PUT', token, body: { notifications_enabled: next.notifications_enabled } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save settings.');
    }
  }

  async function savePref(body: Partial<Preferences>) {
    if (!token || !prefs) return;
    setBusy('prefs');
    try {
      setPrefs(await api<Preferences>('/preferences', { method: 'PUT', token, body }));
      setEditingZone(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save settings.');
    } finally {
      setBusy(null);
    }
  }

  const name = user?.display_name ?? 'Traveller';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  const money = currencyByCode(prefs?.home_currency ?? '');

  return (
    <Screen compactTitle="Profile" safeTop>
      {/* Who you are */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials || '?'}</Text>
        </View>
        <View style={styles.grow}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {user?.username ? <Text style={styles.handle}>@{user.username}</Text> : null}
          {user ? <Muted>{shownEmail(user) ?? 'Email kept private'}</Muted> : null}
        </View>
      </View>
      <Pressable onPress={() => router.push('/username' as never)} accessibilityRole="button" style={styles.changeName}>
        <Text style={styles.changeNameText}>{user?.username ? 'Edit name and username' : 'Pick a username'}</Text>
      </Pressable>
      <ErrorNote message={error} />

      <Group>
        <Row icon="globe" label="Language, time zone and details" onPress={() => router.push('/details' as never)} last />
      </Group>
      {SHARE_CARDS ? (
        <Group>
          <Row icon="square.and.arrow.up" label="Share" value={wrappedOpen ? 'Trips, badges, Wrapped' : 'Trips and badges'} onPress={() => router.push('/share-card' as never)} last={!wrappedOpen} />
          {wrappedOpen ? (
          <Row
            icon="sparkles"
            label={`${wrappedYear} Wrapped`}
            value="Your year in travel"
            onPress={() => router.push(`/share-card/wrapped/${wrappedYear}?entry=profile_wrapped` as never)}
            last
          />
          ) : null}
        </Group>
      ) : null}

      <Text style={styles.section}>Settings</Text>
      <Group>
        <Row icon="coloncurrencysign.circle" label="Home currency" value={`${money?.flag ?? ''} ${money?.code ?? prefs?.home_currency ?? ''}`.trim()} onPress={() => router.push('/currency' as never)} />
        <Row icon="clock" label="Time zone" value={timezone.split('/').pop()?.replace(/_/g, ' ')} onPress={() => setEditingZone(true)} />
        <Row icon="bell.badge" label="Notifications" value="Per trip, quiet hours" onPress={() => router.push('/notification-settings' as never)} />
        <Row icon="paintpalette" label="Theme" value="Light or dark" onPress={() => router.push('/appearance' as never)} />
        <Row icon="ruler" label="Units" value="Kilometres or miles" onPress={() => router.push('/units' as never)} />
        <Row icon="calendar" label="Export calendar" onPress={() => router.push('/export-calendar' as never)} last />
      </Group>
      <View style={styles.toggles}>
        <ToggleRow label="Reminders" value={prefs?.notifications_enabled !== false} onChange={toggleReminders} />
        {Platform.OS !== 'web' ? <ToggleRow label="Haptics" value={haptics} onChange={setHaptics} last /> : null}
      </View>

      <Text style={styles.section}>Connections</Text>
      <Group>
        <Row icon="envelope" label="Connections" value="Gmail or forwarding" onPress={() => router.push('/connections' as never)} last />
      </Group>

      <Text style={styles.section}>Tools</Text>
      <Group>
        <Row icon="wallet.pass" label="Currency wallet" value="Documents, contacts" onPress={() => router.push('/wallet')} />
        <Row icon="suitcase" label="Packing" onPress={() => router.push('/tools?part=packing' as never)} />
        <Row icon="clock.arrow.2.circlepath" label="Clocks" onPress={() => router.push('/tools?part=clocks' as never)} />
        <Row icon="arrow.left.arrow.right" label="Converter" onPress={() => router.push('/tools?part=converter' as never)} last />
      </Group>

      <Text style={styles.section}>Subscription</Text>
      <Group>
        <Row icon="creditcard" label="Subscription" value="Plan, AI allowance, storage" onPress={() => router.push('/plan' as never)} last />
      </Group>

      <Text style={styles.section}>Your data</Text>
      <Group>
        <Row icon="lock.shield" label="Privacy and data" value="AI, retention, access log" onPress={() => router.push('/privacy' as never)} />
        <Row icon="square.and.arrow.up" label={busy === 'export' ? 'Exporting…' : 'Export my data'} onPress={exportData} />
        <Row icon="rectangle.portrait.and.arrow.right" label="Sign out" onPress={signOut} last />
      </Group>
      <Pressable onPress={deleteAccount} disabled={busy !== null} style={styles.delete}>
        <Text style={styles.deleteLabel}>{busy === 'delete' ? 'Deleting…' : 'Delete account'}</Text>
      </Pressable>

      <TimeZonePicker
        value={timezone}
        opened={editingZone}
        onClose={() => setEditingZone(false)}
        onChange={(next) => {
          setTimezone(next);
          void savePref({ timezone: next });
        }}
      />
    </Screen>
  );
}

function ToggleRow({ label, value, onChange, last }: { label: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  useScheme();
  return (
    <View style={[styles.toggleRow, !last && styles.rowLine]}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.moss, false: theme.line }} accessibilityLabel={label} />
    </View>
  );
}

function Group({ children }: { children: ReactNode }) {
  useScheme();
  return <View style={styles.group}>{children}</View>;
}

function Row({ icon, label, value, onPress, last }: { icon?: SFSymbol; label: string; value?: string; onPress: () => void; last?: boolean }) {
  useScheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && styles.rowPressed]}>
      {icon ? (
        <View style={styles.rowIcon}>
          <SymbolView name={icon} tintColor={theme.moss} size={20} />
        </View>
      ) : null}
      <Text style={styles.rowLabel}>{label}</Text>
      {value ? (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = createStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: theme.onAccent, fontWeight: '800', fontSize: 26 },
  pencil: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 20, fontWeight: '800', color: theme.ink },
  profileLine: { color: theme.muted, fontSize: 16, lineHeight: 22 },
  chipRow: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  chipGood: { backgroundColor: theme.mossSoft, color: theme.moss, fontWeight: '700', fontSize: 13, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden' },
  chipWarn: { backgroundColor: theme.warningSoft, color: theme.warning, fontWeight: '700', fontSize: 13, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden' },
  rowIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, gap: 2 },
  name: { fontSize: 26, fontWeight: '800', color: theme.ink },
  handle: { color: theme.moss, fontWeight: '600', fontSize: 15 },
  changeName: { alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  changeNameText: { color: theme.moss, fontWeight: '700' },
  toggles: { backgroundColor: theme.card, borderRadius: 22, borderWidth: 1, borderColor: theme.line, overflow: 'hidden' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  toggleLabel: { flex: 1, color: theme.ink, fontSize: 15, fontWeight: '600' },
  pick: { color: theme.clayDeep, fontWeight: '700', fontSize: 14 },
  edit: { color: theme.moss, fontWeight: '700', fontSize: 15 },
  plan: { color: theme.moss, fontWeight: '700', fontSize: 16 },
  mailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mailDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.moss },
  mailDotOff: { backgroundColor: theme.danger },
  mailText: { flex: 1, color: theme.ink, fontWeight: '600', fontSize: 15 },
  mailOff: { color: theme.danger, fontWeight: '700', fontSize: 13 },
  section: { fontSize: 13, fontWeight: '700', color: theme.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 8 },
  group: { backgroundColor: theme.card, borderRadius: 22, borderWidth: 1, borderColor: theme.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: theme.line },
  rowPressed: { backgroundColor: theme.paper },
  rowLabel: { flex: 1, color: theme.ink, fontSize: 16, fontWeight: '700' },
  rowValue: { color: theme.muted, fontSize: 14, maxWidth: '45%' },
  chevron: { color: theme.muted, fontSize: 20 },
  delete: { alignItems: 'center', paddingVertical: 14 },
  deleteLabel: { color: theme.danger, fontWeight: '700' },
}));
