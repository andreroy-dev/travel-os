import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { Appear, PressableScale, RiseNote, SkeletonList } from '@/components/motion';
import { ArrivalBadge, UsageMeter, parts } from '@/components/paywall/parts';
import { radius, theme } from '@/components/tokens';
import { createStyles, useScheme } from '@/components/theme';
import { Button, ErrorNote, Screen } from '@/components/ui';
import { manageSubscriptionsUrl, restorePurchases } from '@/lib/billing';
import { PASS_TIERS, formatBytes, monthName, openPaywall } from '@/lib/paywall';
import { gb, listPrices, loadPlan, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';

const NAME = { free: 'Free', keeper: 'Memory Keeper', premium: 'Premium' } as const;
const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/** Wireframe F: your plan, what you've used, your Trip Passes, and the ways to change it. */
export default function PlanScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    loadPlan(token)
      .then((p) => {
        setInfo(p);
        setError(null);
      })
      .catch(() => setError('Could not load your plan.'));
  }, [token]);
  useFocusEffect(load);

  async function restore() {
    setRestoring(true);
    setNote(null);
    const ok = await restorePurchases();
    setRestoring(false);
    load();
    setNote(ok ? 'Purchases restored.' : 'No purchases to restore on this account.');
  }

  if (!info) return <Screen>{error ? <ErrorNote message={error} /> : <SkeletonList count={3} />}</Screen>;
  const l = info.limits;
  const ai = info.use.ai;
  const paid = info.plan !== 'free';
  const price = info.plan === 'free' ? null : listPrices[info.plan].yearly;
  const passes = info.trip_passes ?? [];

  return (
    <Screen>
      <Appear index={0}>
        <View style={styles.hero}>
          <ArrivalBadge icon={info.plan === 'free' ? 'leaf' : info.plan === 'keeper' ? 'heart' : 'crown'} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.plan}>{NAME[info.plan]}</Text>
            <Text style={styles.heroSub}>
              {paid && info.plan_until ? `Renews on ${longDate(info.plan_until)}${price ? ` for ${price}` : ''}` : 'No subscription · usage resets on the 1st'}
            </Text>
          </View>
        </View>
      </Appear>

      <Appear index={1}>
        <View style={styles.card}>
          <UsageMeter label="AI today" used={ai.today_requests} limit={l.ai_daily_requests} text={`${ai.today_requests} of ${l.ai_daily_requests}`} />
          <UsageMeter label="AI this month" used={ai.month_requests} limit={l.ai_monthly_requests} text={`${ai.month_requests} of ${l.ai_monthly_requests}`} delay={70} />
          {ai.drafts_limit ? (
            <UsageMeter label="Itinerary drafts this month" used={ai.drafts_used ?? 0} limit={ai.drafts_limit} text={`${ai.drafts_used ?? 0} of ${ai.drafts_limit}`} delay={140} />
          ) : (
            <UsageMeter label="Itinerary drafts" used={0} limit={null} text="Unlimited" />
          )}
          <UsageMeter label="Photo storage" used={info.use.photo_bytes} limit={l.photo_quota_bytes} text={`${formatBytes(info.use.photo_bytes)} of ${gb(l.photo_quota_bytes)}`} delay={210} />
          <UsageMeter
            label="Active trips"
            used={info.use.active_spaces}
            limit={l.max_spaces}
            text={l.max_spaces ? `${info.use.active_spaces} of ${l.max_spaces}` : `${info.use.active_spaces}, no limit`}
            delay={280}
          />
          {ai.drafts_limit ? <Text style={parts.cardSub}>{`Drafts and monthly messages come back on 1 ${monthName()}.`}</Text> : null}
        </View>
      </Appear>

      {passes.length ? (
        <Appear index={2}>
          <View style={{ gap: 8 }}>
            <Text style={styles.eyebrow}>TRIP PASSES</Text>
            {passes.map((p) => {
              const t = PASS_TIERS.find((x) => x.tier === p.tier);
              return (
                <PressableScale
                  key={p.travel_space_id}
                  onPress={() => router.push(`/spaces/${p.travel_space_id}` as never)}
                  accessibilityLabel={`${p.title}, ${t?.label ?? p.tier} pass, ${formatBytes(p.storage_bytes)} for ${p.people} people, ends ${longDate(p.expires_at)}`}
                  style={styles.pass}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.passTitle}>{`${p.title} · ${t?.label ?? p.tier}`}</Text>
                    <Text style={parts.cardSub}>{`${formatBytes(p.storage_bytes)} for ${p.people} ${p.people === 1 ? 'person' : 'people'} · ends ${longDate(p.expires_at)}`}</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </PressableScale>
              );
            })}
          </View>
        </Appear>
      ) : null}

      <Appear index={3}>
        <View style={{ gap: 8 }}>
          {info.plan !== 'premium' ? <Button label={paid ? 'Change plan' : 'See plans'} onPress={() => openPaywall({ trigger: 'plan' })} /> : null}
          <Button label="Restore purchases" variant="secondary" busy={restoring} busyLabel="Restoring…" onPress={() => void restore()} disabled={!info.billing_enabled} />
          {paid ? <Button label="Manage subscription" variant="quiet" onPress={() => void Linking.openURL(manageSubscriptionsUrl())} /> : null}
          {note ? <RiseNote message={note} /> : null}
          <Text style={[parts.cardSub, { textAlign: 'center' }]}>
            {info.billing_enabled
              ? 'Planning by hand never uses your allowance. If you cancel, you keep your plan until its end date; your trips and data stay.'
              : 'Paid plans are not open yet. Everything on Free keeps working.'}
          </Text>
        </View>
      </Appear>
      {error ? <ErrorNote message={error} /> : null}
    </Screen>
  );
}

const styles = createStyles(() => ({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: radius.hero, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  plan: { color: theme.ink, fontSize: 24, fontWeight: '800' },
  heroSub: { color: theme.muted, fontSize: 14 },
  card: { gap: 16, padding: 16, borderRadius: radius.card, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  eyebrow: { color: theme.faint, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  pass: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.row, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  passTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  chev: { color: theme.faint, fontSize: 22 },
}));
