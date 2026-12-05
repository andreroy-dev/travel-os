import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { PressableScale } from '@/components/motion';
import { Button, Muted, Screen, theme } from '@/components/ui';
import { loadPlan, storePrices, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

const perks: [SFSymbol, string, string][] = [
  ['sparkle', 'More AI planning', 'Higher monthly allowance for itinerary builds'],
  ['suitcase', 'More trips and members', 'Beyond the free limit'],
  ['photo.on.rectangle', 'More shared photo storage', 'Originals, at full quality'],
  ['bell', 'Price alerts', 'On saved stays and flights (coming)'],
];

/** Paywall: what Premium adds and a yearly or monthly choice. No purchase can start until a billing provider is connected. */
export default function PaywallScreen() {
  useScheme();
  const router = useRouter();
  const { token } = useSession();
  const [yearly, setYearly] = useState(true);
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      loadPlan(token)
        .then((p) => {
          setInfo(p);
          if (p.plan === 'premium') router.replace('/premium/welcome' as never);
        })
        .catch(() => undefined);
    }, [token, router]),
  );

  const store = storePrices();
  const price = yearly ? store.yearly : store.monthly;
  return (
    <Screen>
      <Text style={styles.title}>Plan more, together</Text>
      <Muted>The free plan stays useful. Premium lifts the limits.</Muted>
      <View style={styles.card}>
        {perks.map(([icon, title, body]) => (
          <View key={title} style={styles.perk}>
            <View style={styles.icon}>
              <SymbolView name={icon} tintColor={theme.moss} size={20} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.perkTitle}>{title}</Text>
              <Muted>{body}</Muted>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.toggle}>
        {([[false, 'Monthly'], [true, 'Yearly']] as const).map(([value, label]) => (
          <PressableScale key={label} onPress={() => setYearly(value)} style={[styles.seg, yearly === value && styles.segOn]}>
            <Text style={yearly === value ? styles.segTextOn : styles.segText}>{label}</Text>
          </PressableScale>
        ))}
      </View>
      <View style={styles.price}>
        <Text style={styles.perkTitle}>{yearly ? 'Yearly' : 'Monthly'}</Text>
        {price ? (
          <Text style={styles.big}>{price}<Text style={styles.per}>{yearly ? ' / year' : ' / month'}</Text></Text>
        ) : (
          <Text style={styles.checkout}>Price shown at checkout</Text>
        )}
        <Muted>{price ? 'Charged by the App Store or Google Play in your local currency.' : 'The App Store or Google Play shows the price in your currency before you confirm.'}</Muted>
      </View>
      <Button
        label="Continue"
        onPress={() =>
          setNote(info?.billing_enabled ? 'Purchases are handled by the App Store or Google Play and apply here once confirmed.' : 'Paid plans are not open yet, so nothing was charged. Everything on the free plan keeps working.')
        }
      />
      {note ? <Muted>{note}</Muted> : null}
      <Muted>Cancel any time in your App Store or Google Play settings.</Muted>
      <Button label="Free or Premium" tone="quiet" onPress={() => router.push('/premium/compare' as never)} />
    </Screen>
  );
}


const styles = createStyles(() => ({
  title: { fontSize: 32, fontWeight: '800', color: theme.ink },
  card: { backgroundColor: theme.card, borderRadius: 24, padding: 14, gap: 12, borderWidth: 1, borderColor: theme.line },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  perkTitle: { color: theme.ink, fontSize: 17, fontWeight: '800' },
  toggle: { flexDirection: 'row', backgroundColor: theme.line, borderRadius: 999, padding: 4 },
  seg: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 999 },
  segOn: { backgroundColor: theme.card },
  segText: { color: theme.muted, fontWeight: '600' },
  segTextOn: { color: theme.ink, fontWeight: '800' },
  price: { backgroundColor: theme.card, borderRadius: 24, padding: 16, gap: 4, borderWidth: 2, borderColor: theme.teal },
  big: { color: theme.ink, fontSize: 40, fontWeight: '800' },
  per: { color: theme.muted, fontSize: 16, fontWeight: '500' },
  checkout: { color: theme.ink, fontSize: 22, fontWeight: '800' },
}));
