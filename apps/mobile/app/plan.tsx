import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

type PlanInfo = {
  plan: 'free' | 'premium';
  plan_until: string | null;
  limits: { ai_daily_requests: number; ai_monthly_requests: number; photo_quota_bytes: number; max_spaces: number | null };
  premium_limits: { ai_daily_requests: number; ai_monthly_requests: number; photo_quota_bytes: number; max_spaces: number | null };
  use: {
    ai: { today_requests: number; month_requests: number };
    photo_bytes: number;
    active_spaces: number;
  };
  billing_enabled: boolean;
};

const gb = (bytes: number) => `${Math.round((bytes / 1024 ** 3) * 10) / 10} GB`;
const mb = (bytes: number) => (bytes >= 1024 ** 3 ? gb(bytes) : `${Math.round(bytes / 1024 ** 2)} MB`);

function Meter({ label, used, limit, text }: { label: string; used: number; limit: number | null; text: string }) {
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
  const { token } = useSession();
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<PlanInfo>('/plan', { token })
        .then((p) => {
          setInfo(p);
          setError(null);
        })
        .catch(() => setError('Could not load your plan.'));
    }, [token]),
  );

  if (!info) return <Screen>{error ? <ErrorNote message={error} /> : <Muted>Loading…</Muted>}</Screen>;
  const premium = info.plan === 'premium';
  const p = info.premium_limits;
  return (
    <Screen>
      <Title>{premium ? 'Premium' : 'Free plan'}</Title>
      {premium && info.plan_until ? <Muted>Renews or ends {info.plan_until.slice(0, 10)}</Muted> : null}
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
        </Card>
      ) : null}
      {error ? <ErrorNote message={error} /> : null}
    </Screen>
  );
}
