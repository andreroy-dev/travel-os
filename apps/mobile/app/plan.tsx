import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { gb, loadPlan, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { useScheme } from '@/components/theme';

const mb = (bytes: number) => (bytes >= 1024 ** 3 ? gb(bytes) : `${Math.round(bytes / 1024 ** 2)} MB`);

function Meter({ label, used, limit, text }: { label: string; used: number; limit: number | null; text: string }) {
  useScheme();
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '700', color: theme.ink }}>{label}</Text>
        <Muted>{text}</Muted>
      </View>
      {limit ? (
        <View style={{ height: 8, borderRadius: 4, backgroundColor: theme.line, overflow: 'hidden' }}>
          <View style={{ width: `${pct}%`, height: 8, backgroundColor: pct >= 90 ? theme.coral : theme.teal }} />
        </View>
      ) : null}
    </View>
  );
}

export default function PlanScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      loadPlan(token)
        .then((p) => {
          setInfo(p);
          setError(null);
        })
        .catch(() => setError('Could not load your plan.'));
    }, [token]),
  );

  if (!info) return <Screen>{error ? <ErrorNote message={error} /> : <Muted>Loading…</Muted>}</Screen>;
  const premium = info.plan !== 'free';
  const p = info.premium_limits;
  return (
    <Screen>
      <Title>{premium ? 'Subscription' : 'AI allowance'}</Title>
      {premium ? (
        <View style={{ backgroundColor: theme.heroStrong, borderRadius: 24, padding: 18, gap: 4 }}>
          <Text style={{ color: theme.onHero, fontSize: 22, fontWeight: '800' }}>{info.plan === 'keeper' ? 'Memory Keeper' : 'Premium'}</Text>
          <Text style={{ color: theme.onHeroSoft }}>{info.plan_until ? `Active until ${info.plan_until.slice(0, 10)}` : 'Active'}</Text>
        </View>
      ) : (
        <View style={{ backgroundColor: theme.heroStrong, borderRadius: 24, padding: 18, gap: 6 }}>
          <Text style={{ color: theme.onHeroSoft, fontWeight: '700', letterSpacing: 0.6 }}>AI REQUESTS THIS MONTH</Text>
          <Text style={{ color: theme.onHero, fontSize: 34, fontWeight: '800' }}>
            {info.use.ai.month_requests} <Text style={{ fontSize: 18, fontWeight: '600' }}>of {info.limits.ai_monthly_requests} used</Text>
          </Text>
          <Text style={{ color: theme.onHeroSoft }}>{Math.max(0, info.limits.ai_monthly_requests - info.use.ai.month_requests)} left this month</Text>
        </View>
      )}
      <Card>
        <Meter
          label="AI help today"
          used={info.use.ai.today_requests}
          limit={info.limits.ai_daily_requests}
          text={`${info.use.ai.today_requests} of ${info.limits.ai_daily_requests}`}
        />
        <Meter
          label="AI help this month"
          used={info.use.ai.month_requests}
          limit={info.limits.ai_monthly_requests}
          text={`${info.use.ai.month_requests} of ${info.limits.ai_monthly_requests}`}
        />
        <Meter
          label="Shared photo storage"
          used={info.use.photo_bytes}
          limit={info.limits.photo_quota_bytes}
          text={`${mb(info.use.photo_bytes)} of ${gb(info.limits.photo_quota_bytes)}`}
        />
        <Meter
          label="Active trips"
          used={info.use.active_spaces}
          limit={info.limits.max_spaces}
          text={info.limits.max_spaces ? `${info.use.active_spaces} of ${info.limits.max_spaces}` : `${info.use.active_spaces}, no limit`}
        />
      </Card>
      <Card>
        <Muted>Caps are enforced on the server, never only in the app. Planning by hand never uses your allowance: Discover, decisions and the ledger are unlimited.</Muted>
      </Card>
      {premium ? (
        <Card>
          <Text style={{ fontWeight: '800', fontSize: 17, color: theme.ink }}>Cancel or change plan</Text>
          <Muted>Subscriptions are managed in your App Store settings. If you cancel you keep Premium until the date above, then move to the free plan. Your trips and data stay.</Muted>
          <Button label="Redeem a code" tone="quiet" onPress={() => void Linking.openURL('https://apps.apple.com/redeem')} />
          <Button label="Open App Store settings" tone="quiet" onPress={() => void Linking.openURL('https://apps.apple.com/account/subscriptions')} />
        </Card>
      ) : null}
      {!premium ? (
        <Card>
          <Text style={{ fontWeight: '800', fontSize: 17, color: theme.ink }}>Premium</Text>
          <Muted>
            {`${p.ai_daily_requests} AI requests a day, ${p.ai_monthly_requests} a month, ${gb(p.photo_quota_bytes)} of shared photo storage and no limit on active trips.`}
          </Muted>
          <Muted>
            {info.billing_enabled
              ? 'Purchases are handled by the App Store or Google Play and apply here once confirmed.'
              : 'Paid plans are not open yet. Everything on the free plan keeps working.'}
          </Muted>
          <Button label="Raise my limits" onPress={() => router.push('/premium' as never)} />
        </Card>
      ) : null}
      {error ? <ErrorNote message={error} /> : null}
    </Screen>
  );
}
