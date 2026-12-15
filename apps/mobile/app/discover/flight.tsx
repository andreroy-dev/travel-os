import { goBack } from '@/lib/nav';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AirlineLogo, Tag, flightDetails, stopsLabel } from '@/components/discover/parts';
import { useSuggest } from '@/components/discover/useSuggest';
import { FloatingToast, PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Empty, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { clock, dayShift, duration, localParts, prettyDate, weekday, yourTime, zoneName } from '@/lib/dates';
import { PlanActions, type PlanRef } from '@/components/discover/PlanActions';
import { getStash, money, providerLabel, savedCategory, seenOn, unitPrice } from '@/lib/discover';
import { openOutside } from '@/lib/openOutside';
import { useSession } from '@/lib/session';

type Leg = {
  label: string;
  depart: string | null;
  arrive: string | null;
  minutes: number | null;
  stops: number | null;
  from: { code: string | null; name: string | null; city: string | null; tz: string | null };
  to: { code: string | null; name: string | null; city: string | null; tz: string | null };
};

/** Flight detail: everything the fare data carries first, then where to book it. */
export default function FlightScreen() {
  useScheme();
  const { id, plan: planParam } = useLocalSearchParams<{ id: string; plan?: string }>();
    const insets = useSafeAreaInsets();
  const { token } = useSession();
  const data = getStash(id);
  const [plan, setPlan] = useState<PlanRef | null>(() => (planParam ? (JSON.parse(planParam) as PlanRef) : null));
  const item = data?.listing ?? null;
  const [savedId, setSavedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { open: openSuggest, sheet } = useSuggest({ token, defaultSpaceId: null, onDone: setNotice });

  if (!item) {
    return (
      <View style={[styles.screen, { padding: 20, paddingTop: insets.top + 60, backgroundColor: theme.paper }]}>
        <Empty icon="airplane" title="This flight has expired" body="Search again from Discover." action="Back" onAction={() => goBack()} />
      </View>
    );
  }

  const f = flightDetails(item);
  const from = { code: f.origin, name: f.originName, city: f.originCity, tz: f.originTz };
  const to = { code: f.destination, name: f.destinationName, city: f.destinationCity, tz: f.destinationTz };
  const legs: Leg[] = [{ label: 'Outbound', depart: f.departAt, arrive: f.arriveAt, minutes: f.durationOut, stops: item.stops ?? null, from, to }];
  if (f.returnDepartAt && item.end_at) {
    legs.push({ label: 'Return', depart: f.returnDepartAt, arrive: f.returnArriveAt, minutes: f.durationBack, stops: f.returnStops, from: to, to: from });
  }
  const unit = unitPrice(item);
  const guests = Math.max(1, Number((data?.query as Record<string, unknown> | null)?.guests ?? 1) || 1);
  const seen = seenOn(item.last_updated);
  const source = providerLabel(item.provider);
  const others = (data?.cards ?? []).filter((c) => c.kind === 'flight' && c.provider_id !== item.provider && (!item.target || !c.target || c.target === item.target));
  const route = [f.originCity ?? f.origin, f.destinationCity ?? f.destination].filter(Boolean).join(' → ');
  const anyStops = legs.some((l) => (l.stops ?? 0) > 0);

  async function toggleSave() {
    if (!token || !item?.booking_url) return;
    try {
      if (savedId) {
        await api(`/saved-listings/${savedId}`, { method: 'DELETE', token });
        setSavedId(null);
        setNotice('Removed from saved.');
      } else {
        const created = await api<{ id: string }>('/saved-listings', {
          token,
          body: { name: (f.airlineName ? `${f.airlineName} ${route}` : item.name).slice(0, 200), url: item.booking_url, category: savedCategory(item) },
        });
        setSavedId(created.id);
        setNotice('Saved. Find it under the bookmark on Discover.');
      }
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Could not save that.');
    }
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <PressableScale onPress={() => goBack()} style={styles.round} accessibilityLabel="Back" hitSlop={8}>
          <SymbolView name="chevron.left" size={17} tintColor={theme.ink} />
        </PressableScale>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {route || 'Flight'}
        </Text>
        {item.booking_url ? (
          <PressableScale onPress={() => void toggleSave()} style={styles.round} accessibilityLabel={savedId ? 'Remove from saved' : 'Save'} hitSlop={8}>
            <SymbolView name={savedId ? 'bookmark.fill' : 'bookmark'} size={17} tintColor={theme.moss} />
          </PressableScale>
        ) : (
          <View style={{ width: 38 }} />
        )}
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 140 }}>
        <View style={styles.airlineRow}>
          <AirlineLogo code={f.airline} uri={f.logo} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.airlineName} accessibilityRole="header">
              {f.airlineName ?? (f.airline || 'Flight')}
            </Text>
            <Text style={styles.meta}>
              {[f.airline && f.flightNumber ? `Flight ${f.airline} ${f.flightNumber}` : null, legs.length > 1 ? 'Return trip' : 'One way'].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <View style={styles.tags}>
          {item.stops === 0 ? <Tag label="Direct" tone="solid" /> : item.stops ? <Tag label={stopsLabel(item.stops)!} tone="warning" /> : null}
          {f.lowcost ? <Tag label="Low-cost airline" tone="outline" /> : null}
          {item.price_label ? <Tag label={item.price_label} tone="warning" /> : null}
        </View>

        {legs.map((leg) => (
          <LegCard key={leg.label} leg={leg} />
        ))}

        {f.durationTotal && legs.length > 1 ? (
          <Fact icon="clock" title="Total time in the air" body={duration(f.durationTotal)} />
        ) : null}

        <View style={styles.card}>
          <Text style={styles.section}>Price</Text>
          <Row label="Per person" value={unit != null ? money(unit, item.price_currency) : 'On the provider'} strong />
          {unit != null && guests > 1 ? <Row label={`${guests} travellers`} value={`about ${money(unit * guests, item.price_currency)}`} /> : null}
          <Row label="Fare type" value={legs.length > 1 ? 'Return, both legs included' : 'One way'} />
          <Text style={styles.small}>
            {`Recent fare from ${source}${seen ? `, ${seen}` : ''}. Fares change often, so the provider shows the live price before you pay.`}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>Good to know</Text>
          <Fact
            icon="suitcase"
            title="Baggage"
            body={
              f.lowcost
                ? 'Not included in the fare data. This is a low-cost airline, so checked bags usually cost extra. The provider shows the allowance before you pay.'
                : 'Not included in the fare data. The provider shows the cabin and checked bag allowance before you pay.'
            }
          />
          {anyStops ? (
            <Fact icon="arrow.triangle.swap" title="Where it stops" body="The fare data gives the number of stops but not the airports. The provider lists each connection and layover time." />
          ) : (
            <Fact icon="arrow.right" title="Non-stop" body="No connections on this fare." />
          )}
          <Fact icon="globe" title="Times" body="Shown in each airport's local time. Your own time is underneath when it differs." />
        </View>

        <Text style={styles.section}>Book it</Text>
        {item.booking_url ? (
          <PressableScale onPress={() => void openOutside(item.booking_url!)} style={styles.bookRow} accessibilityRole="link">
            <View style={styles.bookIcon}>
              <SymbolView name="airplane" size={16} tintColor={theme.onAccent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bookTitle}>View on {source}</Text>
              <Text style={styles.meta}>{unit != null ? `${money(unit, item.price_currency)} per person` : 'Live price on the site'}</Text>
            </View>
            <SymbolView name="arrow.up.right" size={14} tintColor={theme.muted} />
          </PressableScale>
        ) : null}
        {others.map((card) => (
          <PressableScale key={`${card.provider_id}-${card.target ?? ''}`} onPress={() => void openOutside(card.url)} style={styles.bookRow} accessibilityRole="link">
            <View style={[styles.bookIcon, { backgroundColor: theme.mossSoft }]}>
              <SymbolView name="magnifyingglass" size={15} tintColor={theme.moss} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bookTitle}>Search on {card.provider}</Text>
              <Text style={styles.meta} numberOfLines={2}>
                Same route and dates on their site
              </Text>
            </View>
            <SymbolView name="arrow.up.right" size={14} tintColor={theme.muted} />
          </PressableScale>
        ))}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.footerPrice}>{unit != null ? money(unit, item.price_currency) : 'Price on provider'}</Text>
          <Text style={styles.meta}>per person</Text>
        </View>
        {plan ? (
          <View style={{ flex: 2 }}>
            <PlanActions token={token} plan={plan} onChange={(next) => setPlan({ ...plan, ...next })} />
          </View>
        ) : (
          <>
            <Button label="Push to itinerary" size="md" variant="secondary" onPress={() => openSuggest(item, data?.query ?? null, 'itinerary')} />
            <Button label="Decide" size="md" variant="secondary" onPress={() => openSuggest(item, data?.query ?? null)} />
          </>
        )}
        {item.booking_url && !plan?.bookingId ? <Button label="View" icon="arrow.up.right.square" size="md" onPress={() => void openOutside(item.booking_url!)} /> : null}
      </View>
      {sheet}
      <FloatingToast message={notice} onHide={() => setNotice(null)} />
    </View>
  );
}

