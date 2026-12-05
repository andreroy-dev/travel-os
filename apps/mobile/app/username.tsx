import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { AccountEditor } from '@/components/AccountEditor';
import { Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const VISIBILITY = [
  { key: 'everyone', label: 'Everyone', hint: 'Anyone who knows your username can find you' },
  { key: 'invited', label: 'People I invite', hint: 'Only people who share a trip with you' },
  { key: 'nobody', label: 'Nobody', hint: 'You can only be added by invite link' },
] as const;

export default function UsernameScreen() {
  useScheme();
  const { token, user, refreshUser } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  if (!token || !user) return <Screen><Muted>Loading…</Muted></Screen>;
  const current = user.username_visibility ?? 'everyone';

  async function choose(key: User['username_visibility']) {
    setError(null);
    try {
      await api('/users/me', { method: 'PATCH', token, body: { username_visibility: key } });
      await refreshUser();
    } catch {
      setError('Could not save that.');
    }
  }

  return (
    <Screen>
      <Title>Your username</Title>
      <Card>
        <AccountEditor token={token} user={user} onSaved={async () => { await refreshUser(); router.back(); }} onCancel={() => router.back()} />
      </Card>
      <Card>
        <Text style={styles.label}>Rules</Text>
        <Muted>3 to 30 characters: letters, numbers, dots and underscores. Changing it never breaks invite links you already sent.</Muted>
      </Card>
      <Card>
        <Text style={styles.label}>Who can find you</Text>
        {VISIBILITY.map((v) => (
          <Pressable key={v.key} onPress={() => void choose(v.key)} style={styles.option}>
            <View style={[styles.radio, current === v.key && styles.radioOn]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.optionLabel}>{v.label}</Text>
              <Muted>{v.hint}</Muted>
            </View>
          </Pressable>
        ))}
        {error ? <ErrorNote message={error} /> : null}
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.ink, fontWeight: '800', fontSize: 17 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  optionLabel: { color: theme.ink, fontWeight: '700' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: theme.line },
  radioOn: { borderColor: theme.mossDeep, backgroundColor: theme.moss },
}));
