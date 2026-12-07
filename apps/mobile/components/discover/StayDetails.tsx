import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { Tag } from '@/components/discover/parts';
import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Muted, theme } from '@/components/ui';
import { money, type StayDetail, type StayOffer, type StayRoom } from '@/lib/discover';

function open(url: string) {
  void WebBrowser.openBrowserAsync(url);
}

function cancelBy(value: string) {
  const date = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.sectionRow}>
        <Text style={styles.section} accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function More({ open: isOpen, onPress, more, less = 'Show less' }: { open: boolean; onPress: () => void; more: string; less?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={6}>
      <Text style={styles.link}>{isOpen ? less : more}</Text>
    </Pressable>
  );
}

function Offer({ offer, nights }: { offer: StayOffer; nights: number | null }) {
  return (
    <View style={styles.offer}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.offerName} numberOfLines={2}>
          {offer.name}
        </Text>
        <View style={styles.tags}>
          {offer.refundable === true ? (
            <Tag label={offer.cancel_by ? `Free cancellation until ${cancelBy(offer.cancel_by)}` : 'Free cancellation'} />
          ) : null}
          {offer.refundable === false ? <Tag label="Non-refundable" tone="coral" /> : null}
          {offer.board ? <Tag label={offer.board} tone="outline" /> : null}
          {offer.perks.map((perk) => (
            <Tag key={perk} label={perk} tone="outline" />
          ))}
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={styles.offerPrice}>{money(Number(offer.amount), offer.currency)}</Text>
        <Text style={styles.small}>{nights ? `total, ${nights} night${nights === 1 ? '' : 's'}` : 'total'}</Text>
        {offer.pay_at_hotel ? <Text style={styles.small}>+ {money(Number(offer.pay_at_hotel), offer.currency)} at the hotel</Text> : null}
      </View>
    </View>
  );
}

