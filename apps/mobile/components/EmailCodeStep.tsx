import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Ask, Rise } from '@/components/onboarding/parts';
import { Button, ErrorNote, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { error as hapticError, select, success as hapticSuccess } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const MARK = require('@/assets/images/brand/mark.png');
const LENGTH = 6;
const STAGE = 210;
const PARTICLES = 18;

/** A true green for the "code accepted" moment; the brand mint reads as teal next to the red error state. */
const SUCCESS_GREEN = '#2FBF71';

type Phase = 'idle' | 'checking' | 'success' | 'error';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The second step of email sign-in: six boxes for the emailed code, then a checking animation (the Vyago
 * mark with three dots circling it), a green burst when the code is right and a red shake when it is not.
 *
 * The code is checked by our API. The app only swaps the one-time token it gets back for a session AFTER the
 * success animation, because a session makes the sign-in gate swap this screen away.
 */
export function EmailCodeStep({
  email,
  devCode,
  expiresIn,
  onBack,
}: {
  email: string;
  devCode?: string | null;
  expiresIn: number;
  onBack: () => void;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const { signIn } = useSession();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [code, setCode] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(devCode ?? null);
  const [cooldown, setCooldown] = useState(45);
  const [resending, setResending] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const check = useCallback(
    async (value: string) => {
      if (sending.current) return;
      sending.current = true;
      setMessage(null);
      setPhase('checking');
      input.current?.blur();
      try {
        // Never flash the result faster than the animation can be read.
        const [result] = await Promise.all([
          api<{ token_hash: string | null; access_token?: string }>('/auth/email/verify', { body: { email, code: value } }),
          wait(reduced ? 200 : 1100),
        ]);
        setPhase('success');
        hapticSuccess();
        // Let the success moment play out (about 3.3 s) before the session swaps this screen for the app.
        await wait(reduced ? 300 : 3300);
        if (result.token_hash && supabase) {
          const { error: failure } = await supabase.auth.verifyOtp({ token_hash: result.token_hash, type: 'email' });
          if (failure) throw new Error('Could not finish signing you in. Ask for a new code.');
        } else if (result.access_token) {
          await signIn(email, email.split('@')[0]);
        } else {
          throw new Error('Could not finish signing you in. Ask for a new code.');
        }
      } catch (err) {
        setPhase('error');
        hapticError();
        setMessage(err instanceof ApiError || err instanceof Error ? err.message : 'That did not work. Try again.');
        await wait(reduced ? 300 : 1300);
        setCode('');
        setPhase('idle');
        setTimeout(() => input.current?.focus(), 50);
      } finally {
        sending.current = false;
      }
    },
    [email, reduced, signIn],
  );

  const change = (text: string) => {
    if (phase !== 'idle') return;
    let digits = text.replace(/\D/g, '');
    // A paste (from the keyboard's suggestion bar, the long-press menu or "Paste code") can arrive on top of
    // digits already typed, or wrapped in words ("Your code is 123 456"): keep the newest six digits.
    if (digits.length > LENGTH) digits = digits.slice(-LENGTH);
    if (digits.length > code.length) select();
    setCode(digits);
    if (digits.length === LENGTH) void check(digits);
  };

  const pasteCode = async () => {
    const text = await Clipboard.getStringAsync().catch(() => '');
    const digits = text.replace(/\D/g, '');
    if (digits.length < LENGTH) {
      setMessage(`Copy the ${LENGTH}-digit code from the email first, then tap Paste code.`);
      return;
    }
    setMessage(null);
    change(digits.slice(0, LENGTH));
  };

  const resend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setMessage(null);
    try {
      const out = await api<{ dev_code?: string }>('/auth/email/start', { body: { email } });
      setHint(out.dev_code ?? null);
      setCooldown(45);
      setCode('');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send a new code.');
    } finally {
      setResending(false);
    }
  };

  const minutes = Math.max(1, Math.round(expiresIn / 60));
  return (
    <View style={styles.wrap}>
      <Rise index={0}>
        <Ask
          title="Check your inbox"
          hint={phase === 'success' ? undefined : `Enter the ${LENGTH}-digit code we sent to ${email}. It works for ${minutes} minutes.`}
          reply={phase === 'success' ? "You're in. Welcome to Vyago." : null}
        />
      </Rise>

      <Rise index={1} style={styles.stageBox}>
        <Boxes code={code} phase={phase} reduced={reduced} onPress={() => input.current?.focus()} />
        <Stage phase={phase} reduced={reduced} />
        {/* The real input sits over the boxes (nearly invisible) so long-press shows iOS's Paste menu and
            the keyboard's suggested code lands here. */}
        <TextInput
          ref={input}
          value={code}
          onChangeText={change}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          caretHidden
          contextMenuHidden={false}
          selectTextOnFocus={false}
          editable={phase === 'idle'}
          style={styles.overlay}
          pointerEvents={phase === 'idle' ? 'auto' : 'none'}
          accessibilityLabel={`${LENGTH}-digit sign-in code`}
        />
      </Rise>


      <Text style={styles.status} accessibilityLiveRegion="polite">
        {phase === 'checking' ? 'Checking your code…' : ''}
      </Text>
      {phase === 'idle' || phase === 'error' ? <ErrorNote message={message} /> : null}

      {hint && __DEV__ && phase === 'idle' ? (
        <Pressable onPress={() => change(hint)}>
          <Text style={styles.hint}>Development code: {hint} (tap to fill)</Text>
        </Pressable>
      ) : null}

      {phase === 'idle' ? (
        <Rise index={2}>
          <Button label="Paste code" variant="secondary" size="md" icon="doc.on.clipboard" onPress={pasteCode} />
        </Rise>
      ) : null}

      {Platform.OS === 'ios' && phase === 'idle' ? (
        <Rise index={3}>
          <Button label="Open Mail" variant="secondary" size="md" icon="envelope.open" onPress={() => Linking.openURL('message://').catch(() => undefined)} />
        </Rise>
      ) : null}

      <Pressable onPress={resend} disabled={cooldown > 0 || resending || phase !== 'idle'} accessibilityRole="button">
        <Text style={[styles.link, (cooldown > 0 || phase !== 'idle') && styles.linkOff]}>
          {cooldown > 0 ? `Send a new code in ${cooldown}s` : resending ? 'Sending…' : 'Send a new code'}
        </Text>
      </Pressable>
      <Pressable onPress={onBack} disabled={phase === 'checking' || phase === 'success'} accessibilityRole="button">
        <Text style={[styles.link, styles.linkQuiet]}>Use a different email</Text>
      </Pressable>
    </View>
  );
}

/** The six boxes. While checking they slide together and fade into the stage; on an error they shake in red. */
function Boxes({ code, phase, reduced, onPress }: { code: string; phase: Phase; reduced: boolean; onPress: () => void }) {
  const collapse = useSharedValue(0);
  const shake = useSharedValue(0);
  const away = phase === 'checking' || phase === 'success';

  useEffect(() => {
    collapse.value = withTiming(away ? 1 : 0, { duration: reduced ? 120 : 420, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  }, [away, reduced, collapse]);

  useEffect(() => {
    if (phase !== 'error' || reduced) return;
    shake.value = withSequence(
      withTiming(-12, { duration: 55 }),
      withTiming(12, { duration: 90 }),
      withTiming(-10, { duration: 90 }),
      withTiming(8, { duration: 80 }),
      withTiming(-4, { duration: 70 }),
      withTiming(0, { duration: 60 }),
    );
  }, [phase, reduced, shake]);

  const row = useAnimatedStyle(() => ({
    opacity: 1 - collapse.value,
    transform: [{ translateX: shake.value }, { scale: 1 - collapse.value * 0.35 }],
  }));

  return (
    <Animated.View style={[styles.row, row]} pointerEvents={away ? 'none' : 'auto'}>
      {Array.from({ length: LENGTH }, (_, index) => (
        <Pressable key={index} onPress={onPress} accessible={false}>
          <Cell char={code[index]} active={phase === 'idle' && index === Math.min(code.length, LENGTH - 1)} bad={phase === 'error'} />
        </Pressable>
      ))}
    </Animated.View>
  );
}

function Cell({ char, active, bad }: { char?: string; active: boolean; bad: boolean }) {
  const pop = useSharedValue(1);
  useEffect(() => {
    if (char) pop.value = withSequence(withTiming(1.12, { duration: 70 }), withSpring(1, { damping: 12, stiffness: 300 }));
  }, [char, pop]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Animated.View
      style={[
        styles.cell,
        active && styles.cellActive,
        char ? styles.cellFilled : null,
        bad && styles.cellBad,
        style,
      ]}>
      <Text style={[styles.digit, bad && { color: theme.danger }]}>{char ?? ''}</Text>
    </Animated.View>
  );
}

/** The checking, success and error graphic: sits centred over the boxes and only shows after they collapse. */
function Stage({ phase, reduced }: { phase: Phase; reduced: boolean }) {
  const show = useSharedValue(0);
  const spin = useSharedValue(0);
  const pulse = useSharedValue(0);
  const ring = useSharedValue(0);
  const burst = useSharedValue(0);
  const tint = useSharedValue(0); // 0 brand, 1 green

  const live = phase === 'checking' || phase === 'success';
  useEffect(() => {
    show.value = withDelay(live ? (reduced ? 0 : 220) : 0, withTiming(live ? 1 : 0, { duration: 260 }));
  }, [live, reduced, show]);

  useEffect(() => {
    if (phase === 'checking' && !reduced) {
      spin.value = 0;
      spin.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false);
      pulse.value = withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0, { duration: 650 })), -1, false);
    } else {
      cancelAnimation(spin);
      cancelAnimation(pulse);
      pulse.value = withTiming(0, { duration: 200 });
    }
  }, [phase, reduced, spin, pulse]);

  useEffect(() => {
    tint.value = withTiming(phase === 'success' ? 1 : 0, { duration: 280 });
    if (phase === 'success') {
      ring.value = 0;
      burst.value = 0;
      ring.value = withTiming(1, { duration: reduced ? 1 : 1600, easing: Easing.out(Easing.cubic) });
      burst.value = withTiming(1, { duration: reduced ? 1 : 1400, easing: Easing.out(Easing.cubic) });
    }
  }, [phase, reduced, tint, ring, burst]);

  const wrap = useAnimatedStyle(() => ({ opacity: show.value, transform: [{ scale: 0.8 + show.value * 0.2 }] }));
  const orbit = useAnimatedStyle(() => ({
    opacity: 1 - tint.value,
    transform: [{ rotate: `${spin.value * 360}deg` }],
  }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: 1 - tint.value,
    transform: [{ scale: 1 + pulse.value * 0.1 }],
  }));
  const disc = useAnimatedStyle(() => ({ opacity: tint.value, transform: [{ scale: 0.4 + tint.value * 0.6 }] }));
  const ringA = useAnimatedStyle(() => ({ opacity: (1 - ring.value) * 0.55, transform: [{ scale: 0.6 + ring.value * 1.5 }] }));
  const ringB = useAnimatedStyle(() => ({
    opacity: Math.max(0, 0.45 - ring.value * 0.45) * (ring.value > 0.12 ? 1 : 0),
    transform: [{ scale: 0.5 + ring.value * 1.15 }],
  }));

  return (
    <Animated.View style={[styles.stage, wrap]} pointerEvents="none">
      <Animated.View style={[styles.ring, { borderColor: theme.moss }, ringA]} />
      <Animated.View style={[styles.ring, { borderColor: theme.moss }, ringB]} />
      {Array.from({ length: PARTICLES }, (_, index) => (
        <Particle key={index} index={index} progress={burst} />
      ))}
      <Animated.View style={[styles.orbit, orbit]}>
        {[0, 120, 240].map((angle, index) => (
          <View key={angle} style={[styles.dotArm, { transform: [{ rotate: `${angle}deg` }] }]}>
            <View style={[styles.dot, { opacity: 1 - index * 0.28 }]} />
          </View>
        ))}
      </Animated.View>
      <Animated.View style={markStyle}>
        <Image source={MARK} style={styles.mark} contentFit="contain" accessibilityLabel="Vyago" />
      </Animated.View>
      <Animated.View style={[styles.disc, disc]}>
        <SymbolView name="checkmark" size={60} weight="bold" tintColor="#FFFFFF" />
      </Animated.View>
    </Animated.View>
  );
}

