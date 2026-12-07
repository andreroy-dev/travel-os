import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { PressableScale, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { api } from '@/lib/api';
import { tap } from '@/lib/haptics';
import type { Preferences } from '@/lib/types';

const KEY = 'travelos.passportPrompt.dismissed';

/**
 * Asked at the moment it matters (a trip's screen), not during first run. Shows only while no passport
 * nationality is saved, and "Later" hides it for good on this phone.
 */
export function PassportPrompt({ token }: { token: string }) {
  useScheme();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [show, setShow] = useState(false);

  // Re-checks every time the trip screen comes back into focus, so the card goes the moment a passport is saved.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        if (await AsyncStorage.getItem(KEY).catch(() => null)) {
          if (live) setShow(false);
          return;
        }
        const prefs = await api<Preferences>('/preferences', { token }).catch(() => null);
        if (live && prefs) setShow(!prefs.passport_nationality);
      })();
      return () => {
        live = false;
      };
    }, [token]),
  );

  if (!show) return null;
  return (
    <Animated.View entering={reduced ? FadeIn : FadeInDown.duration(320)} style={styles.card}>
      <SymbolView name="person.text.rectangle" tintColor={theme.moss} size={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title}>Add your passport</Text>
        <Text style={styles.body}>So visa and entry notes fit you. Only the country is needed.</Text>
      </View>
      <PressableScale
        onPress={() => {
          tap();
          router.push('/onboarding?part=passport' as never);
        }}
        style={styles.add}>
        <Text style={styles.addText}>Add</Text>
      </PressableScale>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hide passport prompt"
        hitSlop={10}
        onPress={() => {
          setShow(false);
          void AsyncStorage.setItem(KEY, '1').catch(() => undefined);
        }}>
        <Text style={styles.later}>Later</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = createStyles(() => ({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.mossSoft, borderRadius: 16, padding: 14 },
  title: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  body: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  add: { backgroundColor: theme.moss, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
  addText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  later: { color: theme.muted, fontSize: 13, fontWeight: '600' },
}));
