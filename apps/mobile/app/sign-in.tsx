import * as AppleAuthentication from 'expo-apple-authentication';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { Appear } from '@/components/motion';
import { Button, ErrorNote, Field, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { keepAppleName } from '@/lib/appleName';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { createStyles, useScheme } from '@/components/theme';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE = require('@/assets/images/google-g.png');

const LOGO = {
  light: require('@/assets/images/brand/lockup-light.png'),
  dark: require('@/assets/images/brand/lockup-dark.png'),
};

export default function SignInScreen() {
  const scheme = useScheme();
  const { signIn, refused } = useSession();
  const [devAllowed, setDevAllowed] = useState(supabase === null);
  const [showDev, setShowDev] = useState(supabase === null);
  const [appleReady, setAppleReady] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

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
      if (!supabase) return;
      if (!email.trim()) throw new Error('Enter your email.');
      const { error: failure } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
      if (failure) throw failure;
      setCodeSent(true);
    });

  const verifyCode = () =>
    run('verify', async () => {
      if (!supabase) return;
      const { error: failure } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
      if (failure) throw failure;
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

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={false}
      >
      <Appear>
      <View style={styles.column}>
        <Image source={LOGO[scheme]} style={styles.mark} contentFit="contain" accessibilityLabel="Vyago" />
        <Text style={styles.lead}>
          One place for the trip you are planning, the stay you are living, and the records you already have.
        </Text>

        {supabase ? (
          <>
            {appleReady ? (
              <Button label="Continue with Apple" variant="secondary" icon="apple.logo" onPress={apple} busy={busy === 'apple'} />
            ) : null}
            <Button label="Continue with Google" variant="secondary" logo={GOOGLE} onPress={google} busy={busy === 'google'} />
            <Text style={styles.or}>or use your email</Text>
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" />
            {codeSent ? (
              <>
                <Field label="6-digit code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" />
                <Button label="Sign in" onPress={verifyCode} busy={busy === 'verify'} />
                <Pressable onPress={sendCode}>
                  <Text style={styles.link}>Send a new code</Text>
                </Pressable>
              </>
            ) : (
              <Button label="Email me a code" onPress={sendCode} busy={busy === 'code'} />
            )}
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
      </Appear>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = createStyles(() => ({
  page: {
    flex: 1,
    width: '100%',
    minHeight: Platform.OS === 'web' ? '100vh' : undefined,
    backgroundColor: theme.paper,
  },
  // Children stretch to the screen width; the column centres itself. Centring with alignItems here made the
  // animated wrapper shrink to its content, so the 100%-wide column overflowed the screen on the left.
  scroll: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  column: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: 14 },
  mark: { width: 180, aspectRatio: 900 / 247, marginBottom: 4 },
  lead: { color: theme.muted, fontSize: 17, lineHeight: 24, marginBottom: 8 },
  or: { color: theme.muted, textAlign: 'center', marginVertical: 4 },
  link: { color: theme.moss, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
  note: { color: theme.muted, fontSize: 13, lineHeight: 18 },
}));
