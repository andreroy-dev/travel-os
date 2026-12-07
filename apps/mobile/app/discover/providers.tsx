import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { Linking, Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Empty, Muted, Screen, theme } from '@/components/ui';
import { getStash, type ProviderCard } from '@/lib/discover';

/**
 * B8 "More providers": sites Vyago links to without a live price.
 * Each row opens the provider's own search for this place and dates, and shows how the link is paid.
 */
export default function MoreProvidersScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = getStash(id);
  const cards = data?.cards ?? [];
  // One row per provider; a trip with several cities keeps the first city's link.
  const unique: ProviderCard[] = [];
  for (const card of cards) if (!unique.some((c) => c.provider_id === card.provider_id)) unique.push(card);

  return (
    <Screen>
      {data?.context ? (
        <View style={{ gap: 2 }}>
          <Text style={styles.title}>{data.context.place}</Text>
          <Muted>{data.context.dates}</Muted>
        </View>
      ) : null}
      <Muted>These sites do not share live prices with Vyago. Each one opens its own search for this place and dates, so you see the price there.</Muted>
      {unique.length === 0 ? <Empty icon="square.stack" title="No other providers" body="Search again from Discover to see more sites." /> : null}
      {unique.map((card) => (
        <PressableScale
          key={card.provider_id}
          onPress={() => void Linking.openURL(card.url)}
          style={styles.row}
          accessibilityRole="link"
          accessibilityLabel={`Open ${card.provider}. ${card.disclosure}`}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{card.provider.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>{card.provider}</Text>
            <Text style={styles.body}>{card.disclosure}</Text>
          </View>
          <SymbolView name="arrow.up.right" size={14} tintColor={theme.muted} />
        </PressableScale>
      ))}
      <Muted>Vyago never ranks results by commission. Prices and availability are the provider&apos;s, checked when you open the link.</Muted>
    </Screen>
  );
}

const styles = createStyles(() => ({
  title: { fontSize: 22, fontWeight: '800', color: theme.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, padding: 14 },
  avatar: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: theme.moss, fontWeight: '800', fontSize: 17 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  body: { color: theme.muted, fontSize: 13 },
}));
