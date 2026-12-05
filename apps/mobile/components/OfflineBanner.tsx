import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Text } from 'react-native';

import { PressableScale } from '@/components/motion';
import { theme } from '@/components/ui';
import { useOnline } from '@/lib/online';
import { useOutbox } from '@/lib/outbox';
import { createStyles, useScheme } from '@/components/theme';

/** Shown on Home when the phone is offline, or when changes are waiting to send. */
export function OfflineBanner() {
  useScheme();
  const online = useOnline();
  const waiting = useOutbox().length;
  const router = useRouter();
  if (online && waiting === 0) return null;
  const text = !online
    ? waiting > 0
      ? `You are offline. ${waiting} ${waiting === 1 ? 'change waits' : 'changes wait'} to sync. Your saved plan still works.`
      : 'You are offline. Your saved plan and documents still work.'
    : `${waiting} ${waiting === 1 ? 'change is' : 'changes are'} waiting to sync.`;
  return (
    <PressableScale onPress={() => router.push('/sync' as never)} style={styles.banner}>
      <SymbolView name={online ? 'arrow.triangle.2.circlepath' : 'wifi.slash'} tintColor={theme.ink} size={16} />
      <Text style={styles.text}>{text}</Text>
    </PressableScale>
  );
}

const styles = createStyles(() => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.coralSoft, borderRadius: 16, padding: 12 },
  text: { flex: 1, color: theme.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
}));
