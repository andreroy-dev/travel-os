import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { clock, dayShift, duration, localParts, prettyDay, weekday } from '@/lib/dates';
import { select } from '@/lib/haptics';
import {
  formatKm,
  priceLine,
  sourceLabel,
  ratingOutOfFive,
  seenOn,
  unitPrice,
  money,
  photoCredit,
  type Listing,
} from '@/lib/discover';

export type TagTone = 'moss' | 'coral' | 'warning' | 'outline' | 'solid';

/** A small pill on a result: "Free cancellation", "Non-refundable", "Recent price, check live". */
export function Tag({ label, tone = 'moss', icon }: { label: string; tone?: TagTone; icon?: SFSymbol }) {
  useScheme();
  const look = {
    moss: { bg: theme.mossSoft, fg: theme.moss, border: theme.mossSoft },
    coral: { bg: theme.coralSoft, fg: theme.danger, border: theme.coralSoft },
    warning: { bg: theme.warningSoft, fg: theme.warning, border: theme.warningSoft },
    outline: { bg: 'transparent', fg: theme.muted, border: theme.line },
    solid: { bg: theme.moss, fg: theme.onAccent, border: theme.moss },
  }[tone];
  return (
    <View style={[styles.tag, { backgroundColor: look.bg, borderColor: look.border }]}>
      {icon ? <SymbolView name={icon} size={11} tintColor={look.fg} /> : null}
      <Text style={[styles.tagText, { color: look.fg }]}>{label}</Text>
    </View>
  );
}

