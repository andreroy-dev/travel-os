import { Alert, Text, View } from 'react-native';

import { Button, Card, Empty, Muted, Screen, Title, theme } from '@/components/ui';
import { useOnline } from '@/lib/online';
import { discard, flushOutbox, retryItem, useOutbox } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { useState } from 'react';
import { useScheme } from '@/components/theme';

export default function SyncScreen() {
  useScheme();
  const { token } = useSession();
  const online = useOnline();
  const items = useOutbox();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function tryAgain() {
    if (!token) return;
    setBusy(true);
    for (const item of items) if (item.error) await retryItem(item.key);
    const result = await flushOutbox(token);
    setNote(result.left === 0 ? 'Everything is synced.' : result.sent > 0 ? `Sent ${result.sent}. ${result.left} still waiting.` : 'Still could not send. Check your connection.');
    setBusy(false);
  }

  return (
    <Screen>
      <Title>{items.length === 0 ? 'All synced' : online ? 'Waiting to sync' : 'Sync paused'}</Title>
      <Muted>
        {items.length === 0
          ? 'Nothing is waiting on this phone.'
          : online
            ? 'These changes were made offline and have not reached your trip yet.'
            : 'No connection. These changes are saved on this phone and send when you are back online.'}
      </Muted>
      {items.length === 0 ? <Empty icon="checkmark.circle" title="Nothing waiting" body="Changes you make offline show up here until they send." /> : null}
      {items.map((item) => (
        <Card key={item.key}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: theme.ink }}>{item.label}</Text>
          <Muted>{item.error ? `Refused: ${item.error}` : 'Waiting to send'}</Muted>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button
                label="Remove"
                tone="quiet"
                onPress={() => Alert.alert('Remove this change?', 'It will not be sent.', [{ text: 'Keep' }, { text: 'Remove', style: 'destructive', onPress: () => void discard(item.key) }])}
              />
            </View>
          </View>
        </Card>
      ))}
      {items.length > 0 ? <Button label="Try again" busy={busy} onPress={() => void tryAgain()} /> : null}
      {note ? <Muted>{note}</Muted> : null}
      <Muted>We retry safely and never duplicate an entry, even if the first try got through.</Muted>
    </Screen>
  );
}
