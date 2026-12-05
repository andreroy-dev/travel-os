import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { Appear } from '@/components/motion';
import { Button, Card, Empty, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { SlotOption } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Compare = { slot_id: string; title: string; sort: string; explanation: string; disclosure: string; options: SlotOption[] };

const SORTS = [
  ['best', 'Best match'],
  ['price', 'Lowest price'],
  ['cancellation', 'Free cancellation'],
] as const;

function money(option: SlotOption) {
  if (option.estimated_cost == null) return null;
  const value = Number(option.estimated_cost);
  return `${option.currency ?? ''} ${Number.isInteger(value) ? value : value.toFixed(2)}`.trim();
}

/** Compare the options on one decision side by side. We never book; the provider does. */
export default function CompareScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('best');
  const [data, setData] = useState<Compare | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showWhy, setShowWhy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setData(await api<Compare>(`/slots/${id}/compare?sort=${sort}`, { token }));
      setError(null);
    } catch {
      setError('Could not load the comparison.');
    }
  }, [id, sort, token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function vote(option: SlotOption) {
    try {
      await api(`/slots/${id}/vote`, { method: 'POST', token, body: { option_id: option.id } });
      setNote(`You voted for ${option.provider ?? option.title}.`);
      await load();
    } catch {
      setError('Could not record your vote.');
    }
  }

  async function open(option: SlotOption) {
    try {
      await api(`/slots/${id}/options/${option.id}/open`, { method: 'POST', token, body: {} });
    } catch {
      // Opening the link matters more than remembering it.
    }
    if (option.url) void Linking.openURL(option.url);
  }

  const seen = data?.options.find((o) => o.price_observed_at)?.price_observed_at;

  return (
    <Screen>
      <Title>Compare and book</Title>
      <Muted>{data?.title ?? ' '}</Muted>
      <View style={styles.row}>
        {SORTS.map(([key, label]) => (
          <Text key={key} style={[styles.pill, sort === key && styles.pillOn]} onPress={() => setSort(key)}>
            {label}
          </Text>
        ))}
      </View>
      <View style={styles.info}>
        <Text style={styles.infoText}>
          {sort === 'best' ? 'Best match blends price, rating, free cancellation and votes. ' : sort === 'price' ? 'Cheapest first. Options without a price come last. ' : 'Options with free cancellation come first. '}
          <Text style={styles.link} onPress={() => setShowWhy(!showWhy)}>
            How it works
          </Text>
        </Text>
        {showWhy && data ? <Text style={styles.infoText}>{data.explanation}</Text> : null}
      </View>
      <ErrorNote message={error} />
      {note ? <Muted>{note}</Muted> : null}
      {data && data.options.length === 0 ? <Empty icon="rectangle.stack" title="Nothing to compare" body="Add options to this decision first." /> : null}
      {data?.options.map((option, index) => (
        <Appear key={option.id} index={index}>
          <View style={[styles.card, index === 0 && sort === 'best' && styles.top]}>
            <View style={styles.head}>
              <Text style={styles.provider}>{option.provider ?? option.title}</Text>
              {money(option) ? (
                <Text style={styles.price}>
                  {money(option)} <Text style={styles.total}>total</Text>
                </Text>
              ) : null}
            </View>
            {option.provider ? <Muted>{option.title}</Muted> : null}
            <View style={styles.row}>
              {option.free_cancellation === true ? <Text style={styles.good}>Free cancellation</Text> : null}
              {option.free_cancellation === false ? <Text style={styles.bad}>Non-refundable</Text> : null}
              {option.breakfast_included ? <Text style={styles.good}>Breakfast included</Text> : null}
              {option.rating != null ? <Text style={styles.plain}>★ {Number(option.rating).toFixed(1)}</Text> : null}
              {option.price_observed_at ? <Text style={styles.plain}>seen {prettyDay(option.price_observed_at.slice(0, 10))}</Text> : null}
              {option.votes > 0 ? <Text style={styles.plain}>{option.votes} {option.votes === 1 ? 'vote' : 'votes'}</Text> : null}
            </View>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Button label="Vote for this" tone="quiet" onPress={() => void vote(option)} />
              </View>
              {option.url ? (
                <View style={{ flex: 1 }}>
                  <Button label={`Open on ${option.provider ?? 'provider'}`} onPress={() => void open(option)} />
                </View>
              ) : null}
            </View>
          </View>
        </Appear>
      ))}
      <Card>
        <Text style={styles.warnTitle}>You book with the provider</Text>
        <Text style={styles.warn}>
          We do not sell this stay.{seen ? ` Prices were seen ${prettyDay(seen.slice(0, 10))} and may change.` : ' Prices may change.'} Some links are affiliate links and never change your price. After booking, forward the confirmation and it returns to your trip.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  pill: { borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, color: theme.ink, fontWeight: '600', overflow: 'hidden' },
  pillOn: { backgroundColor: theme.moss, borderColor: theme.moss, color: theme.onAccent },
  info: { backgroundColor: theme.mossSoft, borderRadius: 16, padding: 12, gap: 6 },
  infoText: { color: theme.ink, fontSize: 14, lineHeight: 20 },
  link: { color: theme.moss, fontWeight: '700' },
  card: { backgroundColor: theme.card, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: theme.line },
  top: { borderColor: theme.moss, borderWidth: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  provider: { fontSize: 20, fontWeight: '800', color: theme.ink, flexShrink: 1 },
  price: { fontSize: 22, fontWeight: '800', color: theme.ink },
  total: { fontSize: 13, fontWeight: '600', color: theme.muted },
  good: { backgroundColor: theme.mossSoft, color: theme.mossDeep, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontSize: 13, fontWeight: '700', overflow: 'hidden' },
  bad: { backgroundColor: theme.coralSoft, color: theme.danger, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontSize: 13, fontWeight: '700', overflow: 'hidden' },
  plain: { borderWidth: 1, borderColor: theme.line, color: theme.muted, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontSize: 13, fontWeight: '600', overflow: 'hidden' },
  warnTitle: { color: theme.danger, fontWeight: '800', fontSize: 16 },
  warn: { color: theme.ink, fontSize: 14, lineHeight: 20 },
}));
