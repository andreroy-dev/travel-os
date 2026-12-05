import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share, Text, View } from 'react-native';

import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { accountName, connectGmail, loadGmail } from '@/lib/gmail';
import { useSession } from '@/lib/session';
import type { Forwarding, Integration } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

/** Connected accounts: inboxes, the forwarding address and what each one can read. */
export default function ConnectedAccountsScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [gmail, setGmail] = useState<Integration | null>(null);
  const [forwarding, setForwarding] = useState<Forwarding | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      Promise.all([loadGmail(token), api<Forwarding>('/users/me/forwarding', { token })])
        .then(([g, f]) => {
          setGmail(g);
          setForwarding(f);
        })
        .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load your accounts.'));
    }, [token]),
  );

  async function add() {
    if (!token) return;
    try {
      setGmail((await connectGmail(token)).gmail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not connect that account.');
    }
  }

  return (
    <Screen>
      <Title>Connected accounts</Title>
      <ErrorNote message={error} />
      <Card>
        {(gmail?.accounts ?? []).map((a) => (
          <View key={a.id} style={styles.row}>
            <Text style={styles.name}>{accountName(a.email)}</Text>
            <Text style={a.status === 'connected' ? styles.ok : styles.warn}>{a.status === 'connected' ? 'Connected' : 'Needs attention'}</Text>
          </View>
        ))}
        {gmail && gmail.accounts.length === 0 ? <Muted>No email account connected.</Muted> : null}
        <Button label="Add another email account" tone="quiet" onPress={() => void add()} />
        <Button label="Manage connections" tone="quiet" onPress={() => router.push('/gmail')} />
      </Card>
      {forwarding?.address ? (
        <Card>
          <Text style={styles.name}>Forwarding address</Text>
          <Text selectable style={styles.mono}>{forwarding.address}</Text>
          <Button
            label="Copy or share"
            tone="quiet"
            onPress={() => void Share.share({ message: forwarding.address ?? '' })}
          />
        </Card>
      ) : null}
      <Muted>Connect only accounts that are yours. Travel OS reads travel confirmations and nothing else, and you can disconnect any account here at any time.</Muted>
    </Screen>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  ok: { color: theme.moss, fontWeight: '700' },
  warn: { color: theme.clay, fontWeight: '700' },
  mono: { color: theme.ink, fontSize: 15 },
}));
