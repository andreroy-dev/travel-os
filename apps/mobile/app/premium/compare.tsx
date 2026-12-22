import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Appear, curve, duration, useReducedMotion } from '@/components/motion';
import { CtaButton, parts, useBigText } from '@/components/paywall/parts';
import { radius, theme } from '@/components/tokens';
import { createStyles, useScheme } from '@/components/theme';
import { Button } from '@/components/ui';
import { goBack } from '@/lib/nav';
import { PASS_TIERS, choosePlan } from '@/lib/paywall';
import { listPrices, loadPlan, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';

type Col = 'free' | 'keeper' | 'premium';
const COLS: { key: Col; name: string; price: string }[] = [
  { key: 'free', name: 'Free', price: '$0' },
  { key: 'keeper', name: 'Keeper', price: `${listPrices.keeper.yearly}/yr` },
  { key: 'premium', name: 'Premium', price: `${listPrices.premium.yearly}/yr` },
];
const ROWS: [string, string, string, string][] = [
  ['Active trips', '5', '5', 'Unlimited'],
  ['AI messages', '8 a day · 40 a month', '8 a day · 40 a month', '150 a day'],
  ['Itinerary drafts', '3 a month', '3 a month', 'Unlimited'],
  ['Photo storage', '1 GB shared', '75 GB, kept after the trip', '100 GB'],
  ['Video size', 'Up to 100 MB', 'Up to 2 GB', 'Up to 5 GB'],
  ['Trip film', 'Preview, watermark', 'Full film + my-trip cuts', 'Full film + my-trip cuts'],
];

/** A soft moss band that slides in behind your current plan's column. */
function Highlight({ index, width }: { index: number; width: number }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withDelay(reduced ? 0 : 260, withTiming(1, { duration: reduced ? duration.reduced : duration.slow, easing: curve.decelerate }));
  }, [o, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scaleY: 0.92 + o.value * 0.08 }] }));
  if (!width) return null;
  return <Animated.View pointerEvents="none" style={[styles.highlight, { left: width * (index + 1), width }, style]} />;
}

/** Wireframe B: Free, Memory Keeper and Premium side by side, plus the Trip Pass. */
export default function CompareScreen() {
  useScheme();
  const router = useRouter();
  const { trip } = useLocalSearchParams<{ trip?: string }>();
  const { token } = useSession();
  const insets = useSafeAreaInsets();
  const big = useBigText();
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [colW, setColW] = useState(0);
  useEffect(() => {
    if (token) loadPlan(token).then(setInfo).catch(() => undefined);
  }, [token]);
  const current: Col = info?.plan ?? 'free';
  // No plan to choose until paid plans are open.
  const open = info?.billing_enabled === true;
  const currentIndex = COLS.findIndex((c) => c.key === current);

  const choose = (plan: 'keeper' | 'premium') => {
    // Back to the paywall underneath with that plan picked; opened on its own, open the paywall.
    if (choosePlan(plan)) router.back();
    else router.replace({ pathname: '/premium', params: { trigger: 'plan', plan, ...(trip ? { trip } : {}) } } as never);
  };

  return (
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}>
      <Appear index={0}>
        <Text style={parts.cardSub}>Your trips, bookings and itinerary are free on every plan.</Text>
      </Appear>
      {big ? (
        COLS.map((c, ci) => (
          <Appear key={c.key} index={ci + 1}>
            <View style={[styles.stackCard, c.key === current && styles.stackOn]}>
              <Text style={styles.colName}>{`${c.name} · ${c.price}${c.key === current ? ' · Your plan' : ''}`}</Text>
              {ROWS.map((r) => (
                <Text key={r[0]} style={styles.cell}>{`${r[0]}: ${r[ci + 1]}`}</Text>
              ))}
            </View>
          </Appear>
        ))
      ) : (
        <View style={styles.table} onLayout={(e) => setColW(e.nativeEvent.layout.width / 4)}>
          <Highlight index={currentIndex} width={colW} />
          <View style={styles.row}>
            <View style={styles.label} />
            {COLS.map((c) => (
              <View key={c.key} style={styles.col}>
                <Text style={[styles.colName, c.key === 'premium' && { color: theme.moss }]}>{c.name}</Text>
                <Text style={styles.colPrice}>{c.price}</Text>
                {c.key === current ? <Text style={styles.yours}>Your plan</Text> : null}
              </View>
            ))}
          </View>
          {ROWS.map((r, i) => (
            <Appear key={r[0]} index={i + 1}>
              <View style={[styles.row, styles.rule]} accessible accessibilityLabel={`${r[0]}: Free ${r[1]}, Memory Keeper ${r[2]}, Premium ${r[3]}`}>
                <Text style={[styles.label, styles.labelText]}>{r[0]}</Text>
                {[r[1], r[2], r[3]].map((v, ci) => (
                  <Text key={ci} style={[styles.col, styles.cell, ci === 2 && styles.prem]}>
                    {v}
                  </Text>
                ))}
              </View>
            </Appear>
          ))}
        </View>
      )}
      <Appear index={8}>
        <View style={styles.pass}>
          <Text style={styles.passTitle}>Trip Pass · for one trip</Text>
          <Text style={parts.cardSub}>No subscription. Everyone on the trip shares the space and the full film. Videos up to 1 GB.</Text>
          {PASS_TIERS.map((t) => (
            <View key={t.tier} style={styles.passRow}>
              <Text style={styles.labelText}>{`${t.label} · ${t.storage} · ${t.days} days`}</Text>
              <Text style={styles.prem}>{t.price}</Text>
            </View>
          ))}
        </View>
      </Appear>
      <Appear index={9}>
        <View style={{ gap: 8 }}>
          {open && current !== 'premium' ? <CtaButton label="Choose Premium" onPress={() => choose('premium')} /> : null}
          {open && current === 'free' ? <Button label="Choose Memory Keeper" variant="secondary" onPress={() => choose('keeper')} /> : null}
          <Button label="Close" variant="quiet" onPress={() => goBack()} />
        </View>
      </Appear>
    </ScrollView>
  );
}

const styles = createStyles(() => ({
  scroll: { padding: 20, gap: 16, backgroundColor: theme.bg },
  table: { backgroundColor: theme.card, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, paddingVertical: 8, overflow: 'hidden' },
  highlight: { position: 'absolute', top: 0, bottom: 0, backgroundColor: theme.mossSoft },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line },
  label: { flex: 1, paddingHorizontal: 10 },
  labelText: { color: theme.ink, fontWeight: '700', fontSize: 14 },
  col: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  colName: { color: theme.ink, fontWeight: '800', fontSize: 15 },
  colPrice: { color: theme.muted, fontSize: 12 },
  yours: { color: theme.moss, fontSize: 11, fontWeight: '800', marginTop: 2 },
  cell: { color: theme.muted, fontSize: 13, textAlign: 'center' },
  prem: { color: theme.moss, fontWeight: '800' },
  stackCard: { backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 6, borderWidth: 1.5, borderColor: theme.line },
  stackOn: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  pass: { backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 8, borderWidth: 1, borderColor: theme.line },
  passTitle: { color: theme.ink, fontSize: 17, fontWeight: '800' },
  passRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
}));
