import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Field, theme } from '@/components/ui';
import { UsernameStatus } from '@/components/UsernameStatus';
import { isHiddenEmail, looksLikeEmail } from '@/lib/accountDetails';
import { ApiError, api } from '@/lib/api';
import type { User } from '@/lib/types';
import { suggestUsername, useUsernameCheck } from '@/lib/useUsernameCheck';
import { createStyles, useScheme } from '@/components/theme';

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
  const check = useUsernameCheck(token, username, user.username);
  // Their sign-in address is fixed; a separate one is only useful when sign-in gave none or hides it.
  const ownEmail = user.contact_email !== undefined && (!user.email || isHiddenEmail(user.email));
  const [email, setEmail] = useState(user.contact_email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Offer a suggestion when there is no username yet.
  useEffect(() => {
    if (user.username) return;
    void suggestUsername(token).then((idea) => setUsername((current) => current || idea));
  }, [token, user.username]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api<User>('/users/me', {
        method: 'PATCH',
        token,
        body: { display_name: name.trim(), username: username.trim(), ...(ownEmail ? { contact_email: email.trim() } : {}) },
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your details.');
    } finally {
      setBusy(false);
    }
  }

  const blocked = !name.trim() || check.state === 'refused' || !username.trim() || (ownEmail && !!email.trim() && !looksLikeEmail(email));
  return (
    <View style={styles.wrap}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" autoCorrect={false} />
      <Field label="Username" value={username} onChangeText={setUsername} placeholder="e.g. ana.travels" />
      <UsernameStatus check={check} />
      {ownEmail ? (
        <Field label="Email (optional)" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" autoCorrect={false} />
      ) : null}
      {error ? <Text style={[styles.hint, styles.bad]}>{error}</Text> : null}
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button label="Cancel" tone="quiet" onPress={onCancel} />
        </View>
        <View style={styles.grow}>
          <Button label="Save" onPress={() => void save()} busy={busy} disabled={blocked} />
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
