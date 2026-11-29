import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { theme } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { NotificationItem } from '@/lib/types';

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

export default function NotificationsScreen() {
  const { token } = useSession();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setItems(await api<NotificationItem[]>('/notifications', { token }));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function open(item: NotificationItem) {
    if (token && !item.read_at) {
      await api(`/notifications/${item.id}/read`, { method: 'POST', token }).catch(() => undefined);
    }
    router.push((ROUTES[item.kind] ?? '/(tabs)') as never);
  }

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}>
      {items.length === 0 ? <Text style={styles.empty}>Nothing new. Bookings and reminders show up here.</Text> : null}
      {items.map((item) => (
        <PressableScale key={item.id} onPress={() => void open(item)}>
          <View style={[styles.row, !item.read_at && styles.unread]}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </View>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 10 },
  empty: { color: theme.muted, textAlign: 'center', marginTop: 40 },
  row: { backgroundColor: '#fff', borderRadius: 14, padding: 14, gap: 4 },
  unread: { borderLeftWidth: 4, borderLeftColor: theme.clay },
  title: { color: theme.ink, fontWeight: '700', fontSize: 16 },
  body: { color: theme.muted },
});