function place(end: Leg['from']) {
  return end.city && end.name && end.city !== end.name ? `${end.name}, ${end.city}` : (end.name ?? end.city ?? end.code ?? '');
}

function LegCard({ leg }: { leg: Leg }) {
  const arrive = leg.arrive ?? (leg.depart && leg.minutes ? new Date(Date.parse(leg.depart) + leg.minutes * 60000).toISOString() : null);
  const shift = dayShift(leg.depart, leg.from.tz, arrive, leg.to.tz ?? leg.from.tz);
  return (
    <View style={styles.card}>
      <View style={styles.legHead}>
        <Text style={styles.section}>{leg.label}</Text>
        {leg.depart ? <Text style={styles.meta}>{`${weekday(leg.depart, leg.from.tz)} ${prettyDate(leg.depart, leg.from.tz)}`}</Text> : null}
      </View>
      <Stop time={leg.depart} zone={leg.from.tz} end={leg.from} />
      <View style={styles.middle}>
        <View style={styles.rail} />
        <View style={{ gap: 2, paddingVertical: 6 }}>
          <Text style={styles.middleText}>{[leg.minutes ? duration(leg.minutes) : null, stopsLabel(leg.stops)].filter(Boolean).join(' · ') || 'Flight'}</Text>
          {leg.stops ? <Text style={styles.small}>Connection airports are listed on the provider</Text> : null}
        </View>
      </View>
      <Stop time={arrive} zone={leg.to.tz ?? leg.from.tz} end={leg.to} shift={shift} estimated={!leg.arrive && !!arrive && !leg.to.tz} />
    </View>
  );
}

