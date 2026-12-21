import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, ListRow, Muted, RowGroup, Screen, ScreenState, theme } from '@/components/ui';
import { badgeRow, isDraftTrip, loadErrorText, shareableTrips, type BadgeSummary } from '@/features/shareCards/entryLogic';
import { wrappedAvailable } from '@/features/shareCards/wrapped';
import { ApiError, api } from '@/lib/api';
import { SHARE_CARDS } from '@/lib/flags';
import { useSession } from '@/lib/session';
import type { TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Overview = { countries: { code: string; name: string }[]; badges: BadgeSummary[] };

/**
 * Profile › Share (spec 11.1): everything that can become a card. Trips open their share screen,
 * countries their New Country card, earned badges their badge card, and each Wrapped year its series.
 * No trips yet: an empty state pointing at adding a trip, never a sample card (spec 14).
 */
export default function ShareHubRoute() {
  useScheme();
  const router = useRouter();
  const { token } = useSession();
  const [trips, setTrips] = useState<TravelSpace[] | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !SHARE_CARDS) return;
    try {
      const [spaces, ov] = await Promise.all([
        api<TravelSpace[]>('/travel-spaces', { token }),
        api<Overview>('/share-cards/overview', { token }),
      ]);
      setTrips(spaces);
      setOverview(ov);
      setError(null);
    } catch (err) {
      setError(loadErrorText(err instanceof ApiError ? err.status : null, 'Could not load what you can share.'));
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!SHARE_CARDS) return <Redirect href="/" />;

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };
  const go = (path: string) => router.push(path as never);
  const list = shareableTrips(trips ?? []);
  const wrapped = wrappedAvailable(new Date());
  const years = wrapped.available ? [wrapped.year] : [];
  const badges = (overview?.badges ?? []).map(badgeRow);
  const anyLocked = badges.some((b) => b.locked);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <View style={styles.top}>
        <Muted>Cards from your trips, countries and badges</Muted>
      </View>
      <ScreenState
        loading={(trips == null || overview == null) && !error}
        error={error}
        onRetry={() => void load()}
      >
        {list.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle} accessibilityRole="header">Your first card is one trip away</Text>
            <Muted>Add a trip you&apos;ve already taken, or plan one. Cards are made from your trips, countries and badges.</Muted>
            <View style={styles.actions}>
              <Button label="Add a past trip" icon="plus" onPress={() => go('/new-space')} />
              <Button label="Import from email" variant="secondary" icon="envelope" onPress={() => go('/gmail')} />
            </View>
          </Card>
        ) : (
          <View style={styles.sections}>
            <RowGroup title="Trips">
              {list.map((t) => (
                <ListRow
                  key={t.id}
                  icon="suitcase"
                  title={t.title}
                  subtitle={isDraftTrip(t) ? 'Draft · confirm the dates for a clean card' : t.destination_name}
                  onPress={() => go(`/share-card/${encodeURIComponent(t.id)}?entry=profile`)}
                  accessibilityLabel={`${t.title}${isDraftTrip(t) ? ', draft' : ''}, share`}
                />
              ))}
            </RowGroup>
            {overview && overview.countries.length > 0 ? (
              <RowGroup title="Countries">
                {overview.countries.map((c) => (
                  <ListRow
                    key={c.code}
                    icon="globe"
                    title={c.name}
                    onPress={() => go(`/share-card/country/${encodeURIComponent(c.code)}?entry=profile`)}
                    accessibilityLabel={`${c.name}, new country card`}
                  />
                ))}
              </RowGroup>
            ) : null}
            {badges.length > 0 ? (
              <View style={{ gap: 6 }}>
                <RowGroup title="Badges">
                  {badges.map((b) => (
                    <ListRow
                      key={b.kind}
                      icon={b.locked ? 'lock' : 'rosette'}
                      tint={b.locked ? 'stone' : 'teal'}
                      title={b.label}
                      subtitle={b.detail}
                      onPress={b.locked ? undefined : () => go(`/share-card/badge/${b.kind}?entry=profile`)}
                      accessibilityLabel={`${b.label}, ${b.detail}`}
                    />
                  ))}
                </RowGroup>
                {anyLocked ? <Muted>Your home country doesn&apos;t count toward countries.</Muted> : null}
              </View>
            ) : null}
            {years.length > 0 ? (
            <RowGroup title="Wrapped">
              {years.map((y) => (
                <ListRow
                  key={y}
                  icon="sparkles"
                  title={`${y} Wrapped`}
                  subtitle="Your year in travel"
                  onPress={() => go(`/share-card/wrapped/${y}?entry=profile`)}
                />
              ))}
            </RowGroup>
            ) : null}
          </View>
        )}
      </ScreenState>
    </Screen>
  );
}

const styles = createStyles(() => ({
  top: { gap: 4, marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: theme.ink },
  actions: { gap: 10, marginTop: 8 },
  sections: { gap: 20 },
}));