function Particle({ index, progress }: { index: number; progress: { value: number } }) {
  const angle = (index / PARTICLES) * Math.PI * 2;
  const reach = index % 2 === 0 ? 118 : 88;
  const style = useAnimatedStyle(() => ({
    opacity: progress.value === 0 ? 0 : 1 - progress.value,
    transform: [
      { translateX: Math.cos(angle) * reach * progress.value },
      { translateY: Math.sin(angle) * reach * progress.value },
      { scale: 1 - progress.value * 0.5 },
    ],
  }));
  return <Animated.View style={[styles.particle, index % 3 === 0 && styles.particleAlt, style]} />;
}

const styles = createStyles(() => ({
  wrap: { gap: 14, alignItems: 'stretch' },
  stageBox: { height: STAGE, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center', position: 'absolute' },
  cell: {
    width: 46,
    height: 58,
    borderRadius: 14,
    backgroundColor: theme.surface,
    borderWidth: 1.5,
    borderColor: theme.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellActive: { borderColor: theme.moss },
  cellFilled: { borderColor: theme.moss, backgroundColor: theme.mossFill },
  cellBad: { borderColor: theme.danger, backgroundColor: theme.dangerBg },
  digit: { color: theme.ink, fontSize: 26, fontWeight: '700' },
  // Not opacity 0: iOS stops sending touches to views below 1% opacity, which would kill long-press Paste.
  overlay: { position: 'absolute', width: LENGTH * 46 + (LENGTH - 1) * 8, height: 64, opacity: 0.02, color: 'transparent', fontSize: 16 },
  stage: { position: 'absolute', width: STAGE, height: STAGE, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 132, height: 132, borderRadius: 66, borderWidth: 3 },
  orbit: { position: 'absolute', width: 148, height: 148 },
  dotArm: { position: 'absolute', width: 148, height: 148, alignItems: 'center' },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: theme.moss },
  mark: { width: 88, height: 88 },
  disc: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: SUCCESS_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  particle: { position: 'absolute', width: 11, height: 11, borderRadius: 6, backgroundColor: SUCCESS_GREEN },
  particleAlt: { backgroundColor: '#F2B84B', width: 8, height: 8, borderRadius: 4 },
  status: { color: theme.muted, textAlign: 'center', minHeight: 20, fontSize: 15 },
  hint: { color: theme.muted, textAlign: 'center', fontSize: 13 },
  link: { color: theme.moss, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
  linkOff: { color: theme.muted },
  linkQuiet: { fontWeight: '500' },
}));