function Room({ room, nights, onBook }: { room: StayRoom; nights: number | null; onBook?: () => void }) {
  const [showAll, setShowAll] = useState(false);
  const facts = [room.size, room.beds, room.max_occupancy ? `Sleeps ${room.max_occupancy}` : null].filter(Boolean).join(' · ');
  const offers = showAll ? room.offers : room.offers.slice(0, 2);
  return (
    <View style={styles.room}>
      {room.photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {room.photos.map((uri) => (
            <Image key={uri} source={{ uri }} style={styles.roomPhoto} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
          ))}
        </ScrollView>
      ) : null}
      <View style={{ gap: 4 }}>
        <Text style={styles.roomName}>{room.name}</Text>
        {facts ? <Text style={styles.meta}>{facts}</Text> : null}
        {room.amenities.length ? <Text style={styles.meta}>{room.amenities.slice(0, 8).join(' · ')}</Text> : null}
        {room.description ? (
          <Text style={styles.meta} numberOfLines={3}>
            {room.description}
          </Text>
        ) : null}
      </View>
      {offers.map((offer, index) => (
        <Offer key={`${offer.name}-${offer.amount}-${index}`} offer={offer} nights={nights} />
      ))}
      {room.offers.length > 2 ? (
        <More open={showAll} onPress={() => setShowAll(!showAll)} more={`${room.offers.length - 2} more rate${room.offers.length === 3 ? '' : 's'}`} />
      ) : null}
      {room.offers.length && onBook ? (
        <PressableScale onPress={onBook} accessibilityRole="link" style={styles.bookRoom}>
          <Text style={styles.bookRoomText}>Book this room ↗</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** B4 for a hotel: rooms, prices on other sites, where to book, guest highlights, reviews, facilities and the small print. */
export function StayDetails({
  detail,
  loading,
  error,
  datesKnown,
  onRetry,
}: {
  detail: StayDetail | null;
  loading: boolean;
  error: string | null;
  datesKnown: boolean;
  onRetry: () => void;
}) {
  useScheme();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  if (loading && !detail) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={theme.moss} />
        <Muted>Loading rooms, prices and reviews…</Muted>
      </View>
    );
  }
  if (error && !detail) {
    return (
      <View style={styles.note}>
        <SymbolView name="exclamationmark.triangle" size={14} tintColor={theme.muted} />
        <Text style={styles.noteText}>{error}</Text>
        <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.link}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  if (!detail) return null;

  const first = detail.book[0];
  const bookFor = (id: string) => detail.book.find((b) => b.provider_id === id);
  const elsewhere = detail.prices_elsewhere.offers;
  const facilities = facilitiesOpen ? detail.facilities : detail.facilities.slice(0, 10);
  const reviews = reviewsOpen ? detail.reviews.items : detail.reviews.items.slice(0, 3);
  const h = detail.highlights;

  return (
    <View style={{ gap: 24 }}>
      {detail.description ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.body} numberOfLines={aboutOpen ? undefined : 5}>
            {detail.description}
          </Text>
          <More open={aboutOpen} onPress={() => setAboutOpen(!aboutOpen)} more="Read more" />
        </View>
      ) : null}

      {detail.check_in || detail.check_out ? (
        <View style={styles.times}>
          {detail.check_in ? (
            <View style={styles.time}>
              <Text style={styles.small}>Check-in</Text>
              <Text style={styles.timeValue}>{detail.check_in}</Text>
            </View>
          ) : null}
          {detail.check_out ? (
            <View style={styles.time}>
              <Text style={styles.small}>Check-out</Text>
              <Text style={styles.timeValue}>by {detail.check_out}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Section title="Rooms">
        {!datesKnown ? <Muted>Add dates to the search to see prices for each room.</Muted> : null}
        {datesKnown && detail.rooms.every((r) => !r.offers.length) ? (
          <Muted>{detail.unavailable.includes('rates') ? 'Room prices could not be loaded right now.' : 'No rooms are free for these dates.'}</Muted>
        ) : null}
        {detail.rooms.map((room, index) => (
          <Room key={`${room.name}-${index}`} room={room} nights={detail.nights} onBook={first ? () => open(first.url) : undefined} />
        ))}
      </Section>

      {datesKnown ? (
        <Section title="Prices on other sites">
          <View style={styles.table}>
            {detail.cheapest ? (
              <View style={styles.priceRow}>
                <Text style={[styles.priceSite, { fontWeight: '800' }]}>Best live rate here</Text>
                <Text style={styles.priceValue}>{money(Number(detail.cheapest.amount), detail.cheapest.currency)}</Text>
              </View>
            ) : null}
            {elsewhere.map((o) => {
              const link = bookFor(o.provider_id);
              return (
                <Pressable
                  key={o.provider_id}
                  onPress={link ? () => open(link.url) : undefined}
                  disabled={!link}
                  accessibilityRole={link ? 'link' : 'text'}
                  style={styles.priceRow}>
                  <Text style={styles.priceSite}>
                    {o.provider}
                    {link ? ' ↗' : ''}
                  </Text>
                  <Text style={styles.priceValue}>{money(Number(o.amount), o.currency)}</Text>
                </Pressable>
              );
            })}
            {!elsewhere.length ? (
              <Text style={styles.meta}>
                {detail.prices_elsewhere.limited === 'cap'
                  ? 'Price comparison is paused for this month.'
                  : 'No other sites have a recent price for these dates. Check them with the links below.'}
              </Text>
            ) : null}
          </View>
          {elsewhere.length ? (
            <Text style={styles.small}>
              Recent prices for the whole stay in {elsewhere[0].currency}, with taxes and fees where the site shows them. The final price is on each site.
            </Text>
          ) : null}
        </Section>
      ) : null}

      {detail.book.length ? (
        <Section title="Book on">
          <View style={styles.bookGrid}>
            {detail.book.map((b) => (
              <PressableScale key={b.provider_id} onPress={() => open(b.url)} accessibilityRole="link" style={styles.bookChip}>
                <Text style={styles.bookChipText}>{b.provider} ↗</Text>
              </PressableScale>
            ))}
          </View>
          <Text style={styles.small}>Each site opens with this hotel and your dates. You book and pay there.</Text>
        </Section>
      ) : null}

      {h.pros.length || h.cons.length || h.categories.length ? (
        <Section title="What guests say">
          {h.categories.length ? (
            <View style={{ gap: 6 }}>
              {h.categories.map((c) => (
                <View key={c.name} style={styles.scoreRow}>
                  <Text style={styles.scoreName}>{c.name}</Text>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${Math.min(100, ((c.rating ?? 0) / 10) * 100)}%` }]} />
                  </View>
                  <Text style={styles.scoreValue}>{c.rating != null ? c.rating.toFixed(1) : '–'}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {h.pros.map((p) => (
            <View key={`p-${p}`} style={styles.bullet}>
              <SymbolView name="hand.thumbsup" size={13} tintColor={theme.moss} />
              <Text style={styles.bulletText}>{p}</Text>
            </View>
          ))}
          {h.cons.map((c) => (
            <View key={`c-${c}`} style={styles.bullet}>
              <SymbolView name="hand.thumbsdown" size={13} tintColor={theme.danger} />
              <Text style={styles.bulletText}>{c}</Text>
            </View>
          ))}
        </Section>
      ) : null}

      {detail.reviews.items.length ? (
        <Section title="Reviews" right={detail.reviews.total ? <Text style={styles.meta}>{detail.reviews.total.toLocaleString()} in all</Text> : null}>
          {reviews.map((r, index) => (
            <View key={`${r.name}-${r.date}-${index}`} style={styles.review}>
              <View style={styles.reviewHead}>
                {r.score != null ? (
                  <View style={styles.scoreBadge}>
                    <Text style={styles.scoreBadgeText}>{Number(r.score).toFixed(0)}</Text>
                  </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  {r.headline ? <Text style={styles.reviewTitle}>{r.headline}</Text> : null}
                  <Text style={styles.small}>{[r.name, r.country, r.type, r.date].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
              {r.pros ? <Text style={styles.body}>+ {r.pros}</Text> : null}
              {r.cons ? <Text style={styles.body}>– {r.cons}</Text> : null}
            </View>
          ))}
          {detail.reviews.items.length > 3 ? (
            <More open={reviewsOpen} onPress={() => setReviewsOpen(!reviewsOpen)} more={`Show ${detail.reviews.items.length - 3} more`} />
          ) : null}
        </Section>
      ) : null}

      {detail.facilities.length ? (
        <Section title="Facilities">
          <View style={styles.tags}>
            {facilities.map((f) => (
              <Tag key={f} label={f} tone="outline" />
            ))}
          </View>
          {detail.facilities.length > 10 ? (
            <More open={facilitiesOpen} onPress={() => setFacilitiesOpen(!facilitiesOpen)} more={`All ${detail.facilities.length} facilities`} />
          ) : null}
        </Section>
      ) : null}

      {detail.important_info ? (
        <Section title="Good to know">
          <Text style={styles.body} numberOfLines={infoOpen ? undefined : 4}>
            {detail.important_info}
          </Text>
          <More open={infoOpen} onPress={() => setInfoOpen(!infoOpen)} more="Read more" />
        </Section>
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  loading: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 12 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: theme.surfaceMuted, borderRadius: 14, padding: 12 },
  noteText: { flex: 1, color: theme.muted, fontSize: 13, lineHeight: 18 },
  sectionRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  section: { fontSize: 18, fontWeight: '800', color: theme.ink },
  body: { color: theme.ink, fontSize: 15, lineHeight: 21 },
  meta: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  small: { color: theme.muted, fontSize: 12, lineHeight: 16 },
  link: { color: theme.moss, fontWeight: '700', fontSize: 14 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  times: { flexDirection: 'row', gap: 10 },
  time: { flex: 1, backgroundColor: theme.card, borderRadius: 14, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 2 },
  timeValue: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  room: { backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 10 },
  roomPhoto: { width: 150, height: 104, borderRadius: 12, backgroundColor: theme.surfaceMuted },
  roomName: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  offer: { flexDirection: 'row', gap: 12, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 10 },
  offerName: { color: theme.ink, fontSize: 14, fontWeight: '600' },
  offerPrice: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  bookRoom: { alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: theme.mossSoft },
  bookRoomText: { color: theme.moss, fontWeight: '800', fontSize: 14 },
  table: { backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14, paddingVertical: 4 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.line },
  priceSite: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  priceValue: { color: theme.ink, fontSize: 15, fontWeight: '800' },
  bookGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bookChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card },
  bookChipText: { color: theme.ink, fontWeight: '700', fontSize: 14 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scoreName: { width: 110, color: theme.ink, fontSize: 13 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.surfaceMuted, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: theme.moss },
  scoreValue: { width: 30, textAlign: 'right', color: theme.ink, fontSize: 13, fontWeight: '700' },
  bullet: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  bulletText: { flex: 1, color: theme.ink, fontSize: 14, lineHeight: 19 },
  review: { backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 6 },
  reviewHead: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  reviewTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  scoreBadge: { minWidth: 32, height: 32, borderRadius: 8, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  scoreBadgeText: { color: '#fff', fontWeight: '800', fontSize: 14 },
}));
