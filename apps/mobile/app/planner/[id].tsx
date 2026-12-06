import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, Empty, ErrorNote, Field, Muted, Screen, Title, theme } from '@/components/ui';
import { useAiEnabled } from '@/lib/aiEnabled';
import { api } from '@/lib/api';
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
    } catch {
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
      setDone(
        r.created
          ? `${r.created} proposals added to Decisions.${r.stops && r.stops.length > 1 ? ` Cities saved: ${r.stops.map((s) => s.city).join(' → ')}.` : ''} Nothing is booked.`
          : 'Nothing new to add: those decisions already exist or no listings were found.',
      );
    } catch (e) {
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
      <Field label="Your request" value={request} onChangeText={setRequest} placeholder="3 nights in Lisbon and 2 nights in Porto from 2027-05-10, food and walking" multiline />
      <Button label="Make a brief" onPress={makeBrief} busy={busy === 'brief'} />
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
          <Button label="Draft the plan" onPress={draft} busy={busy === 'draft'} />
        </Card>
      )}
      {done && (
        <Card>
          <Text style={{ color: theme.ink }}>{done}</Text>
          <Button label="Open Decisions" onPress={() => router.push(`/decisions/${id}`)} />
        </Card>
      )}
    </Screen>
  );
}
