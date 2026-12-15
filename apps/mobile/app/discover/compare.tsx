import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';

import { Stars, Tag } from '@/components/discover/parts';
import { useSuggest } from '@/components/discover/useSuggest';
import { FloatingToast, PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Chip, Empty, Muted, Screen, theme } from '@/components/ui';
import { getStash, listingKey, priceLine, seenOn, sourceLabel, sortListings, type Listing, type ProviderCard } from '@/lib/discover';
import { useSession } from '@/lib/session';

type View_ = 'best' | 'price' | 'free';
const VIEWS: { key: View_; label: string }[] = [
  { key: 'best', label: 'Best match' },
  { key: 'price', label: 'Lowest price' },
  { key: 'free', label: 'Free cancellation' },
];

/**
 * J13 "Compare and book": the listing you opened on top, other live prices below it,
 * then the sites without a live price. Vyago never books; every row opens the provider.
 */
export default function CompareScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const data = getStash(id);
  const [view, setView] = useState<View_>('best');
  const [notice, setNotice] = useState<string | null>(null);
  const { open: openSuggest, sheet } = useSuggest({ token, defaultSpaceId: null, onDone: setNotice });
  const picked = data?.listing ?? null;

  const others = useMemo(() => {
    const rest = (data?.listings ?? []).filter((l) => !picked || listingKey(l) !== listingKey(picked));
    if (view === 'free') return rest.filter((l) => l.refundable === true);
    return sortListings(rest, view === 'price' ? 'price' : 'best', null);
  }, [data, picked, view]);
  const cards: ProviderCard[] = [];
  for (const card of data?.cards ?? []) if (!cards.some((c) => c.provider_id === card.provider_id)) cards.push(card);

  return (
    <>
      <Screen>
        {data?.context ? <Muted>{`${data.context.place} · ${data.context.dates}`}</Muted> : null}
        {picked ? (
          <>
            <Text style={styles.section}>You opened</Text>
            <Row item={picked} highlight onSuggest={() => openSuggest(picked, data?.query ?? null)} onPush={() => openSuggest(picked, data?.query ?? null, 'itinerary')} />
          </>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {VIEWS.map((v) => (
            <Chip key={v.key} label={v.label} selected={view === v.key} onPress={() => setView(v.key)} />
          ))}
        </ScrollView>

        <Text style={styles.section}>Other live prices</Text>
        {others.length === 0 ? <Muted>{view === 'free' ? 'None of the others offer free cancellation.' : 'No other live prices for this search.'}</Muted> : null}
        {others.slice(0, 12).map((item) => (
          <Row key={listingKey(item)} item={item} onSuggest={() => openSuggest(item, data?.query ?? null)} onPush={() => openSuggest(item, data?.query ?? null, 'itinerary')} />
        ))}

        <Text style={styles.section}>Search on</Text>
        {cards.length === 0 ? <Empty icon="square.stack" title="No other sites" body="Search again from Discover." /> : null}
        {cards.map((card) => (
          <PressableScale key={card.provider_id} onPress={() => void Linking.openURL(card.url)} style={styles.card} accessibilityRole="link">
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.name}>{card.provider}</Text>
              <Text style={styles.muted}>Price on their site · {card.disclosure}</Text>
            </View>
            <SymbolView name="arrow.up.right" size={14} tintColor={theme.muted} />
          </PressableScale>
        ))}
        <Muted>Vyago never ranks by commission and never books for you. The provider shows the live price and terms.</Muted>
      </Screen>
      {sheet}
      <FloatingToast message={notice} onHide={() => setNotice(null)} />
    </>
  );
}

function Row({ item, highlight, onSuggest, onPush }: { item: Listing; highlight?: boolean; onSuggest: () => void; onPush: () => void }) {
  useScheme();
  const seen = seenOn(item.last_updated);
  return (
    <View style={[styles.card, { flexDirection: 'column', alignItems: 'stretch' }, highlight && { borderColor: theme.moss, borderWidth: 2 }]}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.name} numberOfLines={2}>
            {item.name}
          </Text>
          <Stars item={item} />
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.price}>{priceLine(item) ?? 'Price on site'}</Text>
          <Text style={styles.muted}>{[sourceLabel(item), seen].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {item.refundable === true ? <Tag label="Free cancellation" /> : null}
        {item.refundable === false ? <Tag label="Non-refundable" tone="coral" /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Push to itinerary" size="sm" onPress={onPush} />
        <Button label="Make a decision" variant="secondary" size="sm" onPress={onSuggest} />
        {item.booking_url ? <Button label="View on provider" variant="secondary" size="sm" onPress={() => void Linking.openURL(item.booking_url!)} /> : null}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  section: { fontSize: 18, fontWeight: '800', color: theme.ink, marginTop: 6 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, padding: 14 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  price: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  muted: { color: theme.muted, fontSize: 12 },
}));
