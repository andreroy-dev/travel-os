import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createStyles, useScheme } from '@/components/theme';
import { Button, ErrorNote, Field, space, theme, type } from '@/components/ui';
import { UsernameStatus } from '@/components/UsernameStatus';
import { accountGaps, fullName, looksLikeEmail, usernameFrom } from '@/lib/accountDetails';
import { api, ApiError } from '@/lib/api';
import { clearAppleName, readAppleName } from '@/lib/appleName';
import { success } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { cleanUsername, suggestUsername, useUsernameCheck } from '@/lib/useUsernameCheck';

/**
 * Shown right after sign-in until the account has a name, a way to reach the person and a username.
 * It only asks for what Apple or Google did not give us.
 */
export function AccountDetails({ token, user }: { token: string; user: User }) {
  useScheme();
  const insets = useSafeAreaInsets();
  const { refreshUser, signOut } = useSession();
  const gaps = accountGaps(user);
  const [loaded, setLoaded] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  // The name came from Apple's own sheet, so there is nothing to ask.
  const [fromApple, setFromApple] = useState(false);
  const [email, setEmail] = useState('');
  const [suggestion, setSuggestion] = useState('');
  // Null until they type, so the suggestion can follow the name.
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameMissing = gaps.name;
  useEffect(() => {
    let active = true;
    void (async () => {
      const apple = nameMissing ? await readAppleName() : null;
      const idea = nameMissing ? '' : await suggestUsername(token);
      if (!active) return;
      if (apple) {
        setFirst(apple.first);
        setLast(apple.last);
        setFromApple(!!apple.first && !!apple.last);
      }
      setSuggestion(idea);
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
    // Only on arrival: a refreshed token must not reset what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const username = typed ?? (nameMissing ? usernameFrom(first, last) : suggestion);
  const check = useUsernameCheck(token, gaps.username ? username : '');

  if (!loaded) return <View style={styles.page} />;

  const askName = gaps.name && !fromApple;
  const onlyUsername = gaps.username && !askName && !gaps.email;
  const emailText = email.trim();
  const problem = askName && (!first.trim() || !last.trim())
    ? 'Add your first and last name.'
    : gaps.email === 'required' && !emailText
      ? 'Add your email.'
      : gaps.email && emailText && !looksLikeEmail(emailText)
        ? 'Check your email address.'
        : gaps.username && (check.state === 'idle' || check.state === 'refused')
          ? 'Pick a username that is available.'
          : null;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api<User>('/users/me', {
        method: 'PATCH',
        token,
        body: {
          ...(gaps.name ? { display_name: fullName(first, last) } : {}),
          ...(gaps.email && emailText ? { contact_email: emailText } : {}),
          ...(gaps.username ? { username: cleanUsername(username) } : {}),
        },
      });
      await clearAppleName();
      success();
      await refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your details. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.grow}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + space.xxl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.column}>
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">{onlyUsername ? 'Pick your username' : 'Finish your account'}</Text>
            <Text style={styles.lead}>
              {onlyUsername ? 'It is yours alone, and how friends find you and add you to trips.' : 'A few details sign-in did not share with us. You can change them later in your profile.'}
            </Text>
          </View>
          <View style={styles.fields}>
            {askName ? (
              <View style={styles.fields}>
                <Field label="First name" value={first} onChangeText={setFirst} placeholder="Ana" autoCapitalize="words" autoComplete="given-name" autoCorrect={false} />
                <Field label="Last name" value={last} onChangeText={setLast} placeholder="Silva" autoCapitalize="words" autoComplete="family-name" autoCorrect={false} />
              </View>
            ) : null}
            {gaps.email ? (
              <View style={styles.under}>
                <Field
                  label={gaps.email === 'hidden' ? 'Email (optional)' : 'Email'}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoComplete="email"
                  autoCorrect={false}
                />
                {gaps.email === 'hidden' ? <Text style={styles.hint}>Apple is hiding your address from us. Add one you read, or leave this empty to keep it private.</Text> : null}
              </View>
            ) : null}
            {gaps.username ? (
              <View style={styles.under}>
                <Field label="Username" value={username} onChangeText={setTyped} placeholder="ana.travels" autoComplete="username-new" autoCorrect={false} />
                <UsernameStatus check={check} />
              </View>
            ) : null}
            <ErrorNote message={error} />
          </View>
        </View>
      </ScrollView>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <View style={styles.column}>
          <Button label="Continue" onPress={() => void save()} busy={busy} busyLabel="Saving…" disabled={!!problem || check.state === 'checking'} disabledReason={problem ?? undefined} />
          <Button label="Use a different account" variant="quiet" size="md" width="full" onPress={() => void signOut()} disabled={busy} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: theme.paper },
  grow: { flex: 1 },
  scroll: { paddingHorizontal: space.xl, paddingBottom: space.xxl },
  column: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  head: { gap: space.sm, marginBottom: space.xl },
  title: { ...type.title1, color: theme.ink, fontWeight: '800' },
  lead: { ...type.callout, color: theme.muted },
  fields: { gap: space.lg },
  under: { gap: space.sm },
  hint: { ...type.footnote, color: theme.muted },
  bar: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.paper },
}));
