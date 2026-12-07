import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ForwardingCard } from '@/components/ForwardingCard';
import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { accountName, connectGmail } from '@/lib/gmail';
import { useSession } from '@/lib/session';
import type { Forwarding, Integration } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

/** Where bookings come from: a connected Gmail inbox, or emails forwarded to a personal address. */
export default function ConnectionsScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [gmail, setGmail] = useState<Integration | null>(null);
  const [forwarding, setForwarding] = useState<Forwarding | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      Promise.all([api<Integration>('/integrations/gmail', { token }), api<Forwarding>('/users/me/forwarding', { token })])
        .then(([g, f]) => {
          setGmail(g);
          setForwarding(f);
        })
        .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load connections.'));
    }, [token]),
  );

  return (
    <Screen>
      <Title>Connections</Title>
      <Muted>Booking emails reach Vyago by Gmail, or by forwarding them to your address below.</Muted>
      <ErrorNote message={error} />
      <Card>
        <Pressable onPress={() => router.push('/gmail' as never)} style={{ gap: 6 }}>
          <Text style={styles.plan}>Gmail</Text>
          {gmail && gmail.accounts.length === 0 ? <Muted>Not connected. Connect the inbox your booking emails go to.</Muted> : null}
          {(gmail?.accounts ?? []).map((account) => (
            <View key={account.id} style={styles.mailRow}>
              <View style={[styles.mailDot, account.status !== 'connected' && styles.mailDotOff]} />
              <Text style={styles.mailText} numberOfLines={1}>{accountName(account.email)}</Text>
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
      <Button label="Import a PDF or pasted confirmation" tone="quiet" onPress={() => router.push('/import-confirmation' as never)} />
    </Screen>
  );
}

const styles = createStyles(() => ({
  plan: { color: theme.moss, fontWeight: '700', fontSize: 16 },
  mailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mailDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.moss },
  mailDotOff: { backgroundColor: theme.danger },
  mailText: { flex: 1, color: theme.ink, fontWeight: '600', fontSize: 15 },
  mailOff: { color: theme.danger, fontWeight: '700', fontSize: 13 },
}));
