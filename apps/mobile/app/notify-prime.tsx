import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, IconTile, Screen, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { success } from '@/lib/haptics';
import { registerForPush } from '@/lib/push';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

const REASONS = [
  { icon: 'clock.fill', text: 'When to leave for a flight or train' },
  { icon: 'arrow.down.circle.fill', text: 'Price drops on places you are watching' },
  { icon: 'person.2.fill', text: 'Votes and changes from people on your trip' },
] as const;

/**
 * Priming screen before the system notification prompt (UI/UX plan 7). Shown once, after the first trip
 * is created, and only while the system has not asked yet. "Not now" leaves the system prompt unused,
 * so it can still be asked later from Notification settings.
 */
export default function NotifyPrimeScreen() {
  useScheme();
  const router = useRouter();
  const { token } = useSession();
  const [busy, setBusy] = useState(false);

  async function turnOn() {
    if (!token) return router.back();
    setBusy(true);
    const granted = await registerForPush(token, true, true);
    await api('/preferences', { token, method: 'PUT', body: { notifications_enabled: granted } }).catch(() => undefined);
    if (granted) success();
    setBusy(false);
    router.back();
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <IconTile icon="bell.badge.fill" tint="teal" size={64} />
        <Text style={styles.title}>Get reminders that matter</Text>
        <Text style={styles.body}>Your trip is set up. We can tell you when something needs you, and nothing else.</Text>
      </View>
      <View style={styles.list}>
        {REASONS.map((reason) => (
          <View key={reason.text} style={styles.row}>
            <SymbolView name={reason.icon} tintColor={theme.moss} size={20} />
            <Text style={styles.rowText}>{reason.text}</Text>
          </View>
        ))}
      </View>
      <Button label="Turn on notifications" onPress={turnOn} busy={busy} />
      <Button label="Not now" tone="quiet" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = createStyles(() => ({
  hero: { alignItems: 'center', gap: 12, paddingTop: 24 },
  title: { fontSize: 24, fontWeight: '800', color: theme.ink, textAlign: 'center' },
  body: { fontSize: 16, color: theme.muted, textAlign: 'center', lineHeight: 22 },
  list: { gap: 14, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, fontSize: 16, color: theme.ink },
}));
