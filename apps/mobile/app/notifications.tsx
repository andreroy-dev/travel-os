import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Empty, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { NotificationItem } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const ROUTES: Record<string, string> = {
  booking_pending: '/(tabs)',
  booking_import: '/(tabs)/trips',
  import_needs_review: '/(tabs)',
  slot_new: '/(tabs)/trips',
  slot_option: '/(tabs)/trips',
  slot_decided: '/(tabs)/trips',
  slot_vote_changed: '/(tabs)/trips',
  slot_tie: '/(tabs)/trips',
  slot_not_booked: '/(tabs)/trips',
  member_joined: '/(tabs)/trips',
};

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'votes', label: 'Votes' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'money', label: 'Money' },
] as const;

const ICON: Record<string, SFSymbol> = { votes: 'checkmark.seal.fill', bookings: 'ticket.fill', money: 'creditcard.fill', other: 'bell.fill' };

function isToday(iso: string) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export default function NotificationsScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [group, setGroup] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setItems(await api<NotificationItem[]>(`/notifications${group ? `?group=${group}` : ''}`, { token }));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [token, group]);

  useFocusEffect(useCallback(() => void load(), [load]));

  const unread = items.filter((item) => !item.read_at).length;

  async function open(item: NotificationItem) {
    if (token && !item.read_at) {
      await api(`/notifications/${item.id}/read`, { method: 'POST', token }).catch(() => undefined);
    }
    router.push((ROUTES[item.kind] ?? '/(tabs)') as never);
  }

  async function readAll() {
    if (!token) return;
    await api('/notifications/read-all', { method: 'POST', token }).catch(() => undefined);
    await load();
  }

  const today = items.filter((item) => isToday(item.created_at));
  const earlier = items.filter((item) => !isToday(item.created_at));

  function renderRow(item: NotificationItem) {
    return (
      <PressableScale key={item.id} onPress={() => void open(item)}>
        <View style={[styles.row, !item.read_at && styles.unread]}>
          <View style={styles.tile}>
            <SymbolView name={ICON[item.group ?? 'other'] ?? ICON.other} tintColor={theme.moss} size={18} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </View>
          {!item.read_at ? <View style={styles.dot} /> : null}
        </View>
      </PressableScale>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}>
      <View style={styles.header}>
        <Text style={styles.heading}>{unread > 0 ? `${unread} unread` : 'All caught up'}</Text>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          {unread > 0 ? (
            <Pressable onPress={() => void readAll()}>
              <Text style={styles.link}>Mark all read</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => router.push('/notification-settings' as never)}>
            <Text style={styles.link}>Settings</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.chips}>
        {FILTERS.map((f) => (
          <Pressable key={f.key} onPress={() => setGroup(f.key)} style={[styles.chip, group === f.key && styles.chipOn]}>
            <Text style={[styles.chipText, group === f.key && { color: theme.onAccent }]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      {items.length === 0 && !loading ? <Empty icon="bell.fill" title="Nothing new" body="Votes, bookings and reminders show up here." /> : null}
      {today.length > 0 ? <Text style={styles.section}>Today</Text> : null}
      {today.map(renderRow)}
      {earlier.length > 0 ? <Text style={styles.section}>Earlier</Text> : null}
      {earlier.map(renderRow)}
    </ScrollView>
  );
}

const styles = createStyles(() => ({
  page: { padding: 16, gap: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { color: theme.ink, fontWeight: '800', fontSize: 20 },
  link: { color: theme.mossDeep, fontWeight: '700' },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.mossDeep, borderColor: theme.mossDeep },
  chipText: { color: theme.ink, fontWeight: '600' },
  section: { color: theme.ink, fontSize: 18, fontWeight: '800', marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 14, padding: 14 },
  unread: { borderLeftWidth: 4, borderLeftColor: theme.clay },
  tile: { width: 36, height: 36, borderRadius: 10, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: theme.clay },
  title: { color: theme.ink, fontWeight: '700', fontSize: 16 },
  body: { color: theme.muted },
}));
