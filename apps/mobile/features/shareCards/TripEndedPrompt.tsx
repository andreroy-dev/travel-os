import AsyncStorage from '@react-native-async-storage/async-storage';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { SHARE_CARDS } from '@/lib/flags';

import { endedPromptKey, endedRecently, localIso } from './entryLogic';

/**
 * "Your {title} card is ready" (spec 11.1): shown on a trip that ended in the last 14 days until it is
 * opened or dismissed, then never again for that trip (remembered on the device).
 */
export function TripEndedPrompt({ tripId, title, endDate, onOpen }: {
  tripId: string; title: string; endDate: string | null | undefined; onOpen: () => void;
}) {
  useScheme();
  const eligible = SHARE_CARDS && !!tripId && endedRecently(endDate, localIso(new Date()));
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!eligible) return;
    let live = true;
    AsyncStorage.getItem(endedPromptKey(tripId))
      .then((seen) => live && setShow(!seen))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [eligible, tripId]);

  if (!eligible || !show) return null;

  const remember = () => {
    setShow(false);
    void AsyncStorage.setItem(endedPromptKey(tripId), '1').catch(() => undefined);
  };

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.body}
        onPress={() => {
          remember();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Your ${title} card is ready. Open share cards`}
      >
        <SymbolView name="square.and.arrow.up" size={18} tintColor={theme.mossDeep} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>Your {title} card is ready</Text>
          <Text style={styles.sub}>Share the trip as a card for Stories or a post.</Text>
        </View>
      </Pressable>
      <Pressable onPress={remember} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={4} style={styles.close}>
        <SymbolView name="xmark" size={13} tintColor={theme.faint} />
      </Pressable>
    </View>
  );
}

const styles = createStyles(() => ({
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 16,
    borderWidth: 1, borderColor: theme.line, paddingLeft: 14, marginBottom: 12,
  },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12 },
  title: { color: theme.ink, fontWeight: '700', fontSize: 16 },
  sub: { color: theme.muted, fontSize: 14 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
}));
