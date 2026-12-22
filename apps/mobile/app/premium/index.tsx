import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { Appear, FadePanel, RiseNote, useReducedMotion } from '@/components/motion';
import {
  ArrivalBadge,
  Benefit,
  ChoiceCard,
  ContextChip,
  CtaButton,
  Divider,
  PriceShimmer,
  SlideSegment,
  UsageMeter,
  parts,
  useBigText,
  useRiseIn,
} from '@/components/paywall/parts';
import { radius, theme } from '@/components/tokens';
import { createStyles, useScheme } from '@/components/theme';
import { PACKAGES, RESTORE_NOTE, TRIP_PASS_PACKAGES, billingReady, buyPlan, buyTripPass, loadPrices, manageSubscriptionsUrl, restorePurchases, storeName, type StorePrice } from '@/lib/billing';
import { error as hapticError, success } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { PASS_TIERS, dropContinuation, onChoosePlan, formatBytes, paywallContext, perMonth, yearlySaving, type Choice, type PassTier, type PaywallParams } from '@/lib/paywall';
import { gb, listPrices, loadPlan, type PaidPlan, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';

// Launch list prices, used until (or when) the store hasn't sent localized ones.
const LIST_AMOUNT: Record<string, number> = { keeper_monthly: 2.99, keeper_annual: 24.99, premium_monthly: 5.99, premium_annual: 39.99 };

const BENEFITS: Record<PaidPlan, [SFSymbol, string, string][]> = {
  premium: [
    ['list.bullet.rectangle', 'Unlimited itinerary drafts', 'Free has 3 a month'],
    ['sparkles', '150 AI messages a day', 'Free has 8 a day'],
    ['suitcase', 'Unlimited active trips', 'Free has 5'],
    ['photo.on.rectangle', '100 GB of photos, videos up to 5 GB', 'Plus the full film and personal cuts'],
  ],
  keeper: [
    ['photo.on.rectangle', '75 GB of original-quality photos', 'Kept after the trip ends'],
    ['video', 'Videos up to 2 GB', 'Long clips, full quality'],
    ['film', 'The full trip film, no watermark', 'Plus a "my trip" cut for each traveller'],
    ['equal.circle', 'AI and trip limits stay as on Free', '8 messages a day, 3 drafts a month, 5 trips'],
  ],
};
const SUBTITLE: Record<PaidPlan, string> = {
  premium: 'Everything in Memory Keeper, plus the planner without limits.',
  keeper: 'For keeping every photo and film from your trips.',
};
const NAME: Record<PaidPlan, string> = { keeper: 'Memory Keeper', premium: 'Premium' };

type Phase = 'ready' | 'buying' | 'failed' | 'waiting';

/** Wireframe A: the one paywall every limit moment leads to. */
export default function PaywallScreen() {
  useScheme();
  const router = useRouter();
  const params = useLocalSearchParams<PaywallParams>();
  const { token } = useSession();
  const insets = useSafeAreaInsets();
  const big = useBigText();
  const reduced = useReducedMotion();
  const { scrim, panel, leave } = useRiseIn();
  const ctx = useMemo(() => paywallContext(params), [params]);

  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [prices, setPrices] = useState<Record<string, StorePrice> | null>(null);
  const [choice, setChoice] = useState<Choice>(ctx.initial);
  const [plan, setPlan] = useState<PaidPlan>(ctx.initial.kind === 'plan' ? ctx.initial.plan : 'keeper');
  const [phase, setPhase] = useState<Phase>('ready');
  const [note, setNote] = useState<string | null>(null);
  const bought = useRef(false);
  const ready = billingReady();

  useEffect(() => {
    if (!token) return;
    loadPlan(token)
      .then((p) => {
        setInfo(p);
        // Keeper members only see the step up to Premium.
        if (p.plan === 'keeper') {
          setPlan('premium');
          setChoice((c) => (c.kind === 'plan' ? { kind: 'plan', plan: 'premium', yearly: c.yearly } : c));
        }
      })
      .catch(() => undefined);
    void (ready ? loadPrices() : Promise.resolve({})).then(setPrices);
  }, [ready, token]);

  useEffect(
    () =>
      onChoosePlan((p) => {
        setPlan(p);
        setChoice({ kind: 'plan', plan: p, yearly: true });
      }),
    [],
  );

  // Closing without buying drops whatever the origin wanted to do after a purchase.
  useEffect(() => () => {
    if (!bought.current) dropContinuation();
  }, []);

  const close = () => {
    if (phase === 'buying') return;
    leave(() => goBack());
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  });

  const price = (id: string): { text: string; amount: number | null; currency: string | null } => {
    const p = prices?.[id];
    if (p) return { text: p.price, amount: p.amount, currency: p.currency };
    const list = id.startsWith('keeper') ? listPrices.keeper : id.startsWith('premium') ? listPrices.premium : null;
    const pass = PASS_TIERS.find((t) => t.tier === id);
    const text = pass?.price ?? (list ? (id.endsWith('annual') ? list.yearly : list.monthly) : '');
    return { text, amount: LIST_AMOUNT[id] ?? null, currency: 'USD' };
  };
  const planPrices = (p: PaidPlan) => {
    const m = price(PACKAGES[p].monthly);
    const y = price(PACKAGES[p].yearly);
    const sameCurrency = m.currency === y.currency;
    return { m, y, saving: sameCurrency ? yearlySaving(m.amount, y.amount) : null, per: perMonth(y.amount, y.currency) };
  };

  const ctaLabel = (() => {
    if (choice.kind === 'pass') {
      const t = PASS_TIERS.find((x) => x.tier === choice.tier)!;
      return `Buy ${t.label} pass — ${price(TRIP_PASS_PACKAGES[choice.tier]).text} one-time`;
    }
    const pp = planPrices(choice.plan);
    return `Continue with ${NAME[choice.plan]} — ${choice.yearly ? `${pp.y.text}/year` : `${pp.m.text}/month`}`;
  })();

  async function waitForPlan(target: Choice): Promise<boolean> {
    if (!token) return false;
    // The store's webhook can take a moment to reach the server.
    for (let i = 0; i < 6; i += 1) {
      const p = await loadPlan(token).catch(() => null);
      if (p) {
        setInfo(p);
        if (target.kind === 'plan' && (p.plan === target.plan || p.plan === 'premium')) return true;
        if (target.kind === 'pass' && p.trip_passes?.some((x) => x.travel_space_id === params.trip)) return true;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return false;
  }

  async function waitForPaidPlan(): Promise<PaidPlan | null> {
    for (let i = 0; token && i < 6; i += 1) {
      const p = await loadPlan(token).catch(() => null);
      if (p && p.plan !== 'free') {
        setInfo(p);
        return p.plan;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return null;
  }

  function toWelcome(target: Choice, confirmed: boolean) {
    bought.current = true;
    success();
    const welcome = {
      kind: target.kind === 'pass' ? 'pass' : target.plan,
      tier: target.kind === 'pass' ? target.tier : undefined,
      trip: params.trip,
      tripName: params.tripName,
      trigger: params.trigger,
      pending: params.pending,
      confirming: confirmed ? undefined : '1',
    };
    leave(() => router.replace({ pathname: '/premium/welcome', params: Object.fromEntries(Object.entries(welcome).filter(([, v]) => v)) } as never));
  }

  async function buy() {
    setNote(null);
    if (!ready) {
      setNote(`Purchases need the app from ${storeName}. Nothing was charged.`);
      return;
    }
    setPhase('buying');
    // The server says whether plans are open. Never charge anyone before it has answered.
    const known = info ?? (token ? await loadPlan(token).catch(() => null) : null);
    if (!known) {
      setPhase('ready');
      setNote("We couldn't load your plan. Check your connection and try again. Nothing was charged.");
      return;
    }
    if (!info) setInfo(known);
    // Already on this plan: show what they can move up to instead of charging again.
    if (known.plan === 'keeper' && choice.kind === 'plan' && choice.plan === 'keeper') {
      setPlan('premium');
      setChoice({ ...choice, plan: 'premium' });
      setPhase('ready');
      setNote('You already have Memory Keeper. Nothing was charged.');
      return;
    }
    if (!known.billing_enabled || known.plan === 'premium') {
      setPhase('ready');
      return;
    }
    const target = choice;
    const result = target.kind === 'pass' ? (params.trip ? await buyTripPass(target.tier, params.trip) : 'unavailable') : await buyPlan(target.plan, target.yearly);
    if (result === 'purchased') {
      setPhase('waiting');
      toWelcome(target, await waitForPlan(target));
    } else if (result === 'pending') {
      setPhase('ready');
      setNote("Waiting for approval. We'll unlock it as soon as it goes through.");
      setTimeout(() => leave(() => goBack()), 2200);
    } else if (result === 'cancelled') {
      setPhase('ready');
    } else {
      hapticError();
      setPhase(result === 'unavailable' ? 'ready' : 'failed');
      if (result === 'unavailable') setNote('This option is not available to buy yet.');
    }
  }

  async function restore() {
    setNote(null);
    setPhase('buying');
    const result = await restorePurchases();
    if (result !== 'restored') {
      setPhase('ready');
      setNote(RESTORE_NOTE[result]);
      return;
    }
    setPhase('waiting');
    const plan = await waitForPaidPlan();
    setPhase('ready');
    if (plan) toWelcome({ kind: 'plan', plan, yearly: true }, true);
    else setNote(RESTORE_NOTE.restored);
  }

  const busy = phase === 'buying' || phase === 'waiting';
  const confirming = `Confirming with ${storeName === 'Google Play' ? 'Google Play' : 'the App Store'}…`;

  // ——— States that replace the paywall ———
  const unavailable = info && !info.billing_enabled;
  const subscribed = info?.plan === 'premium';

  const passSection =
    ctx.passes !== 'none' && params.trip && info?.plan !== 'premium' ? (
      <View style={{ gap: 10 }}>
        <Divider label="FOR THIS TRIP ONLY" />
        <Text style={styles.h2}>{`Trip Pass for ${params.tripName || 'this trip'}`}</Text>
        <Text style={parts.cardSub}>No subscription. Everyone on the trip shares the space and the full film.</Text>
        <View style={[styles.tiers, big && { flexDirection: 'column' }]}>
          {PASS_TIERS.map((t) => {
            const on = choice.kind === 'pass' && choice.tier === t.tier;
            return (
              <View key={t.tier} style={big ? undefined : { flex: 1 }}>
                <ChoiceCard
                  compact
                  selected={on}
                  onPress={() => setChoice({ kind: 'pass', tier: t.tier as PassTier })}
                  title={t.label}
                  line={t.storage}
                  sub={`${price(TRIP_PASS_PACKAGES[t.tier]).text} · ${t.days} days`}
                  label={`${t.label} pass, ${t.storage}, ${price(TRIP_PASS_PACKAGES[t.tier]).text} once, lasts ${t.days} days${on ? ', selected' : ''}`}
                />
              </View>
            );
          })}
        </View>
        <Text style={parts.cardSub}>{`One-time, for ${params.tripName || 'this trip'} only · shared by everyone on the trip · videos up to ${formatBytes(info?.video_limits?.trip_pass ?? 1024 ** 3)} · full film`}</Text>
        {ctx.passes === 'first' ? <Divider label="OR, FOR EVERY TRIP" /> : null}
      </View>
    ) : null;

  const plans = info?.plan === 'keeper' ? (['premium'] as PaidPlan[]) : ctx.plans;
  const pp = planPrices(plan);
  const planSection = (
    <View style={{ gap: 12 }}>
      {plans.length > 1 ? (
        <SlideSegment
          options={plans.map((p) => ({ value: p, label: NAME[p] }))}
          value={plan}
          onChange={(p) => {
            setPlan(p);
            setChoice((c) => ({ kind: 'plan', plan: p, yearly: c.kind === 'plan' ? c.yearly : true }));
          }}
        />
      ) : null}
      <FadePanel panelKey={plan}>
        <View style={{ gap: 12 }}>
          <Text style={[parts.cardSub, { textAlign: 'center' }]}>{SUBTITLE[plan]}</Text>
          {prices === null ? (
            <PriceShimmer />
          ) : (
            <>
              <ChoiceCard
                selected={choice.kind === 'plan' && choice.plan === plan && choice.yearly}
                onPress={() => setChoice({ kind: 'plan', plan, yearly: true })}
                title="Yearly"
                badge={pp.saving ? `Save ${pp.saving}%` : null}
                line={`${pp.y.text} / year`}
                sub={pp.per ? `${pp.per} a month, billed once a year` : 'Billed once a year'}
                label={`Yearly, ${pp.y.text} a year${pp.per ? `, works out at ${pp.per} a month` : ''}${pp.saving ? `, save ${pp.saving} percent` : ''}${choice.kind === 'plan' && choice.yearly ? ', selected' : ''}`}
              />
              <ChoiceCard
                selected={choice.kind === 'plan' && choice.plan === plan && !choice.yearly}
                onPress={() => setChoice({ kind: 'plan', plan, yearly: false })}
                title="Monthly"
                line={`${pp.m.text} / month`}
                sub="Cancel any time"
                label={`Monthly, ${pp.m.text} a month, cancel any time${choice.kind === 'plan' && !choice.yearly ? ', selected' : ''}`}
              />
            </>
          )}
          <View style={styles.benefits}>
            {BENEFITS[plan].map(([icon, title, body], i) => (
              <Appear key={title} index={i + 2}>
                <Benefit icon={icon} title={title} body={body} />
              </Appear>
            ))}
          </View>
        </View>
      </FadePanel>
    </View>
  );

  const smallPrint =
    choice.kind === 'pass'
      ? 'One-time purchase, no subscription. The pass ends on its own.'
      : Platform.OS === 'android'
        ? 'Renews automatically until cancelled. Cancel any time in Google Play › Payments & subscriptions.'
        : 'Renews automatically until cancelled. Cancel any time in Settings › Apple ID › Subscriptions at least 24 hours before renewal.';

  const footer = (
    <View style={[styles.footer, !big && { paddingBottom: insets.bottom + 10 }]}>
      {phase === 'failed' ? (
        <Animated.View entering={reduced ? FadeIn : FadeInDown.springify().dampingRatio(0.8)} style={styles.failed} accessibilityLiveRegion="assertive" accessibilityRole="alert">
          <Text style={styles.failedTitle}>The purchase didn&apos;t go through</Text>
          <Text style={parts.cardSub}>You haven&apos;t been charged. Check your connection or payment method and try again.</Text>
        </Animated.View>
      ) : null}
      {note ? <RiseNote message={note} /> : null}
      <CtaButton label={phase === 'failed' ? `Try again — ${ctaLabel.split(' — ')[1] ?? ''}` : ctaLabel} busy={busy} busyLabel={confirming} onPress={() => void buy()} />
      <View style={styles.links}>
        <LinkText label="Compare plans" onPress={() => router.push({ pathname: '/premium/compare', params: { trip: params.trip ?? '' } } as never)} disabled={busy} />
        <Text style={styles.dot}>·</Text>
        <LinkText label="Restore purchases" onPress={() => void restore()} disabled={busy || !ready} />
        <Text style={styles.dot}>·</Text>
        <LinkText label="Not now" onPress={close} disabled={busy} />
      </View>
      <Text style={styles.print}>
        {smallPrint}{' '}
        <Text style={styles.printLink} onPress={() => void Linking.openURL('https://vyago.app/terms')}>Terms</Text>
        {' · '}
        <Text style={styles.printLink} onPress={() => void Linking.openURL('https://vyago.app/privacy')}>Privacy</Text>
      </Text>
    </View>
  );

  let body: React.ReactNode;
  if (subscribed && info) {
    body = <Subscribed info={info} onBack={close} onPlan={() => leave(() => router.replace('/plan' as never))} />;
  } else if (unavailable && info) {
    body = <Unavailable info={info} onBack={close} onCompare={() => router.push('/premium/compare' as never)} />;
  } else {
    body = (
      <>
        <Appear index={1}>
          <Text style={styles.headline} accessibilityRole="header">
            {ctx.headline[choice.kind === 'pass' ? 'keeper' : plan]}
          </Text>
        </Appear>
        <Animated.View layout={reduced ? undefined : LinearTransition.springify().dampingRatio(0.9)} style={{ gap: 16 }}>
          {ctx.passes === 'first' ? passSection : null}
          <Appear index={2}>{planSection}</Appear>
          {ctx.passes === 'below' ? passSection : null}
        </Animated.View>
        {big ? footer : null}
      </>
    );
  }

  return (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]} />
      <Animated.View style={[styles.panel, { paddingTop: insets.top + 6 }, panel]} accessibilityViewIsModal>
        <View style={styles.top}>
          {phase === 'buying' || phase === 'waiting' ? (
            <View style={styles.close} />
          ) : (
            <Pressable onPress={close} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <SymbolView name="xmark" size={14} weight="bold" tintColor={theme.ink} />
            </Pressable>
          )}
          {!subscribed && !unavailable ? <LinkText label="Restore" onPress={() => void restore()} disabled={busy || !ready} /> : null}
        </View>
        <ScrollView contentContainerStyle={[styles.scroll, big && { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <ArrivalBadge icon={subscribed ? 'checkmark.seal' : ctx.icon} />
            {!subscribed && !unavailable ? (
              <Appear index={0}>
                <ContextChip icon={ctx.icon} label={ctx.chip} />
              </Appear>
            ) : null}
          </View>
          {body}
        </ScrollView>
        {!big && !subscribed && !unavailable ? <Animated.View entering={reduced ? FadeIn : FadeInDown.delay(160).springify().dampingRatio(0.9)}>{footer}</Animated.View> : null}
      </Animated.View>
    </View>
  );
}

function LinkText({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  useScheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={[styles.link, disabled && { opacity: 0.4 }]}>{label}</Text>
    </Pressable>
  );
}

/** A-unavailable: paid plans aren't open yet, so no buy button at all. */
function Unavailable({ info, onBack, onCompare }: { info: PlanInfo; onBack: () => void; onCompare: () => void }) {
  useScheme();
  return (
    <View style={{ gap: 14 }}>
      <Appear index={1}>
        <Text style={styles.headline}>Paid plans aren&apos;t open yet</Text>
      </Appear>
      <Appear index={2}>
        <Text style={[parts.cardSub, { textAlign: 'center' }]}>Everything on Free keeps working: your trips, bookings, the planner and the companion, within the free limits.</Text>
      </Appear>
      <Appear index={3}>
        <View style={styles.box}>
          <Benefit icon="sparkles" title={`${info.limits.ai_daily_requests} AI messages a day`} body={`${info.limits.ai_monthly_requests} a month`} />
          <Benefit icon="list.bullet.rectangle" title={`${info.use.ai.drafts_limit ?? 3} itinerary drafts a month`} />
          <Benefit icon="suitcase" title={`${info.limits.max_spaces ?? 5} active trips`} />
          <Benefit icon="photo.on.rectangle" title={`${gb(info.limits.photo_quota_bytes)} of shared photos`} />
        </View>
      </Appear>
      <Appear index={4}>
        <View style={{ gap: 8 }}>
          <CtaButton label="Back to my trip" onPress={onBack} />
          <LinkText label="Compare plans" onPress={onCompare} />
        </View>
      </Appear>
    </View>
  );
}

/** A-subscribed: already on Premium, so show what they have instead of selling it again. */
function Subscribed({ info, onBack, onPlan }: { info: PlanInfo; onBack: () => void; onPlan: () => void }) {
  useScheme();
  const l = info.limits;
  return (
    <View style={{ gap: 14 }}>
      <Appear index={1}>
        <Text style={styles.headline}>You already have Premium</Text>
      </Appear>
      {info.plan_until ? (
        <Text style={[parts.cardSub, { textAlign: 'center' }]}>{`Paid until ${new Date(info.plan_until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`}</Text>
      ) : null}
      <Appear index={2}>
        <View style={styles.box}>
          <UsageMeter label="AI today" used={info.use.ai.today_requests} limit={l.ai_daily_requests} text={`${info.use.ai.today_requests} of ${l.ai_daily_requests}`} />
          <UsageMeter label="Photo storage" used={info.use.photo_bytes} limit={l.photo_quota_bytes} text={`${formatBytes(info.use.photo_bytes)} of ${gb(l.photo_quota_bytes)}`} delay={80} />
        </View>
      </Appear>
      <Appear index={3}>
        <View style={{ gap: 8 }}>
          <CtaButton label="Back to my trip" onPress={onBack} />
          <LinkText label="See my plan" onPress={onPlan} />
          <LinkText label="Manage subscription" onPress={() => void Linking.openURL(manageSubscriptionsUrl())} />
        </View>
      </Appear>
    </View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1 },
  scrim: { backgroundColor: theme.scrim },
  panel: { flex: 1, backgroundColor: theme.paper },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceMuted },
  scroll: { paddingHorizontal: 20, paddingBottom: 24, gap: 16 },
  hero: { alignItems: 'center', gap: 12, paddingTop: 4 },
  headline: { color: theme.ink, fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  h2: { color: theme.ink, fontSize: 20, fontWeight: '800' },
  tiers: { flexDirection: 'row', gap: 8 },
  benefits: { gap: 14, paddingTop: 6 },
  box: { backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 14, borderWidth: 1, borderColor: theme.line },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 6,
    backgroundColor: theme.paper,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.line,
  },
  failed: { backgroundColor: theme.negativeSoft, borderRadius: radius.row, padding: 12, gap: 2 },
  failedTitle: { color: theme.negative, fontSize: 15, fontWeight: '800' },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', columnGap: 6 },
  link: { color: theme.moss, fontSize: 15, fontWeight: '700' },
  dot: { color: theme.faint },
  print: { color: theme.faint, fontSize: 12, lineHeight: 16, textAlign: 'center' },
  printLink: { color: theme.muted, textDecorationLine: 'underline' },
}));
