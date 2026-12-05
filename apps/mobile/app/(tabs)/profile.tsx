import { type ReactNode, useCallback, useState } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { AccountEditor } from '@/components/AccountEditor';
import { ForwardingCard } from '@/components/ForwardingCard';
import { CurrencyPicker, TimeZonePicker } from '@/components/Pickers';
import { TravelProfile } from '@/components/TravelProfile';
import { Button, Card, ErrorNote, Muted, Screen, SwitchRow, labelize, theme } from '@/components/ui';
import { useHapticsEnabled } from '@/lib/haptics';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currencyByCode } from '@/lib/currencies';
import { accountName, connectGmail } from '@/lib/gmail';
import { useSession } from '@/lib/session';
import type { Forwarding, Integration, Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

export default function ProfileScreen() {
  useScheme();
  const [haptics, setHaptics] = useHapticsEnabled();
  const { token, user, signOut, refreshUser } = useSession();
  const [editingAccount, setEditingAccount] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const router = useRouter();
  const [gmail, setGmail] = useState<Integration | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [forwarding, setForwarding] = useState<Forwarding | null>(null);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'export' | 'delete' | 'prefs' | null>(null);
  const [editing, setEditing] = useState<'currency' | 'zone' | null>(null);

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
        await Share.share({ title: 'Travel OS export', message: json });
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
      const [integration, address, preferences] = await Promise.all([
        api<Integration>('/integrations/gmail', { token }),
        api<Forwarding>('/users/me/forwarding', { token }),
        api<Preferences>('/preferences', { token }),
      ]);
      setGmail(integration);
      setForwarding(address);
      setPrefs(preferences);
      setCurrency(preferences.home_currency);
      setTimezone(preferences.timezone);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load profile.');
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function toggleReminders() {
    if (!token || !prefs) return;
    const next = { ...prefs, notifications_enabled: !prefs.notifications_enabled };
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
      setEditing(null);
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
  const money = currencyByCode(currency);

  return (
    <Screen safeTop>
      {/* 1. Who you are */}
      {editingAccount && token && user ? (
        <Card>
          <AccountEditor
            token={token}
            user={user}
            onCancel={() => setEditingAccount(false)}
            onSaved={async () => {
              await refreshUser();
              setEditingAccount(false);
            }}
          />
        </Card>
      ) : (
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials || '?'}</Text>
          </View>
          <View style={styles.grow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {user?.username ? (
              <Text style={styles.handle}>@{user.username}</Text>
            ) : (
              <Pressable onPress={() => setEditingAccount(true)}>
                <Text style={styles.pick}>Pick a username</Text>
              </Pressable>
            )}
            <Muted>{user?.email}</Muted>
          </View>
          <Pressable onPress={() => setEditingAccount(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Edit account" style={styles.pencil}>
            <SymbolView name="pencil" tintColor={theme.ink} size={18} />
          </Pressable>
        </View>
      )}
      <ErrorNote message={error} />

      {/* 2. How you travel */}
      {prefs ? (
        <Card>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Your travel profile</Text>
            <Pressable onPress={() => router.push('/onboarding' as never)} accessibilityRole="button" hitSlop={10}>
              <Text style={styles.edit}>Edit</Text>
            </Pressable>
          </View>
          {[
            [prefs.home_country ? `Based in ${[prefs.home_city, prefs.home_country].filter(Boolean).join(', ')}` : '', prefs.passport_nationality ? `passport ${prefs.passport_nationality}` : ''],
            [prefs.travelling_party ? labelize(prefs.travelling_party) : '', prefs.group_size ? `${prefs.group_size} people` : ''],
            [prefs.budget_level ? labelize(prefs.budget_level) : '', prefs.pace ? `${prefs.pace} pace` : ''],
            [(prefs.interests ?? []).slice(0, 4).join(', '), ''],
          ]
            .map((parts) => parts.filter(Boolean).join(' · '))
            .filter(Boolean)
            .map((line) => (
              <Text key={line} style={styles.profileLine}>
                {line}
              </Text>
            ))}
          {(() => {
            const answers = [prefs.home_country, prefs.passport_nationality, prefs.travelling_party, prefs.trip_length, prefs.budget_level, prefs.nightly_spend, prefs.accommodation_preferences?.length, prefs.stay_priority, prefs.flight_stops, prefs.interests?.length, prefs.pace, prefs.climate, prefs.food_preferences?.length, prefs.provider_priority];
            const total = prefs.profile_total ?? answers.length;
            const done = prefs.profile_answered ?? answers.filter(Boolean).length;
            return (
              <View style={styles.chipRow}>
                <Text style={styles.chipGood}>{`${done} of ${total} answered`}</Text>
                {done < total ? (
                  <Pressable
                    onPress={() => router.push('/onboarding?part=more' as never)}
                    accessibilityRole="button"
                    accessibilityLabel={`Finish your profile, ${total - done} questions left`}
                    hitSlop={8}>
                    <Text style={styles.chipWarn}>{`Finish your profile (${total - done})`}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })()}
        </Card>
      ) : null}
      <Group>
        <Row icon="globe" label="Language, time zone and details" value={showDetails ? 'Hide' : 'Show'} onPress={() => setShowDetails((v) => !v)} last />
      </Group>
      {showDetails && token && prefs ? (
        <TravelProfile
          token={token}
          prefs={prefs}
          onSaved={(next) => {
            setPrefs(next);
            setTimezone(next.timezone);
          }}
          onError={setError}
        />
      ) : null}

      {/* 3. App settings */}
      <Text style={styles.section}>Settings</Text>
      <Group>
        <Row icon="coloncurrencysign.circle" label="Home currency" value={`${money?.flag ?? ''} ${money?.code ?? currency}`.trim()} onPress={() => setEditing('currency')} />
        <Row icon="clock" label="Time zone" value={timezone.split('/').pop()?.replace(/_/g, ' ')} onPress={() => setEditing('zone')} />
        <Row icon="bell" label="Reminders" value={prefs?.notifications_enabled === false ? 'Off' : 'On'} onPress={toggleReminders} />
        <Row icon="bell.badge" label="Notifications" value="Per trip, quiet hours" onPress={() => router.push('/notification-settings' as never)} />
        <Row icon="at" label="Username and who finds you" onPress={() => router.push('/username' as never)} />
        <Row icon="gearshape" label="More settings" value="Light or dark, units, calendar" onPress={() => router.push('/settings' as never)} last />
      </Group>
      {Platform.OS !== 'web' ? (
        <SwitchRow icon="iphone.radiowaves.left.and.right" title="Haptics" subtitle="Small taps when you save, settle or pick" value={haptics} onChange={setHaptics} />
      ) : null}

      {/* 4. Where bookings come from */}
      <Text style={styles.section}>Connections</Text>
      <Card>
        <Pressable onPress={() => router.push('/gmail')} style={{ gap: 6 }}>
          <Text style={styles.plan}>Gmail</Text>
          {gmail && gmail.accounts.length === 0 ? <Muted>Not connected. Connect the inbox your booking emails go to.</Muted> : null}
          {(gmail?.accounts ?? []).map((account) => (
            <View key={account.id} style={styles.mailRow}>
              <View style={[styles.mailDot, account.status !== 'connected' && styles.mailDotOff]} />
              <Text style={styles.mailText} numberOfLines={1}>
                {accountName(account.email)}
              </Text>
              {account.status !== 'connected' ? <Text style={styles.mailOff}>Reconnect</Text> : null}
            </View>
          ))}
        </Pressable>
        <Button
          label={gmail?.accounts.length ? 'Add another Gmail account' : 'Connect Gmail'}
          tone="quiet"
          busy={connecting}
          onPress={async () => {
            if (!token) return;
            setConnecting(true);
            setError(null);
            try {
              setGmail((await connectGmail(token)).gmail);
            } catch (err) {
              setError(err instanceof ApiError ? err.message : 'Gmail could not be connected.');
            } finally {
              setConnecting(false);
            }
          }}
        />
      </Card>
      {token && forwarding ? <ForwardingCard token={token} forwarding={forwarding} onChange={setForwarding} /> : null}
      <Group>
        <Row icon="doc.text" label="Import a PDF or pasted confirmation" onPress={() => router.push('/import-confirmation')} last />
      </Group>

      {/* 5. Handy on the road */}
      <Text style={styles.section}>Tools</Text>
      <Group>
        <Row icon="wallet.pass" label="Emergency wallet" value="Documents, contacts" onPress={() => router.push('/wallet')} />
        <Row icon="suitcase" label="Packing and clocks" onPress={() => router.push('/tools')} last />
      </Group>

      <Text style={styles.section}>Subscription</Text>
      <Group>
        <Row icon="creditcard" label="Subscription" value="Plan, AI allowance, storage" onPress={() => router.push('/plan' as never)} last />
      </Group>

      {/* 6. Your data */}
      <Text style={styles.section}>Your data</Text>
      <Group>
        <Row icon="lock.shield" label="Privacy and data" value="AI, retention, access log" onPress={() => router.push('/privacy' as never)} />
        <Row icon="square.and.arrow.up" label={busy === 'export' ? 'Exporting…' : 'Export my data'} onPress={exportData} />
        <Row icon="rectangle.portrait.and.arrow.right" label="Sign out" onPress={signOut} last />
      </Group>
      <Pressable onPress={deleteAccount} disabled={busy !== null} style={styles.delete}>
        <Text style={styles.deleteLabel}>{busy === 'delete' ? 'Deleting…' : 'Delete account'}</Text>
      </Pressable>

      <CurrencyPicker
        value={currency}
        opened={editing === 'currency'}
        onClose={() => setEditing(null)}
        onChange={(next) => {
          setCurrency(next);
          void savePref({ home_currency: next });
        }}
      />
      <TimeZonePicker
        value={timezone}
        opened={editing === 'zone'}
        onClose={() => setEditing(null)}
        onChange={(next) => {
          setTimezone(next);
          void savePref({ timezone: next });
        }}
      />
    </Screen>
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
  pick: { color: theme.clay, fontWeight: '700', fontSize: 14 },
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