/** Swipeable provider photos with a "1/8" counter; a soft placeholder when the provider sends none. */
export function PhotoCarousel({
  images,
  height = 180,
  radius = 18,
  saved,
  onSave,
  credit,
  children,
}: {
  images: string[];
  height?: number;
  radius?: number;
  /** Credit line for a licensed photo, shown small on the image. */
  credit?: string | null;
  saved?: boolean;
  onSave?: () => void;
  children?: React.ReactNode;
}) {
  useScheme();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  return (
    <View
      style={[styles.photoBox, { height, borderRadius: radius }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {images.length && width ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {images.map((uri) => (
            <Image key={uri} source={{ uri }} style={{ width, height }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
          ))}
        </ScrollView>
      ) : (
        <View style={styles.photoEmpty}>
          <SymbolView name="photo" size={30} tintColor={theme.moss} />
        </View>
      )}
      {onSave ? (
        <PressableScale
          onPress={() => {
            select();
            onSave();
          }}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Saved' : 'Save for later'}
          style={styles.saveButton}>
          <SymbolView name={saved ? 'bookmark.fill' : 'bookmark'} size={17} tintColor={theme.clayDeep} />
        </PressableScale>
      ) : null}
      {credit && images.length ? (
        <View style={styles.credit} pointerEvents="none">
          <Text style={styles.creditText} numberOfLines={1}>
            {credit}
          </Text>
        </View>
      ) : null}
      {images.length > 1 ? (
        <View style={styles.counter}>
          <Text style={styles.counterText}>
            {index + 1}/{images.length}
          </Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Stars({ item }: { item: Listing }) {
  useScheme();
  if (!item.rating) return null;
  return (
    <View style={styles.stars}>
      <SymbolView name="star.fill" size={13} tintColor="#E9A23B" />
      <Text style={styles.starValue}>{ratingOutOfFive(item).toFixed(1)}</Text>
      {item.review_count ? <Text style={styles.starCount}>({item.review_count.toLocaleString()})</Text> : null}
    </View>
  );
}

/** Tags a stay, activity or place carries, in the order the wireframe shows them. */
export function listingTags(item: Listing): { label: string; tone: TagTone }[] {
  const tags: { label: string; tone: TagTone }[] = [];
  if (item.refundable === true) tags.push({ label: 'Free cancellation', tone: 'moss' });
  if (item.refundable === false) tags.push({ label: 'Non-refundable', tone: 'coral' });
  const about = `${item.description ?? ''} ${String(item.details?.room ?? '')}`;
  if (/breakfast/i.test(about)) tags.push({ label: 'Breakfast', tone: 'moss' });
  if (item.details?.type) tags.push({ label: String(item.details.type), tone: 'outline' });
  if (item.price_level != null) tags.push({ label: '$'.repeat(Math.max(1, item.price_level)), tone: 'outline' });
  if (item.price_label && /check live/i.test(item.price_label)) tags.push({ label: item.price_label, tone: 'warning' });
  return tags;
}

/** B1 / B3 result card: photos, name and rating, where it is, tags, price and the provider. */
export function ResultCard({
  item,
  distance,
  saved,
  dimmed,
  onOpen,
  onSave,
}: {
  item: Listing;
  distance: number | null;
  saved: boolean;
  dimmed?: boolean;
  onOpen: () => void;
  onSave: () => void;
}) {
  useScheme();
  const where = [item.address ? shortAddress(item.address) : null, distance != null ? `${formatKm(distance)} to centre` : null]
    .filter(Boolean)
    .join(' · ');
  const price = priceLine(item);
  const seen = seenOn(item.last_updated);
  const meta = item.kind === 'activity' ? activityMeta(item) : null;
  return (
    <PressableScale onPress={onOpen} style={[styles.card, dimmed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`${item.name}. Open details`}>
      <PhotoCarousel
        images={item.images?.length ? item.images : item.photo ? [item.photo.url_small] : []}
        credit={item.images?.length ? null : photoCredit(item.photo)}
        saved={saved}
        onSave={onSave}
      />
      <View style={styles.titleRow}>
        <Text style={styles.name} numberOfLines={2}>
          {item.name}
        </Text>
        <Stars item={item} />
      </View>
      {where || meta ? <Text style={styles.where} numberOfLines={1}>{meta ?? where}</Text> : null}
      {listingTags(item).length ? (
        <View style={styles.tags}>
          {listingTags(item).map((tag) => (
            <Tag key={tag.label} {...tag} />
          ))}
        </View>
      ) : null}
      <View style={styles.priceRow}>
        <Text style={styles.price} numberOfLines={1}>
          {price ? <Text style={styles.priceStrong}>{price}</Text> : <Text style={styles.priceMuted}>Price on the provider</Text>}
          {seen && price ? <Text style={styles.priceMuted}>{` · ${seen}`}</Text> : null}
        </Text>
        {sourceLabel(item) ? <Tag label={`from ${sourceLabel(item)}`} tone="outline" /> : null}
      </View>
    </PressableScale>
  );
}

function activityMeta(item: Listing): string | null {
  const parts = [item.duration_minutes ? duration(item.duration_minutes) : null, item.address ? shortAddress(item.address) : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function shortAddress(address: string) {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.slice(0, 2).join(', ');
}

/** B2 flight card: airline badge, times, duration and stops, price per person. */
/** The airline's logo from the Aviasales CDN, with the IATA code as a fallback. */
export function AirlineLogo({ code, uri, size = 44 }: { code: string; uri?: string | null; size?: number }) {
  useScheme();
  const [failed, setFailed] = useState(false);
  const src = uri || (code ? `https://pics.avs.io/120/120/${code}@2x.png` : '');
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (!src || failed) {
    return (
      <View style={[styles.airline, box]}>
        <Text style={styles.airlineText}>{code.slice(0, 2) || '✈︎'}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.airlineLogo, box]}>
      <Image
        source={{ uri: src }}
        style={{ width: size * 0.78, height: size * 0.78 }}
        contentFit="contain"
        onError={() => setFailed(true)}
        accessibilityLabel={`${code} logo`}
      />
    </View>
  );
}

/** Flight details the API adds from Travelpayouts reference data (all optional). */
export function flightDetails(item: Listing) {
  const d = (item.details ?? {}) as Record<string, unknown>;
  const str = (key: string) => (typeof d[key] === 'string' && d[key] ? (d[key] as string) : null);
  const num = (key: string) => (typeof d[key] === 'number' ? (d[key] as number) : null);
  return {
    airline: String(d.airline ?? '').toUpperCase(),
    airlineName: str('airline_name'),
    lowcost: d.airline_lowcost === true,
    logo: str('airline_logo'),
    flightNumber: d.flight_number != null ? String(d.flight_number) : null,
    origin: str('origin'),
    destination: str('destination'),
    originName: str('origin_name'),
    originCity: str('origin_city'),
    originTz: str('origin_tz'),
    destinationName: str('destination_name'),
    destinationCity: str('destination_city'),
    destinationTz: str('destination_tz'),
    departAt: str('depart_at') ?? item.start_at ?? null,
    arriveAt: str('arrive_at'),
    durationOut: num('duration_out') ?? item.duration_minutes ?? null,
    returnStops: num('return_stops'),
    returnDepartAt: str('return_depart_at') ?? item.end_at ?? null,
    returnArriveAt: str('return_arrive_at'),
    durationBack: num('duration_back'),
    durationTotal: num('duration_total'),
  };
}

export function stopsLabel(stops: number | null | undefined) {
  if (stops == null) return null;
  return stops === 0 ? 'Direct' : `${stops} stop${stops > 1 ? 's' : ''}`;
}

/** Departure and arrival "HH:MM → HH:MM+1", in each airport's own time when the zones are known. */
export function legTimes(depart: string | null, departTz: string | null, arrive: string | null, arriveTz: string | null, minutes: number | null) {
  if (!depart) return '';
  const end = arrive ?? (minutes ? new Date(Date.parse(depart) + minutes * 60000).toISOString() : null);
  const from = clock(depart, departTz) || localParts(depart, departTz).time;
  if (!end) return from;
  const to = clock(end, arriveTz ?? departTz) || localParts(end, arriveTz ?? departTz).time;
  return `${from} → ${to}${dayShift(depart, departTz, end, arriveTz ?? departTz)}`;
}

export function FlightResult({ item, onOpen, onDetails }: { item: Listing; onOpen: () => void; onDetails?: () => void }) {
  useScheme();
  const f = flightDetails(item);
  const unit = unitPrice(item);
  const stops = item.stops ?? null;
  const times = f.departAt ? legTimes(f.departAt, f.originTz, f.arriveAt, f.destinationTz, f.durationOut) : item.name;
  const line = [
    f.airlineName ?? (f.airline ? `${f.airline}${f.flightNumber ? ` ${f.flightNumber}` : ''}` : null),
    f.durationOut ? duration(f.durationOut) : null,
    stopsLabel(stops),
    f.departAt ? `${weekday(f.departAt, f.originTz)} ${prettyDay(f.departAt, f.originTz)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <PressableScale onPress={onDetails} disabled={!onDetails} style={styles.card} accessibilityRole="button">
      <View style={styles.flightTop}>
        <AirlineLogo code={f.airline} uri={f.logo} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.flightTimes}>{times}</Text>
          <Text style={styles.where}>{line}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.flightPrice}>{unit != null ? money(unit, item.price_currency) : '-'}</Text>
          <Text style={styles.priceMuted}>per person</Text>
        </View>
      </View>
      <View style={styles.tags}>
        {stops === 0 ? <Tag label="Direct" tone="solid" /> : stops ? <Tag label={stopsLabel(stops)!} tone="warning" /> : null}
        {item.end_at ? <Tag label="Return" tone="outline" /> : null}
        {f.lowcost ? <Tag label="Low-cost airline" tone="outline" /> : null}
        {item.price_label ? <Tag label={item.price_label} tone="warning" /> : null}
      </View>
      <View style={styles.buttonPair}>
        {item.booking_url ? (
          <PressableScale onPress={onOpen} style={[styles.solidButton, { flex: 1 }]} accessibilityRole="link">
            <SymbolView name="arrow.up.right.square" size={15} tintColor={theme.onAccent} />
            <Text style={styles.solidLabel}>View on provider</Text>
          </PressableScale>
        ) : null}
      </View>
    </PressableScale>
  );
}

/** B10: one provider failed; the others still show. */
export function ProviderErrorBanner({ names, others, onRetry, onDismiss }: { names: string[]; others: number; onRetry: () => void; onDismiss: () => void }) {
  useScheme();
  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <SymbolView name="exclamationmark.triangle.fill" size={18} tintColor={theme.danger} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.bannerTitle}>{names.join(' and ')} did not respond</Text>
          <Text style={styles.bannerBody}>
            {others > 0 ? `Showing results from ${others} other provider${others === 1 ? '' : 's'}. ` : ''}One failing provider never blocks the rest.
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <PressableScale onPress={onRetry} style={styles.retry} accessibilityRole="button">
          <Text style={styles.retryText}>Try again</Text>
        </PressableScale>
        <PressableScale onPress={onDismiss} style={styles.dismiss} accessibilityRole="button">
          <Text style={styles.dismissText}>Dismiss</Text>
        </PressableScale>
      </View>
    </View>
  );
}

/** B11: offline, showing what was saved from the last search. */
export function OfflineResults({ savedAt }: { savedAt: string | null }) {
  useScheme();
  return (
    <View style={styles.offline} accessibilityRole="alert">
      <SymbolView name="wifi.slash" size={18} tintColor={theme.onHero} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.offlineTitle}>You are offline</Text>
        <Text style={styles.offlineBody}>
          {savedAt ? `Showing saved results from ${savedAt}. Prices may have changed.` : 'Results need a connection. Your saved links below still open.'}
        </Text>
      </View>
    </View>
  );
}

/** B8: placeholder cards while the providers answer. */
export function ResultSkeleton({ count = 2 }: { count?: number }) {
  useScheme();
  return (
    <View style={{ gap: 14 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.card}>
          <View style={[styles.photoBox, { height: 160, borderRadius: 18 }]} />
          <View style={[styles.bar, { width: '70%' }]} />
          <View style={[styles.bar, { width: '45%' }]} />
          <View style={[styles.bar, { width: '55%', height: 26 }]} />
        </View>
      ))}
    </View>
  );
}

const styles = createStyles(() => ({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, fontWeight: '700' },
  photoBox: { overflow: 'hidden', backgroundColor: theme.mossSoft },
  photoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  saveButton: {
    position: 'absolute', top: 10, right: 10, width: 38, height: 38, borderRadius: 19,
    backgroundColor: theme.floating, alignItems: 'center', justifyContent: 'center',
  },
  counter: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(28,52,47,0.85)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  counterText: { color: '#FFFDF8', fontSize: 12, fontWeight: '700' },
  credit: { position: 'absolute', left: 10, bottom: 10, maxWidth: '70%', backgroundColor: 'rgba(28,52,47,0.7)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  creditText: { color: '#FFFDF8', fontSize: 10 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  starValue: { color: theme.ink, fontWeight: '800', fontSize: 14 },
  starCount: { color: theme.muted, fontSize: 13 },
  card: { backgroundColor: theme.card, borderRadius: 22, padding: 12, gap: 8, borderWidth: 1, borderColor: theme.line },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 2 },
  name: { flex: 1, color: theme.ink, fontSize: 18, fontWeight: '800' },
  where: { color: theme.muted, fontSize: 14 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  price: { flex: 1 },
  priceStrong: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  priceMuted: { color: theme.muted, fontSize: 13 },
  outlineButton: {
    minHeight: 44, borderRadius: 999, borderWidth: 1.5, borderColor: theme.moss,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
  },
  outlineLabel: { color: theme.moss, fontWeight: '800', fontSize: 15 },
  solidButton: {
    minHeight: 44, borderRadius: 999, backgroundColor: theme.moss, flexDirection: 'row', gap: 6,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
  },
  solidLabel: { color: theme.onAccent, fontWeight: '800', fontSize: 15 },
  buttonPair: { flexDirection: 'row', gap: 10 },
  flightTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  airline: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.forest, alignItems: 'center', justifyContent: 'center' },
  airlineLogo: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.line, overflow: 'hidden' },
  airlineText: { color: '#FFFDF8', fontWeight: '800', fontSize: 15 },
  flightTimes: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  flightPrice: { color: theme.ink, fontSize: 20, fontWeight: '800' },
  errorBanner: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 6, borderWidth: 1, borderColor: theme.coralLine },
  bannerTitle: { color: theme.danger, fontWeight: '800', fontSize: 15 },
  bannerBody: { color: theme.ink, fontSize: 14, lineHeight: 19 },
  retry: { borderWidth: 1.5, borderColor: theme.danger, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  retryText: { color: theme.danger, fontWeight: '800' },
  dismiss: { paddingHorizontal: 10, paddingVertical: 8 },
  dismissText: { color: theme.muted, fontWeight: '700' },
  offline: { flexDirection: 'row', gap: 10, backgroundColor: theme.forest, borderRadius: 18, padding: 14 },
  offlineTitle: { color: theme.onHero, fontWeight: '800', fontSize: 15 },
  offlineBody: { color: theme.onHeroSoft, fontSize: 14, lineHeight: 19 },
  bar: { height: 14, borderRadius: 7, backgroundColor: theme.surfaceMuted },
}));
