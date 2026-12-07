import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Field, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type { User } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Check = { username: string; available: boolean; reason?: string | null };

/** Edit your name and username. The username is checked as you type. */
export function AccountEditor({
  token,
  user,
  onSaved,
  onCancel,
}: {
  token: string;
  user: User;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}) {
  useScheme();
  const [name, setName] = useState(user.display_name);
  const [username, setUsername] = useState(user.username ?? '');
  const [result, setResult] = useState<Check | null>(null);
  const wanted = username.trim().replace(/^@/, '').toLowerCase();
  const unchanged = !wanted || wanted === user.username;
  // Only show the answer for what is in the field now.
  const check = !unchanged && result?.username === wanted ? result : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Offer a suggestion when there is no username yet.
  useEffect(() => {
    if (user.username) return;
    api<Check>('/users/username-check', { token })
      .then((hint) => {
        if (hint.username) setUsername((current) => current || hint.username);
      })
      .catch(() => undefined);
  }, [token, user.username]);

  useEffect(() => {
    if (unchanged) return;
    const timer = setTimeout(() => {
      api<Check>(`/users/username-check?name=${encodeURIComponent(wanted)}`, { token })
        .then(setResult)
        .catch(() => setResult(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [wanted, unchanged, token]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api<User>('/users/me', {
        method: 'PATCH',
        token,
        body: { display_name: name.trim(), username: username.trim() },
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your details.');
    } finally {
      setBusy(false);
    }
  }

  const blocked = !name.trim() || (check !== null && !check.available);
  return (
    <View style={styles.wrap}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" />
      <Field label="Username" value={username} onChangeText={setUsername} placeholder="e.g. ana.travels" />
      {check ? (
        <Text style={[styles.hint, !check.available && styles.bad]}>
          {check.available ? `Congratulations, @${check.username} is available` : check.reason}
        </Text>
      ) : (
        <Muted>Letters, numbers, dots and underscores. Friends can find you by it.</Muted>
      )}
      {error ? <Text style={[styles.hint, styles.bad]}>{error}</Text> : null}
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button label="Cancel" tone="quiet" onPress={onCancel} />
        </View>
        <View style={styles.grow}>
          <Button label="Save" onPress={blocked ? () => undefined : save} busy={busy} />
        </View>
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  wrap: { gap: 10 },
  hint: { color: theme.moss, fontWeight: '600', fontSize: 13 },
  bad: { color: theme.danger },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
}));
