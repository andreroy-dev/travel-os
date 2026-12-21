import { goBack } from '@/lib/nav';
import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlanActions, type PlanRef } from '@/components/discover/PlanActions';
import { CoralButton } from '@/components/itinerary/RowSheets';
import { PhotoCarousel, Stars, Tag, listingTags, shortAddress } from '@/components/discover/parts';
import { StayDetails } from '@/components/discover/StayDetails';
import { useSuggest } from '@/components/discover/useSuggest';
import { FloatingToast, PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Empty, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { duration } from '@/lib/dates';
import { getStash, money, photoCredit, priceLine, putStash, rooms, savedCategory, seenOn, sourceLabel, stayQuery, type StayDetail } from '@/lib/discover';
import { openOutside } from '@/lib/openOutside';
import { REDESIGN_V1 } from '@/lib/flags';
import { useSession } from '@/lib/session';

type PlacePhotos = {
  google_maps_url: string;
  photos: { url: string; authors?: string[] }[];
  photos_total: number;
  limited: string | null;
  attribution: string;
};

/** B4 listing detail: photos, rating, room types with refund terms, then suggest or open the provider.
 * Hotels with live rates also load rooms, reviews, other sites' prices and booking links. */
export default function ListingScreen() {
  useScheme();
  const { id, plan: planParam } = useLocalSearchParams<{ id: string; plan?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token } = useSession();
  const data = getStash(id);
  const [plan, setPlan] = useState<PlanRef | null>(() => (planParam ? (JSON.parse(planParam) as PlanRef) : null));
  const item = data?.listing ?? null;
  const [savedId, setSavedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [place, setPlace] = useState<PlacePhotos | null>(null);
  const { open: openSuggest, sheet } = useSuggest({ token, defaultSpaceId: null, onDone: setNotice });
  const [stayResult, setStayResult] = useState<{ key: string; stay?: StayDetail; error?: string } | null>(null);
  const [stayTry, setStayTry] = useState(0);
  const [attachOpen, setAttachOpen] = useState(false);

  const isPlace = item?.kind === 'place';
  const lat = item?.latitude;
  const lng = item?.longitude;
  // Places have no provider photos. The server's free Wikimedia photo comes with the result; Google's
  // (off unless the server opts in) are only asked for when there is none.
  const stored = item?.photo ?? null;
  useEffect(() => {
    if (!token || !item || !isPlace || stored || lat == null || lng == null) return;
    let live = true;
    const qs = new URLSearchParams({ name: item.name, lat: String(lat), lng: String(lng) });
    api<PlacePhotos>(`/places/photos?${qs}`, { token })
      .then((found) => live && setPlace(found))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token, item, isPlace, stored, lat, lng]);

  const isHotel = item?.provider === 'liteapi';
  const hotelId = item?.external_id;
  const query = (data?.query ?? null) as Record<string, unknown> | null;
  const qs = stayQuery(query);
  const stayKey = isHotel && hotelId ? `${hotelId}?${qs}#${stayTry}` : null;
  useEffect(() => {
    if (!token || !stayKey || !hotelId) return;
    let live = true;
    api<StayDetail>(`/stays/${encodeURIComponent(hotelId)}?${qs}`, { token })
      .then((found) => live && setStayResult({ key: stayKey, stay: found }))
      .catch((err) => live && setStayResult({ key: stayKey, error: err instanceof ApiError ? err.message : 'Could not load this hotel. Check your connection.' }));
    return () => {
      live = false;
    };
  }, [token, stayKey, hotelId, qs]);
  const stayCurrent = stayResult?.key === stayKey ? stayResult : null;
  const stay = stayCurrent?.stay ?? (stayResult?.stay && stayResult.stay.hotel_id === hotelId ? stayResult.stay : null);
  const stayLoading = !!stayKey && !stayCurrent;
  const stayError = stayCurrent?.error ?? null;

  if (!item) {
    return (
      <View style={[styles.screen, { padding: 20, paddingTop: insets.top + 60, backgroundColor: theme.paper }]}>
        <Empty icon="magnifyingglass" title="This result has expired" body="Search again from Discover." action="Back" onAction={() => goBack()} />
      </View>
    );
  }

  const offers = isHotel ? [] : rooms(item);
  const source = sourceLabel(item);
  const firstBook = stay?.book[0];
  const bookUrl = isHotel ? (firstBook?.url ?? item.booking_url) : item.booking_url;
  const bookLabel = isHotel && firstBook ? `Book on ${firstBook.provider} ↗` : 'View on provider ↗';
  const price = isHotel && stay?.cheapest ? money(Number(stay.cheapest.amount), stay.cheapest.currency) : priceLine(item);
  const seen = seenOn(item.last_updated);
  const images = isPlace
    ? stored
      ? [stored.url_large]
      : (place?.photos.map((p) => p.url) ?? [])
    : stay?.photos.length
      ? stay.photos
      : (item.images ?? []);
  const mappable = item.latitude != null && item.longitude != null;
  const others = (data?.listings ?? []).filter((l) => l.external_id !== item.external_id || l.provider !== item.provider);

  async function toggleSave() {
    if (!token || !item?.booking_url) return;
    try {
      if (savedId) {
        await api(`/saved-listings/${savedId}`, { method: 'DELETE', token });
        setSavedId(null);
      } else {
        const created = await api<{ id: string }>('/saved-listings', {
          token,
          body: { name: item.name.slice(0, 200), url: item.booking_url, category: savedCategory(item) },
        });
        setSavedId(created.id);
        setNotice('Saved. Find it under Saved by you.');
      }
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Could not save that.');
    }
  }

  function openMap() {
    if (!item) return;
    const next = putStash({ ...data, listings: [item, ...others.filter((l) => l.latitude != null && l.longitude != null)], listing: item });
    router.push({ pathname: '/discover/map', params: { id: next, selected: item.external_id } });
  }

  function ask() {
    if (!item) return;
    router.push({
      pathname: '/(tabs)/companion',
      params: plan ? { space: plan.space, about: item.name, itemId: plan.id } : { about: item.name, prompt: `Tell me about ${item.name}` },
    } as never);
  }

  function share() {
    if (!item) return;
    const link = item.booking_url ?? place?.google_maps_url ?? '';
    void Share.share({ message: [item.name, link].filter(Boolean).join('\n') }).catch(() => {});
  }

  // Spec 3.7: booked plans show Map · Ask Vyago; planned ones Attach booking · Book on {provider}; Discover results Decide · Add.
  const booked = !!plan?.bookingId;
  const redesign = REDESIGN_V1;
  const heroButtons = (
    <>
      <Pressable
        onPress={() => goBack()}
        style={[styles.back, { top: insets.top + 8 }, redesign && styles.heroButton]}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}>
        <SymbolView name="chevron.left" size={17} tintColor={redesign ? '#FFFFFF' : theme.ink} />
      </Pressable>
      {redesign ? (
        <View style={[styles.heroRight, { top: insets.top + 8 }]}>
          <PressableScale onPress={ask} style={[styles.heroButton, styles.heroAsk]} accessibilityRole="button" accessibilityLabel="Ask Vyago about this place">
            <SymbolView name="sparkles" size={18} tintColor={theme.coralInk} />
          </PressableScale>
          <PressableScale onPress={share} style={styles.heroButton} accessibilityRole="button" accessibilityLabel="Share">
            <SymbolView name="square.and.arrow.up" size={17} tintColor={'#FFFFFF'} />
          </PressableScale>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        {redesign && !images.length ? (
          <View style={styles.noPhotos}>
            {Array.from({ length: 14 }, (_, i) => (
              <View key={i} style={[styles.stripe, { left: i * 44 - 120 }]} />
            ))}
            <View style={styles.noPhotosInner}>
              <SymbolView name="photo" size={30} tintColor={theme.muted} />
              <Text style={styles.noPhotosText}>No photos yet</Text>
            </View>
            {heroButtons}
          </View>
        ) : (
          <PhotoCarousel images={images} height={redesign ? 300 : 320} radius={0} saved={!!savedId} onSave={item.booking_url ? () => void toggleSave() : undefined}>
            {heroButtons}
          </PhotoCarousel>
        )}

        <View style={styles.body}>
          <View style={{ gap: 6 }}>
            <View style={styles.titleRow}>
              <Text style={[styles.name, redesign && styles.nameV1]} numberOfLines={redesign ? 2 : undefined} accessibilityRole="header">
                {item.name}
              </Text>
              {mappable && !redesign ? (
                <PressableScale onPress={openMap} style={styles.mapIcon} accessibilityRole="button" accessibilityLabel="View on map" hitSlop={6}>
                  <SymbolView name="map" size={18} tintColor={theme.moss} />
                </PressableScale>
              ) : null}
            </View>
            <View style={styles.metaRow}>
              <Stars item={item} />
              {item.address ? (
                <Text style={styles.meta} numberOfLines={1}>
                  {shortAddress(item.address)}
                </Text>
              ) : null}
            </View>
            {data?.context ? <Muted>{data.context.dates}</Muted> : null}
          </View>

          {redesign && plan ? (
            <PlanActions
              token={token}
              plan={plan}
              onChange={(next) => setPlan({ ...plan, ...next })}
              pickOpen={attachOpen}
              onPickChange={setAttachOpen}
            />
          ) : null}

          {listingTags(item).length ? (
            <View style={styles.tags}>
              {listingTags(item).map((tag) => (
                <Tag key={tag.label} {...tag} />
              ))}
            </View>
          ) : null}

          {isPlace ? (
            <View style={{ gap: 6 }}>
              {stored ? (
                <Text
                  style={styles.credit}
                  onPress={stored.source_url ? () => void WebBrowser.openBrowserAsync(stored.source_url as string) : undefined}>
                  {photoCredit(stored) ?? 'Photo from Wikimedia Commons'}
                </Text>
              ) : place?.photos.length ? (
                <Text style={styles.credit}>{place.attribution}</Text>
              ) : null}
              {place?.google_maps_url ? (
                <Button
                  label={place.photos_total > images.length || !images.length ? 'See photos on Google' : 'Open on Google Maps'}
                  icon="photo.on.rectangle"
                  variant="secondary"
                  size="md"
                  onPress={() => void WebBrowser.openBrowserAsync(place.google_maps_url)}
                />
              ) : null}
            </View>
          ) : null}

          {!isHotel && item.description ? (
            <Text style={styles.description} numberOfLines={6}>
              {item.description}
            </Text>
          ) : null}
          {item.duration_minutes ? <Muted>Takes about {duration(item.duration_minutes)}</Muted> : null}

          {offers.length ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.section}>Room types</Text>
              {offers.map((offer, index) => (
                <View key={`${offer.name}-${index}`} style={styles.room}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.roomName}>{offer.name}</Text>
                    <View style={styles.tags}>
                      {offer.refundable === true ? <Tag label="Free cancellation" /> : null}
                      {offer.refundable === false ? <Tag label="Non-refundable" tone="coral" /> : null}
                      {offer.board ? <Tag label={offer.board} tone="outline" /> : null}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.roomPrice}>{money(Number(offer.amount), offer.currency ?? item.price_currency)}</Text>
                    {seen ? <Text style={styles.meta}>{seen}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {isHotel ? (
            <StayDetails
              detail={stay}
              loading={stayLoading}
              error={stayError}
              datesKnown={typeof query?.start_date === 'string' && typeof query?.end_date === 'string'}
              onRetry={() => setStayTry((n) => n + 1)}
            />
          ) : null}

          {mappable && !redesign ? (
            <View style={styles.links}>
              <Button label="View on map" icon="map" variant="secondary" size="md" onPress={openMap} />
            </View>
          ) : null}

          {redesign && booked ? null : <View style={styles.note}>
            <SymbolView name="info.circle" size={14} tintColor={theme.muted} />
            <Text style={styles.noteText}>
              {isHotel
                ? 'Live prices for your dates. The final price and terms are confirmed on the booking site.'
                : `Not verified as bookable. Prices from ${source}${seen ? `, ${seen}` : ''}. The provider shows the live price and terms.`}
            </Text>
          </View>}
        </View>
      </ScrollView>

      {redesign ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
          {booked ? (
            <>
              {mappable ? (
                <View style={{ flex: 1 }}>
                  <Button label="Map" icon="map" variant="secondary" size="md" width="full" onPress={openMap} />
                </View>
              ) : null}
              <View style={{ flex: 1.4 }}>
                <CoralButton label="Ask Vyago" onPress={ask} />
              </View>
            </>
          ) : plan ? (
            <>
              <View style={{ flex: 1 }}>
                <Button label="Attach booking" icon="paperclip" variant="secondary" size="md" width="full" onPress={() => setAttachOpen(true)} />
              </View>
              {bookUrl ? (
                <View style={{ flex: 1.2 }}>
                  <Button
                    label={isHotel && firstBook ? `Book on ${firstBook.provider} ↗` : `Book on ${source || 'provider'} ↗`}
                    size="md"
                    width="full"
                    onPress={() => void openOutside(bookUrl)}
                  />
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                {price ? <Text style={styles.footerPrice} numberOfLines={1}>{price}</Text> : null}
                <Button label="Decide" variant="secondary" size="md" width="full" onPress={() => openSuggest(item, data?.query ?? null)} />
              </View>
              <View style={{ flex: 1.3, gap: 4 }}>
                {bookUrl ? (
                  <PressableScale onPress={() => void openOutside(bookUrl)} accessibilityRole="link" style={styles.provider}>
                    <Text style={styles.providerText} numberOfLines={1}>{bookLabel}</Text>
                  </PressableScale>
                ) : null}
                <Button label="Add to itinerary" size="md" width="full" onPress={() => openSuggest(item, data?.query ?? null, 'itinerary')} />
              </View>
            </>
          )}
        </View>
      ) : (
      <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
        {plan?.bookingId && !price ? null : <View style={{ flex: plan ? undefined : 1 }}>
          {price ? <Text style={styles.footerPrice}>{price}</Text> : <Text style={styles.meta}>Price on the provider</Text>}
          {isHotel ? (
            stay?.nights ? <Text style={styles.meta}>total for {stay.nights} night{stay.nights === 1 ? '' : 's'}</Text> : null
          ) : source ? (
            <Text style={styles.meta}>from {source}</Text>
          ) : null}
        </View>}
        <View style={{ gap: 8, flex: plan ? 1 : undefined }}>
          {plan ? (
            <PlanActions token={token} plan={plan} onChange={(next) => setPlan({ ...plan, ...next })} />
          ) : (
            <>
              <Button label="Push to itinerary" size="md" onPress={() => openSuggest(item, data?.query ?? null, 'itinerary')} />
              <Button label="Make a decision" size="md" variant="secondary" onPress={() => openSuggest(item, data?.query ?? null)} />
            </>
          )}
          {bookUrl && !plan?.bookingId ? (
            <PressableScale onPress={() => void openOutside(bookUrl)} accessibilityRole="link" style={styles.provider}>
              <Text style={styles.providerText}>{bookLabel}</Text>
            </PressableScale>
          ) : null}
        </View>
      </View>
      )}
      {sheet}
      <FloatingToast message={notice} onHide={() => setNotice(null)} />
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.surface },
  back: { position: 'absolute', left: 14, width: 38, height: 38, borderRadius: 19, backgroundColor: theme.floating, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 20, gap: 16 },
  heroButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(15,26,24,0.62)', alignItems: 'center', justifyContent: 'center' },
  heroRight: { position: 'absolute', right: 14, flexDirection: 'row', gap: 8 },
  heroAsk: { backgroundColor: theme.coral },
  noPhotos: { height: 300, backgroundColor: theme.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  stripe: { position: 'absolute', top: -60, width: 18, height: 440, backgroundColor: theme.surface2, transform: [{ rotate: '30deg' }] },
  noPhotosInner: { alignItems: 'center', gap: 8 },
  noPhotosText: { color: theme.muted, fontSize: 14, fontWeight: '600' },
  nameV1: { fontSize: 24 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  name: { flex: 1, fontSize: 26, fontWeight: '800', color: theme.ink },
  mapIcon: {
    width: 40, height: 40, borderRadius: 20, marginTop: 1, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.mossSoft, borderWidth: 1, borderColor: theme.line,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meta: { color: theme.muted, fontSize: 13, flexShrink: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  credit: { color: theme.muted, fontSize: 12 },
  description: { color: theme.ink, fontSize: 15, lineHeight: 21 },
  section: { fontSize: 18, fontWeight: '800', color: theme.ink },
  room: { flexDirection: 'row', gap: 12, backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 14 },
  roomName: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  roomPrice: { color: theme.ink, fontSize: 16, fontWeight: '800' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: theme.surfaceMuted, borderRadius: 14, padding: 12 },
  noteText: { flex: 1, color: theme.muted, fontSize: 13, lineHeight: 18 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, backgroundColor: theme.card, borderTopWidth: 1, borderTopColor: theme.line },
  footerPrice: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  provider: { alignItems: 'center', paddingVertical: 4 },
  providerText: { color: theme.moss, fontWeight: '700', fontSize: 14 },
}));
