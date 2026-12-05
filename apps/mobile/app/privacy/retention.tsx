import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

const choices = [[30, '30 days'], [90, '90 days'], [180, '180 days'], [365, '1 year'], [null, 'Keep']] as const;

/** How long documents stay after they expire, and the one-tap "delete everything". */
export default function RetentionScreen() {
  useScheme();
  const { token } = useSession();
  const [days, setDays] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [r, docs] = await Promise.all([api<{ days: number | null }>('/wallet/retention', { token }), api<unknown[]>('/wallet/documents', { token })]);
      setDays(r.days);
      setCount(docs.length);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load this.');
    }
  }, [token]);
  useFocusEffect(useCallback(() => void load(), [load]));

  async function choose(value: number | null) {
    if (!token) return;
    try {
      const saved = await api<{ days: number | null }>('/wallet/retention', { method: 'PUT', token, body: { days: value } });
      setDays(saved.days);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that.');
    }
  }

  async function wipe() {
    if (!token) return;
    const ok = await confirmAction('Delete all documents?', `${count} documents and their files will be deleted now, and every access you shared is revoked. This cannot be undone.`, 'Delete all');
    if (!ok) return;
    try {
      await api('/wallet/documents', { method: 'DELETE', token });
      setDone(true);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the documents.');
    }
  }

  return (
    <Screen>
      <Title>Document retention</Title>
      <Muted>Delete documents this long after their expiry date. Anything you have shared stops being shared when its document is deleted.</Muted>
      <ErrorNote message={error} />
      <View style={styles.chips}>
        {choices.map(([value, label]) => (
          <PressableScale key={label} onPress={() => void choose(value)} style={[styles.chip, days === value && styles.chipOn]}>
            <Text style={days === value ? styles.on : styles.off}>{label}</Text>
          </PressableScale>
        ))}
      </View>
      <Card>
        <Text style={styles.danger}>Delete everything now</Text>
        <Muted>{done ? 'All documents were deleted.' : `Removes all ${count} documents and revokes every grant.`}</Muted>
        <Button label="Delete all documents" tone="quiet" onPress={() => void wipe()} />
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  off: { color: theme.ink, fontWeight: '600' },
  on: { color: theme.onAccent, fontWeight: '600' },
  danger: { color: theme.danger, fontSize: 17, fontWeight: '800' },
}));