function Stop({ time, zone, end, shift, estimated }: { time: string | null; zone: string | null; end: Leg['from']; shift?: string; estimated?: boolean }) {
  const hhmm = time ? clock(time, zone) || localParts(time, zone).time : '--:--';
  const mine = time ? yourTime(time, zone) : '';
  const tz = time ? zoneName(time, zone) : '';
  return (
    <View style={styles.stop}>
      <View style={styles.dot} />
      <View style={{ width: 70 }}>
        <Text style={styles.time}>
          {hhmm}
          {shift ? <Text style={styles.shift}>{` ${shift}`}</Text> : null}
        </Text>
        {tz ? <Text style={styles.small}>{tz}</Text> : null}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.code}>{end.code ?? ''}</Text>
        <Text style={styles.meta} numberOfLines={2}>
          {place(end)}
        </Text>
        {mine ? <Text style={styles.small}>{mine}</Text> : null}
        {estimated ? <Text style={styles.small}>Estimated from flight time</Text> : null}
      </View>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.meta}>{label}</Text>
      <Text style={strong ? styles.rowStrong : styles.rowValue}>{value}</Text>
    </View>
  );
}

function Fact({ icon, title, body }: { icon: SFSymbol; title: string; body: string }) {
  return (
    <View style={styles.fact}>
      <View style={styles.factIcon}>
        <SymbolView name={icon} size={15} tintColor={theme.moss} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.factTitle}>{title}</Text>
        <Text style={styles.factBody}>{body}</Text>
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.surface },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  headerTitle: { flex: 1, textAlign: 'center', color: theme.ink, fontSize: 17, fontWeight: '800' },
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  airlineRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  airlineName: { color: theme.ink, fontSize: 24, fontWeight: '800' },
  meta: { color: theme.muted, fontSize: 14 },
  small: { color: theme.muted, fontSize: 12, lineHeight: 16 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  card: { backgroundColor: theme.card, borderRadius: 20, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 12 },
  section: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  legHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  stop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 7, backgroundColor: theme.moss },
  time: { color: theme.ink, fontSize: 20, fontWeight: '800' },
  shift: { color: theme.coral, fontSize: 13, fontWeight: '800' },
  code: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  middle: { flexDirection: 'row', gap: 12, alignItems: 'stretch', marginLeft: 4 },
  rail: { width: 2, backgroundColor: theme.line, borderRadius: 1 },
  middleText: { color: theme.ink, fontSize: 14, fontWeight: '700', marginLeft: 86 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rowValue: { color: theme.ink, fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  rowStrong: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  fact: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  factIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  factTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  factBody: { color: theme.muted, fontSize: 14, lineHeight: 19 },
  bookRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 14 },
  bookIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center' },
  bookTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 20, paddingTop: 12, backgroundColor: theme.card, borderTopWidth: 1, borderTopColor: theme.line,
  },
  footerPrice: { color: theme.ink, fontSize: 18, fontWeight: '800' },
}));
