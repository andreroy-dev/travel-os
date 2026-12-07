import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { Button, Card, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import type { Forwarding, ForwardSender } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const SOURCE: Record<string, string> = { 'sign-in': 'Your sign-in email', gmail: 'Connected Gmail' };

/** The personal forwarding address, and the inboxes allowed to send to it. */
export function ForwardingCard({
  token,
  forwarding,
  onChange,
  onImported,
}: {
  token: string;
  forwarding: Forwarding;
  onChange: (next: Forwarding) => void;
  onImported?: () => void;
}) {
  useScheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHow, setShowHow] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(forwarding.address ?? '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const address = forwarding.address;
  if (!forwarding.available || !address) return null;

  async function run(key: string, work: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  }

  const reload = async () => onChange(await api<Forwarding>('/users/me/forwarding', { token }));

  async function rotate() {
    const ok = await confirmAction(
      'Get a new address?',
      'The current address stops working straight away. Anything set to forward to it, like a Gmail filter, will need the new one.',
      'New address',
    );
    if (!ok) return;
    await run('rotate', async () => {
      onChange(await api<Forwarding>('/users/me/forwarding/rotate', { method: 'POST', token }));
    });
  }

  function decide(sender: ForwardSender, verdict: 'confirm' | 'reject') {
    void run(`${verdict}:${sender.id}`, async () => {
      await api(`/users/me/forwarding/senders/${sender.id}/${verdict}`, { method: 'POST', token });
      await reload();
      if (verdict === 'confirm') onImported?.();
    });
  }

  function forget(sender: ForwardSender) {
    void run(`forget:${sender.id}`, async () => {
      await api(`/users/me/forwarding/senders/${sender.id}`, { method: 'DELETE', token });
      await reload();
    });
  }

  const pending = forwarding.senders.filter((s) => s.status === 'pending');
  const others = forwarding.senders.filter((s) => s.status !== 'pending');

  return (
    <Card>
      <Text style={styles.title}>Forward confirmations</Text>
      <View style={styles.addressRow}>
        <Text style={[styles.address, { flex: 1 }]} selectable>
          {address}
        </Text>
        <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel="Copy forwarding address" hitSlop={8} style={styles.copy}>
          <Text style={styles.copyText}>{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
      </View>
      <Muted>Forward booking emails here from an inbox you own. They are read the same way as Gmail.</Muted>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button label="Share" tone="quiet" onPress={() => Share.share({ message: address })} />
        </View>
        <View style={styles.grow}>
          <Button label="New address" tone="quiet" busy={busy === 'rotate'} onPress={rotate} />
        </View>
      </View>

      {pending.map((sender) => (
        <View key={sender.id ?? sender.email} style={styles.ask}>
          <Text style={styles.askTitle}>Is {sender.email} yours?</Text>
          <Muted>
            {sender.held === 1 ? 'One forwarded email is' : `${sender.held} forwarded emails are`} waiting. We only read mail
            from inboxes you confirm.
          </Muted>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Button label="Yes, that's me" busy={busy === `confirm:${sender.id}`} onPress={() => decide(sender, 'confirm')} />
            </View>
            <View style={styles.grow}>
              <Button label="Not me" tone="quiet" busy={busy === `reject:${sender.id}`} onPress={() => decide(sender, 'reject')} />
            </View>
          </View>
        </View>
      ))}

      <Text style={styles.sub}>Inboxes that can forward</Text>
      {others.map((sender) => (
        <View key={sender.id ?? sender.email} style={styles.sender}>
          <View style={[styles.dot, sender.status === 'blocked' && styles.dotOff]} />
          <View style={styles.grow}>
            <Text style={styles.senderText} numberOfLines={1}>
              {sender.email}
            </Text>
            <Text style={styles.senderNote}>{sender.status === 'blocked' ? 'Blocked' : (SOURCE[sender.source] ?? 'Confirmed by you')}</Text>
          </View>
          {sender.id ? (
            <Pressable onPress={() => forget(sender)} disabled={busy !== null} hitSlop={8}>
              <Text style={styles.remove}>{sender.status === 'blocked' ? 'Unblock' : 'Remove'}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      <Pressable onPress={() => setShowHow((v) => !v)} hitSlop={8}>
        <Text style={styles.link}>{showHow ? 'Hide' : 'How to forward automatically'}</Text>
      </Pressable>
      {showHow ? (
        <View style={styles.how}>
          <Muted>One email: use Forward (or Forward as attachment) and send it to the address above.</Muted>
          <Muted>
            Gmail, automatically: Settings → Forwarding and POP/IMAP → Add a forwarding address. Gmail sends a confirmation code; it
            shows up here in your notifications. Then make a filter (for example from:booking.com) that forwards to this address.
          </Muted>
          <Muted>Outlook and iCloud: add a rule that forwards booking emails to this address.</Muted>
          <Muted>Mail from an inbox you haven&rsquo;t confirmed waits here for a week, then is deleted.</Muted>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Card>
  );
}

const styles = createStyles(() => ({
  title: { color: theme.ink, fontWeight: '700', fontSize: 16 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.card },
  copyText: { color: theme.moss, fontWeight: '700' },
  address: { color: theme.moss, fontWeight: '700', fontSize: 16 },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  ask: { gap: 6, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card },
  askTitle: { color: theme.ink, fontWeight: '700', fontSize: 15 },
  sub: { color: theme.ink, fontWeight: '700', fontSize: 13, marginTop: 4 },
  sender: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.moss },
  dotOff: { backgroundColor: theme.danger },
  senderText: { color: theme.ink, fontWeight: '600', fontSize: 14 },
  senderNote: { color: theme.ink, opacity: 0.6, fontSize: 12 },
  remove: { color: theme.danger, fontWeight: '700', fontSize: 13 },
  link: { color: theme.moss, fontWeight: '700', fontSize: 13 },
  how: { gap: 6 },
  error: { color: theme.danger, fontWeight: '600' },
}));
