import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, Text, View } from 'react-native';

import { AuthShell, type Direction } from '@/components/auth/AuthShell';
import { BigInput } from '@/components/auth/BigInput';
import { EmailCodeStep } from '@/components/EmailCodeStep';
import { Ask, Rise } from '@/components/onboarding/parts';
import { Button, ErrorNote, Field, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { keepAppleName } from '@/lib/appleName';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { createStyles, useScheme } from '@/components/theme';

type Step = 'welcome' | 'email' | 'code';
const ORDER: Step[] = ['welcome', 'email', 'code'];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

WebBrowser.maybeCompleteAuthSession();

const GOOGLE = require('@/assets/images/google-g.png');

export default function SignInScreen() {
  useScheme();
  const { signIn, refused } = useSession();
  const [devAllowed, setDevAllowed] = useState(supabase === null);
  const [showDev, setShowDev] = useState(supabase === null);
  const [appleReady, setAppleReady] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<{ email: string; expiresIn: number; devCode: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('welcome');
  const [direction, setDirection] = useState<Direction>('forward');

  useEffect(() => {
    api<{ dev_login: boolean }>('/auth/config')
      .then((config) => setDevAllowed(config.dev_login))
      .catch(() => undefined);
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleReady).catch(() => setAppleReady(false));
  }, []);

  async function run(key: string, action: () => Promise<void>) {
    setError(null);
    setBusy(key);
    try {
      await action();
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ERR_REQUEST_CANCELED') return;
      setError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setBusy(null);
    }
  }

  const sendCode = () =>
    run('code', async () => {
      const address = email.trim();
      if (!EMAIL.test(address)) throw new Error('Enter a valid email address.');
      const out = await api<{ expires_in?: number; dev_code?: string | null }>('/auth/email/start', { body: { email: address } });
      setSent({ email: address, expiresIn: out.expires_in ?? 600, devCode: out.dev_code ?? null });
      setDirection('forward');
      setStep('code');
    });

  const apple = () =>
    run('apple', async () => {
      if (!supabase) return;
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) throw new Error('Apple did not return a sign-in token.');
      // Saved before signing in, so the next screen already has it.
      await keepAppleName({ first: credential.fullName?.givenName?.trim() ?? '', last: credential.fullName?.familyName?.trim() ?? '' });
      const { error: failure } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken });
      if (failure) throw failure;
    });

  const google = () =>
    run('google', async () => {
      if (!supabase) return;
      // Always return to the app's own scheme, even in Expo Go: Supabase refuses exp:// redirect
      // URLs, and the iOS sign-in sheet catches vyago:// itself without the scheme being installed.
      // Supabase must allow it under Authentication > URL Configuration > Redirect URLs (vyago://**).
      const redirectTo = 'vyago://auth-callback';
      const { data, error: failure } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (failure || !data.url) throw failure ?? new Error('Google sign-in is not available.');
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') return;
      const returned = new URL(result.url);
      const params = new URLSearchParams(returned.hash.replace(/^#/, ''));
      returned.searchParams.forEach((value, key) => params.set(key, value));
      const problem = params.get('error_description') ?? params.get('error');
      if (problem) throw new Error(problem);
      const authCode = params.get('code');
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      if (authCode) {
        const { error: exchange } = await supabase.auth.exchangeCodeForSession(authCode);
        if (exchange) throw exchange;
      } else if (accessToken && refreshToken) {
        const { error: restore } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (restore) throw restore;
      } else {
        throw new Error('Google sign-in was not completed.');
      }
    });

  const devSignIn = () =>
    run('dev', async () => {
      if (!name.trim() || !email.trim()) throw new Error('Name and email are both required.');
      try {
        await signIn(email, name);
      } catch (err) {
        throw new Error(err instanceof ApiError ? err.message : 'Could not sign in.');
      }
    });

  const go = (next: Step) => {
    setError(null);
    setDirection(ORDER.indexOf(next) >= ORDER.indexOf(step) ? 'forward' : 'back');
    setStep(next);
  };
  const back = useMemo(
    () => (step === 'code' ? () => { setSent(null); go('email'); } : step === 'email' ? () => go('welcome') : null),
    // go only reads step, so step is the whole dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step],
  );

  // Android's back button walks back through the steps before leaving the app.
  useEffect(() => {
    if (!back) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [back]);

  const emailOk = EMAIL.test(email.trim());
  const shown = step === 'code' && !sent ? 'email' : step;

  return (
    <AuthShell
      step={shown}
      direction={direction}
      share={shown === 'welcome' ? 0.46 : 0.3}
      progress={null}
      brand={shown === 'welcome'}
      footer={
        shown === 'email' ? (
          <Button label="Email me a code" icon="arrow.right" onPress={sendCode} busy={busy === 'code'} busyLabel="Sending…" disabled={!emailOk} disabledReason="Enter your email first" />
        ) : null
      }
    >
      {back ? (
        <Rise index={0}>
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <SymbolView name="chevron.left" size={16} tintColor={theme.ink} />
            <Text style={styles.backText}>Back</Text>
          </Pressable>
        </Rise>
      ) : null}

      {shown === 'welcome' ? (
        <View style={styles.stack}>
          <Rise index={0}>
            <Ask title="Every trip, one place" hint="Plan it together, live it day by day, and keep every booking and receipt where you can find it." />
          </Rise>
          {supabase ? (
            <>
              {appleReady ? (
                <Rise index={1}>
                  <Button label="Continue with Apple" variant="secondary" icon="apple.logo" iconSize={22} onPress={apple} busy={busy === 'apple'} />
                </Rise>
              ) : null}
              <Rise index={2}>
                <Button label="Continue with Google" variant="secondary" logo={GOOGLE} onPress={google} busy={busy === 'google'} />
              </Rise>
              <Rise index={3}>
                <Button label="Continue with email" icon="envelope.fill" onPress={() => go('email')} />
              </Rise>
              <Rise index={4}>
                <Text style={styles.fine}>No passwords. We email you a code each time you sign in.</Text>
              </Rise>
            </>
          ) : null}

          {devAllowed && supabase && !showDev ? (
            <Pressable onPress={() => setShowDev(true)}>
              <Text style={styles.link}>Developer sign-in</Text>
            </Pressable>
          ) : null}

          {devAllowed && showDev ? (
            <>
              <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" />
              {supabase ? null : <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" />}
              <Button label="Continue" onPress={devSignIn} busy={busy === 'dev'} />
              <Text style={styles.note}>Development sign-in: email only, for testing. Not available in store builds.</Text>
            </>
          ) : null}

          <ErrorNote message={error ?? (busy ? null : refused)} />
        </View>
      ) : null}

      {shown === 'email' ? (
        <View style={styles.stack}>
          <Rise index={1}>
            <Ask title="What's your email?" hint="We'll send you a 6-digit code. No password to remember." />
          </Rise>
          <Rise index={2}>
            <BigInput
              label="Email"
              icon="envelope"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={() => emailOk && sendCode()}
              valid={emailOk}
              autoFocus
            />
          </Rise>
          <ErrorNote message={error} />
        </View>
      ) : null}

      {shown === 'code' && sent ? (
        <EmailCodeStep email={sent.email} devCode={sent.devCode} expiresIn={sent.expiresIn} onBack={() => back?.()} />
      ) : null}
    </AuthShell>
  );
}

const styles = createStyles(() => ({
  stack: { gap: 14 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginBottom: 14, paddingVertical: 4 },
  backText: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  fine: { color: theme.faint, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 2 },
  link: { color: theme.moss, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
  note: { color: theme.muted, fontSize: 13, lineHeight: 18 },
}));
