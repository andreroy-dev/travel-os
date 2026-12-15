import { goBack } from '@/lib/nav';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { PressableScale } from '@/components/motion';
import { Button, Muted, Screen, theme } from '@/components/ui';
import { billingReady, buyPlan, buyTripPass, loadPrices, restorePurchases, PACKAGES } from '@/lib/billing';
import { listPrices, loadPlan, storePrices, tripPassPrices, type PaidPlan, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

const perksByPlan: Record<PaidPlan, [SFSymbol, string, string][]> = {
  keeper: [
    ['photo.on.rectangle', '75 GB of originals', 'Every trip photo at full quality, kept after the trip'],
    ['film', 'Full trip film, no mark', 'Plus a "my trip" cut for each person'],
    ['map', 'Yearly recap and world map', 'Your travel year in one place'],
  ],
  premium: [
    ['sparkle', 'Everything in Memory Keeper', '100 GB instead of 75 GB'],
    ['wand.and.stars', 'The planner and stronger AI', 'Itinerary builds and the trip companion'],
    ['suitcase', 'Unlimited trips', 'No limit on active trips'],
  ],
};

/** Paywall: what Premium adds and a yearly or monthly choice. No purchase can start until a billing provider is connected. */
export default function PaywallScreen() {
  useScheme();
  const router = useRouter();
  const { trip } = useLocalSearchParams<{ trip?: string }>();
  const { token } = useSession();
  const [yearly, setYearly] = useState(true);
  const [tier, setTier] = useState<PaidPlan>('keeper');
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

  const [prices, setPrices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const ready = billingReady();
  useEffect(() => {
    if (ready) void loadPrices().then(setPrices);
  }, [ready, token]);

  const store = storePrices();
  const price =
    prices[PACKAGES[tier][yearly ? 'yearly' : 'monthly']] ??
    (yearly ? store.yearly : store.monthly) ??
    listPrices[tier][yearly ? 'yearly' : 'monthly'];

  const refreshPlan = async () => {
    if (!token) return;
    // The webhook can take a moment to reach the server, so look a few times.
    for (let i = 0; i < 5; i += 1) {
      const p = await loadPlan(token).catch(() => null);
      if (p) {
        setInfo(p);
        if (p.plan === tier || p.plan === 'premium') {
          router.replace('/premium/welcome' as never);
          return;
        }
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    setNote('Purchase received. Your plan will show up in a moment; pull to refresh if it does not.');
  };

  const onContinue = async () => {
    if (!ready) {
      setNote(info?.billing_enabled ? 'Purchases are handled by the App Store or Google Play and apply here once confirmed.' : 'Paid plans are not open yet, so nothing was charged. Everything on the free plan keeps working.');
      return;
    }
    setBusy(true);
    const result = await buyPlan(tier, yearly);
    if (result === 'purchased') await refreshPlan();
    else if (result === 'cancelled') setNote(null);
    else setNote(result === 'unavailable' ? 'This plan is not available to buy yet.' : 'The purchase did not go through and nothing was charged. Try again.');
    setBusy(false);
  };

  const onTripPass = async (t: (typeof tripPassPrices)[number]['tier']) => {
    if (!trip) return;
    setBusy(true);
    const result = await buyTripPass(t, trip);
    if (result === 'purchased') {
      setNote('Trip Pass bought. It applies to this trip in a moment.');
      goBack();
    } else if (result !== 'cancelled') setNote('The purchase did not go through and nothing was charged. Try again.');
    setBusy(false);
  };

  const onRestore = async () => {
    setBusy(true);
    const ok = await restorePurchases();
    if (ok) await refreshPlan();
    else setNote('Nothing to restore.');
    setBusy(false);
  };
  const perks = perksByPlan[tier];
  return (
    <Screen>
      <Text style={styles.title}>Plan more, together</Text>
      <Muted>The free plan stays useful. Premium lifts the limits.</Muted>
      <View style={styles.toggle}>
        {(['keeper', 'premium'] as const).map((value) => (
          <PressableScale key={value} onPress={() => setTier(value)} style={[styles.seg, tier === value && styles.segOn]}>
            <Text style={tier === value ? styles.segTextOn : styles.segText}>{value === 'keeper' ? 'Memory Keeper' : 'Premium'}</Text>
          </PressableScale>
        ))}
      </View>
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
      <Button label={busy ? 'Working…' : 'Continue'} onPress={() => void onContinue()} disabled={busy} />
      {note ? <Muted>{note}</Muted> : null}
      <View style={styles.card}>
        <Text style={styles.perkTitle}>Just one trip? Trip Pass</Text>
        <Muted>One person buys it, everyone on the trip gets the pooled storage, the full film and the planner while it lasts.</Muted>
        {tripPassPrices.map((t) => (
          <View key={t.tier} style={styles.perk}>
            <Text style={[styles.perkTitle, { flex: 1 }]}>{t.label}</Text>
            <Muted>{t.storage}</Muted>
            <Text style={styles.perkTitle}>{prices[t.tier] ?? t.price}</Text>
            {ready && trip ? <Button label="Buy" onPress={() => void onTripPass(t.tier)} disabled={busy} /> : null}
          </View>
        ))}
        <Muted>{trip ? 'This pass will be added to the trip you came from.' : 'Buy it from inside a trip.'}</Muted>
      </View>
      <Muted>Cancel any time in your App Store or Google Play settings.</Muted>
      {ready ? <Button label="Restore purchases" tone="quiet" onPress={() => void onRestore()} disabled={busy} /> : null}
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
