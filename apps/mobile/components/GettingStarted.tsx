import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';

import { PressableScale, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { api } from '@/lib/api';
import { success, tap } from '@/lib/haptics';
import type { Preferences } from '@/lib/types';

const FLAGS_KEY = 'travelos.checklist.tapped';
type Item = { id: string; icon: SFSymbol; text: string; done: boolean; go: () => void };

/**
 * The getting-started checklist on Home. It stays until everything is done or it is dismissed.
 * Some steps are detected (a saved item, a trip, a passport, reminders). The rest count once the person
 * has opened the place where they happen, because nothing on the server says "invited a friend" yet.
 */
export function GettingStarted({ token, hasTrip, dream, dreamCountry, onChanged }: { token: string; hasTrip: boolean; dream?: string | null; dreamCountry?: string | null; onChanged?: () => void }) {
  useScheme();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [saved, setSaved] = useState(false);
  const [tapped, setTapped] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(() => {
    api<Preferences>('/preferences', { token }).then(setPrefs).catch(() => undefined);
    api<unknown[]>('/saved-listings', { token }).then((r) => setSaved(r.length > 0)).catch(() => undefined);
    void AsyncStorage.getItem(FLAGS_KEY).then((v) => setTapped(v ? (JSON.parse(v) as string[]) : [])).catch(() => undefined);
  }, [token]);
  useEffect(load, [load]);

  const touch = (id: string) => {
    const next = Array.from(new Set([...tapped, id]));
    setTapped(next);
    void AsyncStorage.setItem(FLAGS_KEY, JSON.stringify(next)).catch(() => undefined);
  };
  const go = (id: string, path: string) => () => {
    tap();
    touch(id);
    router.push(path as never);
  };

  if (!prefs || prefs.checklist_dismissed || hidden) return null;
  const items: Item[] = [
    { id: 'save', icon: 'bookmark', text: 'Save a flight or stay', done: saved, go: go('save', '/(tabs)/discover') },
    {
      id: 'trip',
      icon: 'suitcase',
      text: dream ? `Create your ${dream} trip` : 'Create a trip',
      done: hasTrip,
      go: go('trip', `/new-space?title=${encodeURIComponent(dream ? `${dream} trip` : '')}&place=${encodeURIComponent(dream ?? '')}`),
    },
    { id: 'invite', icon: 'person.badge.plus', text: 'Invite a friend', done: tapped.includes('invite'), go: go('invite', '/(tabs)/trips') },
    { id: 'remind', icon: 'bell', text: 'Turn on reminders', done: prefs.notifications_enabled === true && tapped.includes('remind'), go: go('remind', '/notify-prime') },
    { id: 'passport', icon: 'person.text.rectangle', text: 'Add your passport for visa notes', done: !!prefs.passport_nationality, go: go('passport', '/onboarding?part=passport') },
    { id: 'photos', icon: 'photo.on.rectangle', text: 'Share your first photos', done: tapped.includes('photos'), go: go('photos', '/(tabs)/trips') },
    { id: 'gmail', icon: 'envelope', text: 'Connect Gmail so bookings file themselves', done: tapped.includes('gmail'), go: go('gmail', '/gmail') },
  ];
  const count = items.filter((i) => i.done).length;
  if (count === items.length) return null;

  async function dismiss() {
    tap();
    setHidden(true);
    await api('/preferences', { token, method: 'PUT', body: { checklist_dismissed: true } }).catch(() => undefined);
    onChanged?.();
  }

  return (
    <Animated.View entering={reduced ? FadeIn : FadeInDown.duration(360)} style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Getting started</Text>
          <Text style={styles.sub}>{`${count} of ${items.length} done`}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss checklist" onPress={dismiss} hitSlop={12}>
          <Text style={styles.dismiss}>Hide</Text>
        </Pressable>
      </View>
      <Progress value={count / items.length} />
      {items.map((item) => (
        <PressableScale key={item.id} onPress={item.go} style={styles.row} disabled={item.done}>
          <View style={[styles.tick, item.done && styles.tickOn]}>
            {item.done ? <SymbolView name="checkmark" tintColor="#fff" size={12} /> : <SymbolView name={item.icon} tintColor={theme.moss} size={14} />}
          </View>
          <Text style={[styles.text, item.done && styles.textDone]}>{item.text}</Text>
          {!item.done ? <SymbolView name="chevron.right" tintColor={theme.muted} size={12} /> : null}
        </PressableScale>
      ))}
    </Animated.View>
  );
}

/** The trip made from the dream answer. Tapping it opens the new-trip form already filled in. */
export function DreamDraft({ dream, onCreate }: { dream: string; onCreate: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? FadeIn : FadeInDown.duration(360)}>
      <PressableScale
        onPress={() => {
          success();
          onCreate();
        }}
        style={styles.draft}>
        <Text style={styles.draftKicker}>DRAFT · FROM YOUR DREAM</Text>
        <Text style={styles.draftTitle}>{`${dream} trip`}</Text>
        <Text style={styles.draftBody}>Flights, best days and a 3-day plan are ready. Tap to turn it into a real trip.</Text>
      </PressableScale>
    </Animated.View>
  );
}

function Progress({ value }: { value: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(value, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [value, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.fill, style]} />
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.card, borderRadius: 22, padding: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  sub: { color: theme.muted, fontSize: 13, marginTop: 2 },
  dismiss: { color: theme.muted, fontSize: 14, fontWeight: '600' },
  track: { height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: theme.moss },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  tick: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(23,107,97,0.12)', alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: theme.moss },
  text: { flex: 1, color: theme.ink, fontSize: 15, fontWeight: '600' },
  textDone: { color: theme.muted, textDecorationLine: 'line-through' },
  draft: { backgroundColor: theme.hero, borderRadius: 22, padding: 18, gap: 6 },
  draftKicker: { color: 'rgba(255,255,255,0.78)', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  draftTitle: { color: theme.onHero, fontSize: 24, fontWeight: '800' },
  draftBody: { color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 21 },
}));
