import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, Empty, ErrorNote, Field, Muted, Screen, Title, theme } from '@/components/ui';
import { useAiEnabled } from '@/lib/aiEnabled';
import { api } from '@/lib/api';
import { AiLimitCard, AiResting, DraftLimitSheet, NudgeChip } from '@/components/paywall/moments';
import { limitFromError, openPaywall } from '@/lib/paywall';
import { loadPlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { useScheme } from '@/components/theme';

type Brief = {
  destination: string;
  start_date: string | null;
  end_date: string | null;
  travellers: number;
  budget_level: string | null;
  pace: string | null;
  interests: string[];
  /** Cities in visiting order with their nights; the draft saves them as the trip's city plan. */
  stops?: { city: string; nights: number | null; country_code?: string | null }[];
};

export default function PlannerScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const aiOn = useAiEnabled();
  const [request, setRequest] = useState('');
  const [brief, setBrief] = useState<Brief | null>(null);
  const [busy, setBusy] = useState<'brief' | 'draft' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // D2 drafts sheet, D1 AI card, or G resting note.
  const [draftsOut, setDraftsOut] = useState(false);
  const [aiLimit, setAiLimit] = useState<'ai_daily' | 'ai_monthly' | null>(null);
  const [resting, setResting] = useState<'day' | 'month' | null>(null);
  const [draftsLeft, setDraftsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!token) return;
    loadPlan(token)
      .then((p) => {
        const { drafts_used, drafts_limit, enabled } = p.use.ai;
        if (enabled === false) setResting('day');
        setDraftsLeft(drafts_limit ? Math.max(0, drafts_limit - (drafts_used ?? 0)) : null);
      })
      .catch(() => undefined);
  }, [token]);

  const editByHand = () => router.push(`/spaces/${id}/itinerary` as never);

  /** True when the error was a limit we showed a moment for. */
  function caught(e: unknown): boolean {
    const hit = limitFromError(e);
    if (hit === 'draft_limit') {
      setDraftsLeft(0);
      setDraftsOut(true);
      return true;
    }
    if (hit === 'ai_daily' || hit === 'ai_monthly') {
      setAiLimit(hit);
      return true;
    }
    if (hit === 'ai_ceiling_day' || hit === 'ai_ceiling_month') {
      setResting(hit === 'ai_ceiling_month' ? 'month' : 'day');
      return true;
    }
    return false;
  }

  async function makeBrief() {
    if (request.trim().length < 3) return;
    setBusy('brief');
    setError(null);
    setDone(null);
    try {
      const r = await api<{ brief: Brief }>('/planner/brief', {
        method: 'POST',
        token,
        body: { request: request.trim(), travel_space_id: id },
      });
      setBrief(r.brief);
    } catch (e) {
      if (caught(e)) return;
      setError('Could not read that request. Say where you want to go.');
    } finally {
      setBusy(null);
    }
  }

  async function draft() {
    if (!brief) return;
    setBusy('draft');
    setError(null);
    try {
      const r = await api<{ created: number; skipped: number; stops?: { city: string }[] }>(`/travel-spaces/${id}/planner/draft`, {
        method: 'POST',
        token,
        body: { brief },
      });
      setDraftsLeft((n) => (n == null ? n : Math.max(0, n - 1)));
      setDone(
        r.created
          ? `${r.created} proposals added to Decisions.${r.stops && r.stops.length > 1 ? ` Cities saved: ${r.stops.map((s) => s.city).join(' → ')}.` : ''} Nothing is booked.`
          : 'Nothing new to add: those decisions already exist or no listings were found.',
      );
    } catch (e) {
      if (caught(e)) return;
      setError(e instanceof Error && e.message ? e.message : 'Could not draft the plan.');
    } finally {
      setBusy(null);
    }
  }

  const rows: [string, string][] = brief
    ? [
        ['Where', brief.destination],
        ...(brief.stops && brief.stops.length > 1
          ? ([['Cities', brief.stops.map((s) => (s.nights ? `${s.city} ${s.nights}n` : s.city)).join(' → ')]] as [string, string][])
          : []),
        ['Dates', brief.start_date && brief.end_date ? `${brief.start_date} to ${brief.end_date}` : 'Add dates on the trip first'],
        ['Travellers', String(brief.travellers)],
        ['Budget', brief.budget_level ?? 'Not set'],
        ['Pace', brief.pace ?? 'Not set'],
        ['Interests', brief.interests.join(', ') || 'Not set'],
      ]
    : [];

  if (!aiOn) {
    return (
      <Screen>
        <Title>Plan with AI</Title>
        <Empty icon="sparkles" title="AI is turned off" body="AI is turned off in Privacy. Turn it on there to use the planner." />
        <Button label="Open Privacy" tone="quiet" onPress={() => router.push('/privacy')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Plan with AI</Title>
      <Muted>Describe the trip. The planner proposes stays and a theme for each day from real listings. Your group votes; nothing is booked.</Muted>
      {resting ? (
        <AiResting planner month={resting === 'month'} onEditByHand={editByHand} />
      ) : (
        <>
          {draftsLeft != null && draftsLeft <= 1 ? (
            <NudgeChip
              label={draftsLeft === 1 ? '1 free draft left this month' : 'No free drafts left this month'}
              onPress={draftsLeft === 0 ? () => setDraftsOut(true) : undefined}
            />
          ) : null}
          <Field label="Your request" value={request} onChangeText={setRequest} placeholder="3 nights in Lisbon and 2 nights in Porto from 2027-05-10, food and walking" multiline />
          {aiLimit ? (
            <AiLimitCard kind={aiLimit} onUpgrade={() => openPaywall({ trigger: aiLimit, trip: id })} />
          ) : (
            <Button label="Make a brief" onPress={makeBrief} busy={busy === 'brief'} />
          )}
        </>
      )}
      <ErrorNote message={error} />
      {brief && (
        <Card>
          <Text style={{ fontWeight: '700', color: theme.ink, marginBottom: 6 }}>Check the brief</Text>
          {rows.map(([k, v]) => (
            <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
              <Muted>{k}</Muted>
              <Text style={{ color: theme.ink, flexShrink: 1, textAlign: 'right' }}>{v}</Text>
            </View>
          ))}
          <Button label="Draft the plan" onPress={draftsLeft === 0 ? () => setDraftsOut(true) : draft} busy={busy === 'draft'} />
        </Card>
      )}
      {done && (
        <Card>
          <Text style={{ color: theme.ink }}>{done}</Text>
          <Button label="Open Decisions" onPress={() => router.push(`/decisions/${id}`)} />
        </Card>
      )}
      <DraftLimitSheet
        visible={draftsOut}
        onClose={() => setDraftsOut(false)}
        trip={id}
        onEditByHand={editByHand}
        onRetry={() => {
          setDraftsLeft(null);
          void draft();
        }}
      />
    </Screen>
  );
}
