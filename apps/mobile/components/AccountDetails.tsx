import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { AuthShell, type Direction } from '@/components/auth/AuthShell';
import { BigInput, type BigInputHandle } from '@/components/auth/BigInput';
import { Ask, Rise } from '@/components/onboarding/parts';
import { createStyles, useScheme } from '@/components/theme';
import { Button, ErrorNote, space, theme } from '@/components/ui';
import { UsernameStatus } from '@/components/UsernameStatus';
import { accountGaps, fullName, looksLikeEmail, usernameFrom } from '@/lib/accountDetails';
import { api, ApiError } from '@/lib/api';
import { clearAppleName, readAppleName } from '@/lib/appleName';
import { select, success } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { cleanUsername, suggestUsername, useUsernameCheck } from '@/lib/useUsernameCheck';

/**
 * Shown right after sign-in until the account has a name, a way to reach the person and a username.
 * It only asks for what Apple or Google did not give us.
 */
export function AccountDetails({ token, user }: { token: string; user: User }) {
  useScheme();
  const { refreshUser, signOut } = useSession();
  const gaps = accountGaps(user);
  const [loaded, setLoaded] = useState(false);
  const [first, setFirst] = useState('');
  const [lastName, setLast] = useState('');
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<Direction>('forward');
  const lastRef = useRef<BigInputHandle>(null);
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

  const username = typed ?? (nameMissing ? usernameFrom(first, lastName) : suggestion);
  const check = useUsernameCheck(token, gaps.username ? username : '');

  const askName = gaps.name && !fromApple;
  const steps: Part[] = [...(askName ? (['name'] as const) : []), ...(gaps.email ? (['email'] as const) : []), ...(gaps.username ? (['username'] as const) : [])];
  const at = Math.min(index, Math.max(steps.length - 1, 0));
  const part = steps[at] ?? 'username';
  const last = at >= steps.length - 1;
  const emailText = email.trim();
  const firstName = first.trim();

  const problems: Record<Part, string | null> = {
    name: askName && (!firstName || !lastName.trim()) ? 'Add your first and last name.' : null,
    email:
      gaps.email === 'required' && !emailText
        ? 'Add your email.'
        : gaps.email && emailText && !looksLikeEmail(emailText)
          ? 'Check your email address.'
          : null,
    username: gaps.username && (check.state === 'idle' || check.state === 'refused') ? 'Pick a username that is available.' : null,
  };
  const problem = problems[part];
  const anyProblem = steps.map((p) => problems[p]).find(Boolean) ?? null;

  const move = (to: number) => {
    setError(null);
    setDirection(to > at ? 'forward' : 'back');
    setIndex(to);
  };
  const next = () => {
    if (problem) return;
    if (last) {
      if (!anyProblem && check.state !== 'checking') void save();
    } else {
      select();
      move(at + 1);
    }
  };

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api<User>('/users/me', {
        method: 'PATCH',
        token,
        body: {
          ...(gaps.name ? { display_name: fullName(first, lastName) } : {}),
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

  if (!loaded) {
    return <AuthShell step="loading" direction="forward" share={0.3} progress={null}>{null}</AuthShell>;
  }

  return (
    <AuthShell
      step={part}
      direction={direction}
      share={0.3}
      progress={null}
      footer={
        <View style={styles.actions}>
          <Button
            label={last ? 'Start planning' : 'Continue'}
            icon={last ? 'sparkles' : 'arrow.right'}
            onPress={next}
            busy={busy}
            busyLabel="Saving…"
            disabled={!!problem || (last && (!!anyProblem || check.state === 'checking'))}
            disabledReason={problem ?? anyProblem ?? undefined}
          />
          <Button label="Use a different account" variant="quiet" size="md" width="full" onPress={() => void signOut()} disabled={busy} />
        </View>
      }
    >
      <Rise index={0} style={styles.top}>
        {at > 0 ? (
          <Pressable onPress={() => move(at - 1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <SymbolView name="chevron.left" size={16} tintColor={theme.ink} />
            <Text style={styles.backText}>Back</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {steps.length > 1 ? (
          <View style={styles.dots} accessibilityLabel={`Step ${at + 1} of ${steps.length}`}>
            {steps.map((p, i) => (
              <View key={p} style={[styles.dot, i <= at && styles.dotOn, i === at && styles.dotNow]} />
            ))}
          </View>
        ) : null}
      </Rise>

      {part === 'name' ? (
        <View style={styles.fields}>
          <Rise index={1}>
            <Ask title="What should we call you?" hint="Your name shows on the trips you plan with friends." />
          </Rise>
          <Rise index={2}>
            <BigInput label="First name" icon="person" value={first} onChangeText={setFirst} placeholder="Ana" autoCapitalize="words" autoComplete="given-name" textContentType="givenName" autoFocus valid={!!firstName} onSubmitEditing={() => lastRef.current?.focus()} />
          </Rise>
          <Rise index={3}>
            <BigInput ref={lastRef} label="Last name" icon="person.2" value={lastName} onChangeText={setLast} placeholder="Silva" autoCapitalize="words" autoComplete="family-name" textContentType="familyName" returnKeyType={last ? 'done' : 'next'} valid={!!lastName.trim()} onSubmitEditing={next} />
          </Rise>
        </View>
      ) : null}

      {part === 'email' ? (
        <View style={styles.fields}>
          <Rise index={1}>
            <Ask
              title={gaps.email === 'hidden' ? 'Where can we reach you?' : "What's your email?"}
              reply={firstName && askName ? `Nice to meet you, ${firstName}.` : null}
              hint={gaps.email === 'hidden' ? 'Apple is hiding your address from us. Add one you read, or skip this to keep it private.' : 'For trip invites and booking updates.'}
            />
          </Rise>
          <Rise index={2}>
            <BigInput label={gaps.email === 'hidden' ? 'Email (optional)' : 'Email'} icon="envelope" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" autoFocus returnKeyType={last ? 'done' : 'next'} valid={!!emailText && looksLikeEmail(emailText)} onSubmitEditing={next} />
          </Rise>
        </View>
      ) : null}

      {part === 'username' ? (
        <View style={styles.fields}>
          <Rise index={1}>
            <Ask
              title="Pick your username"
              reply={firstName && askName && !gaps.email ? `Nice to meet you, ${firstName}. Now, how should friends find you?` : null}
              hint="It's yours alone: how friends find you and add you to trips."
            />
          </Rise>
          <Rise index={2} style={styles.under}>
            <BigInput label="Username" icon="at" value={username} onChangeText={setTyped} placeholder="ana.travels" autoComplete="username-new" textContentType="username" autoFocus={steps.length > 1} returnKeyType="done" valid={check.state === 'available'} onSubmitEditing={next} />
            <UsernameStatus check={check} />
          </Rise>
        </View>
      ) : null}

      <ErrorNote message={error} />
    </AuthShell>
  );
}

type Part = 'name' | 'email' | 'username';

const styles = createStyles(() => ({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28, marginBottom: space.md },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  backText: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.line },
  dotOn: { backgroundColor: theme.moss },
  dotNow: { width: 22 },
  fields: { gap: space.lg },
  under: { gap: space.sm },
  actions: { gap: space.xs },
}));
