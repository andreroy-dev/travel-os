import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Switch, Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { setAiEnabled } from '@/lib/aiEnabled';
import { ApiError, api } from '@/lib/api';
import { SHARE_CARDS } from '@/lib/flags';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const never = ['Passport number', 'Document files', 'Card numbers', 'Wallet contents'];

/** Privacy and data: where each permission and data choice lives. */
export default function PrivacyScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [ai, setAi] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<Preferences>('/preferences', { token }).then((p) => {
        setAi(p.ai_enabled !== false);
        setAiEnabled(p.ai_enabled !== false);
      }).catch(() => undefined);
    }, [token]),
  );

  async function toggleAi(next: boolean) {
    if (!token) return;
    setAi(next);
    try {
      await api('/preferences', { method: 'PUT', token, body: { ai_enabled: next } });
      setAiEnabled(next);
    } catch (err) {
      setAi(!next);
      setError(err instanceof ApiError ? err.message : 'That did not save.');
    }
  }

  const rows: [string, string, () => void][] = [
    ['Location, Photos and Notifications', 'Managed in your phone settings', () => void Linking.openSettings()],
    ['Connected accounts', 'Email, forwarding, photos', () => router.push('/privacy/accounts' as never)],
    ['Document retention', 'When documents are deleted', () => router.push('/privacy/retention' as never)],
    ['Access log', 'Who opened or shared what', () => router.push('/privacy/log' as never)],
    ...(SHARE_CARDS ? [['Shared links', 'Cards anyone with the link can see', () => router.push('/privacy/shared-links' as never)] as [string, string, () => void]] : []),
    ['Your data', 'Export or delete everything', () => router.push('/privacy/data' as never)],
  ];

  return (
    <Screen>
      <Title>Privacy and data</Title>
      <ErrorNote message={error} />
      <Card>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>Use AI features</Text>
            <Muted>Turn off to stop the assistant, suggestions and imports that call a model.</Muted>
          </View>
          <Switch value={ai} onValueChange={(v) => void toggleAi(v)} trackColor={{ true: theme.moss }} />
        </View>
        <Text style={styles.name}>What AI can never see</Text>
        <View style={styles.chips}>
          {never.map((item) => (
            <Text key={item} style={styles.chip}>{item}</Text>
          ))}
        </View>
      </Card>
      <Card>
        {rows.map(([label, hint, onPress]) => (
          <PressableScale key={label} onPress={onPress} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{label}</Text>
              <Muted>{hint}</Muted>
            </View>
            <Text style={styles.chev}>›</Text>
          </PressableScale>
        ))}
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: theme.coralSoft, color: theme.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontWeight: '600' },
  chev: { color: theme.muted, fontSize: 22 },
}));
