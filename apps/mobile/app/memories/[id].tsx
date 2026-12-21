import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTrip } from '@/components/itinerary/useTrip';
import { Appear, PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { TripVideo } from '@/components/VideoPlayer';
import { Button, Empty, ErrorNote, Field, Muted, Screen, theme } from '@/components/ui';
import { SHARE_CARDS } from '@/lib/flags';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay, weekday } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import { BLOCKED_MESSAGE } from '@/lib/galleryAccess';
import { assetUris, galleryAccess, galleryPermission, syncWindow } from '@/lib/photoSync';
import { type GalleryAsset, type ShareProgress, photoSource, saveToPhone, sharePhotos, tripGalleryAssets } from '@/lib/photoShare';
import { useSession } from '@/lib/session';
import { AfterTripCard, StorageBar, StorageFullSheet, VideoTooLargeSheet } from '@/components/paywall/moments';
import { openPaywall } from '@/lib/paywall';
import { loadPlan, type PlanInfo } from '@/lib/plan';
import { photosByCity } from '@/lib/tripPhase';
import type { TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Photo = {
  id: string;
  asset_key: string;
  filename: string;
  taken_on: string | null;
  latitude: number | null;
  longitude: number | null;
  place_label: string | null;
  caption: string | null;
  album: string | null;
  has_file?: boolean;
  content_type?: string | null;
  file_size?: number;
  uploaded_by?: string | null;
  mine?: boolean;
};
type Storage = { used_bytes: number; limit_bytes: number; remaining_bytes: number };
type Member = { role: string; is_you: boolean };
type Note = { id: string; on_date: string; body: string };
type Bundle = { photos: Photo[]; notes: Note[]; located: Photo[] };

const legacyFilesKey = 'memory-files';

const isVideo = (photo: { content_type?: string | null }) => Boolean(photo.content_type?.startsWith('video/'));

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function mb(bytes: number) {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(0.1, bytes / 1024 ** 2).toFixed(1)} MB`;
}

function group(photos: Photo[], by: 'place' | 'day') {
  const map = new Map<string, Photo[]>();
  for (const photo of photos) {
    const key = by === 'place' ? photo.place_label || 'Place not recorded' : photo.taken_on || 'Date not recorded';
    map.set(key, [...(map.get(key) ?? []), photo]);
  }
  const entries = [...map.entries()];
  if (by === 'day') entries.sort(([a], [b]) => a.localeCompare(b));
  else entries.sort(([, a], [, b]) => b.length - a.length);
  return entries;
}

export default function MemoriesScreen() {
  useScheme();
  const { id, city } = useLocalSearchParams<{ id: string; city?: string }>();
  const { token } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const trip = useTrip(String(id), token);
  /** What was on the itinerary each day, to caption that day's photos. */
  const plansOn = useMemo(() => {
    const days = new Map<string, string[]>();
    for (const item of trip.items) {
      if (!item.starts_on || item.stay_id) continue;
      days.set(item.starts_on, [...(days.get(item.starts_on) ?? []), item.title]);
    }
    return new Map([...days].map(([day, titles]) => [day, titles.slice(0, 3).join(', ') + (titles.length > 3 ? ` and ${titles.length - 3} more` : '')]));
  }, [trip.items]);
  const [space, setSpace] = useState<TravelSpace | null>(null);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [uris, setUris] = useState<Record<string, string>>({});
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [view, setView] = useState<'place' | 'day'>('day');
  const [cityPick, setCityPick] = useState<string | null>(city ?? null);
  const [open, setOpen] = useState<Photo | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [storage, setStorage] = useState<Storage | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [picking, setPicking] = useState<GalleryAsset[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<ShareProgress | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noting, setNoting] = useState(false);
  // Limit moments: storage filled mid-share (D4, with the photos still waiting) or a video over the plan's size (D5).
  const [full, setFull] = useState<{ shared: number; total: number; waiting: GalleryAsset[] } | null>(null);
  const [bigVideo, setBigVideo] = useState<number | null>(null);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [afterDismissed, setAfterDismissed] = useState(true);

  /** The storage meter on its own, so a failing trip request can never leave it stale. */
  const refreshStorage = useCallback(async () => {
    if (!token) return;
    const usage = await api<Storage>('/memories/storage', { token }).catch(() => null);
    if (usage) setStorage(usage);
  }, [token]);

  const load = useCallback(async () => {
    if (!token || !id) return;
    const [trip, next, gallery, legacy, members, usage] = await Promise.all([
      api<TravelSpace>(`/travel-spaces/${id}`, { token }),
      api<Bundle>(`/memories?travel_space_id=${id}`, { token }),
      assetUris(),
      AsyncStorage.getItem(legacyFilesKey).catch(() => null),
      api<Member[]>(`/travel-spaces/${id}/members`, { token }).catch(() => [] as Member[]),
      api<Storage>('/memories/storage', { token }).catch(() => null),
    ]);
    setIsOwner(members.find((m) => m.is_you)?.role === 'owner');
    loadPlan(token).then(setPlan).catch(() => undefined);
    AsyncStorage.getItem(`after-trip:${id}`).then((v) => setAfterDismissed(v === '1')).catch(() => undefined);
    if (usage) setStorage(usage);
    // Older photos were copied into the app; keep showing them by their saved id.
    const copied = legacy ? (JSON.parse(legacy) as Record<string, string>) : {};
    setSpace(trip);
    setBundle(next);
    setUris({ ...gallery, ...Object.fromEntries(next.photos.filter((p) => copied[p.id]).map((p) => [p.asset_key, copied[p.id]])) });
    setAllowed(await galleryPermission(false));
    return trip;
  }, [id, token]);

  useFocusEffect(
    useCallback(() => {
      load().catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load photos.'));
    }, [load]),
  );

  // E: two days after the trip ends, on Free, with photos shared: offer to keep them (once, dismissible).
  const endedDays = space?.end_date ? (Date.now() - new Date(`${space.end_date}T00:00:00`).getTime()) / 86_400_000 : -1;
  const showAfterTrip = plan?.plan === 'free' && !afterDismissed && endedDays >= 2 && (bundle?.photos.length ?? 0) > 0;

  async function startShare(mode: 'all' | 'choose') {
    setShareOpen(false);
    setError(null);
    setNotice(null);
    if (!space) {
      // The trip has not loaded (a request failed): never swallow the tap, retry and say so.
      setError('Still loading this trip. Pull down to retry, then tap Share photos again.');
      load().catch(() => undefined);
      return;
    }
    try {
      const assets = await tripGalleryAssets(space, true, mode === 'choose');
      if (assets === 'needs_permission') {
        setAllowed(false);
        const blocked = (await galleryAccess(false)) !== 'granted';
        setError(BLOCKED_MESSAGE);
        if (blocked) {
          Alert.alert('Allow photo access', BLOCKED_MESSAGE, [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => void Linking.openSettings() },
          ]);
        }
        return;
      }
      if (assets === 'outside_trip') {
        setNotice('Add trip dates first. Photos from the day before the trip onward can be shared.');
        return;
      }
      setAllowed(true);
      if (assets.length === 0) {
        setNotice(mode === 'choose' ? 'No photos found on this phone.' : 'No photos on this phone from the trip dates.');
        return;
      }
      if (mode === 'choose') {
        setChosen(new Set());
        setPicking(assets);
      } else {
        await upload(assets);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not read your gallery.');
    }
  }

  async function upload(assets: GalleryAsset[]) {
    if (!token || !id) return;
    setPicking(null);
    setProgress({ done: 0, total: assets.length, skipped: 0, failed: 0 });
    try {
      const result = await sharePhotos(token, id, assets, setProgress);
      success();
      const parts = [`Shared ${result.done} ${result.done === 1 ? 'photo' : 'photos'} at full quality.`];
      if (result.skipped) parts.push(`${result.skipped} already shared.`);
      if (result.failed) parts.push(`${result.failed} could not be shared.`);
      if (result.stopped === 'quota') parts.push('Your photo storage is full; the rest are waiting on your phone.');
      if (result.stopped === 'offline') parts.push('The connection dropped, so the rest are still on your phone. Share again to finish.');
      setNotice(parts.join(' '));
      if (result.stopped === 'quota') {
        const handled = result.done + result.skipped + result.failed;
        setFull({ shared: result.done + result.skipped, total: result.total, waiting: assets.slice(handled) });
      } else if (result.tooLarge != null) {
        setBigVideo(result.tooLarge);
      }
      await load().catch(() => undefined);
      await refreshStorage();
    } catch (err) {
      await refreshStorage();
      setError(err instanceof ApiError ? err.message : 'Sharing stopped. Try again.');
    } finally {
      setProgress(null);
    }
  }

  async function saveSome(list: Photo[]) {
    if (!token || list.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveToPhone(token, list.map((p) => ({ id: p.id, filename: p.filename })));
      if (result.saved) success();
      setNotice(
        `Saved ${result.saved} ${result.saved === 1 ? 'photo' : 'photos'} to your phone, identical to the original.` +
          (result.failed ? ` ${result.failed} could not be saved.` : ''),
      );
      setSelecting(false);
      setPicked(new Set());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save to your phone.');
    } finally {
      setSaving(false);
    }
  }

  async function addNote() {
    if (!token || !id || !note.trim()) return;
    try {
      await api('/memories/notes', { token, body: { travel_space_id: id, on_date: today(), body: note.trim() } });
      setNote('');
      setNoting(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that note.');
    }
  }

  async function removePhoto(photo: Photo) {
    if (!token) return;
    const ok = await confirmAction('Remove from this trip?', 'It is removed for everyone on the trip. The photo stays in your own gallery.', 'Remove');
    if (!ok) return;
    try {
      await api(`/memories/photos/${photo.id}`, { method: 'DELETE', token });
      setOpen(null);
      await load().catch(() => undefined);
      await refreshStorage();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove that photo.');
    }
  }

  const photos = bundle?.photos ?? [];
  const cityOn = (date: string | null) => (date ? trip.cityByDate.get(date)?.city || null : null);
  const cities = photosByCity(photos, cityOn);
  // A city from a link that has no photos falls back to everything.
  const cityShown = cities.some((c) => c.city === cityPick) ? cityPick : null;
  const shown = cityShown ? photos.filter((p) => cityOn(p.taken_on) === cityShown) : photos;
  const groups = group(shown, view);
  const placeCount = new Set(photos.map((p) => p.place_label).filter(Boolean)).size;
  const window = space ? syncWindow(space) : null;

  return (
    <Screen onRefresh={() => void load()} refreshing={syncing}>
      <Text style={styles.heading}>Memories</Text>
      <Muted>Share the photos you choose with everyone on the trip. Originals are kept exactly as taken, so anyone can save them at full quality.</Muted>

      <View style={styles.stats}>
        {[
          [String(photos.length), 'Photos'],
          [String(placeCount), 'Places'],
          [String(new Set(photos.map((p) => p.taken_on).filter(Boolean)).size), 'Days'],
          [String(bundle?.notes.length ?? 0), 'Notes'],
        ].map(([value, label]) => (
          <View key={label} style={styles.stat}>
            <Text style={styles.statValue}>{value}</Text>
            <Text style={styles.statLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <Button label="Share photos" onPress={() => setShareOpen(true)} busy={progress !== null} />
      {photos.length > 0 ? <Button label="Moments and film" tone="quiet" onPress={() => router.push(`/memories/story/${id}` as never)} /> : null}
      {SHARE_CARDS ? <Button label="Make a share card" tone="quiet" onPress={() => router.push(`/share-card/${id}?entry=memories` as never)} /> : null}
      {progress ? (
        <View style={styles.progress}>
          <ActivityIndicator />
          <Muted>{`Sharing ${progress.done + progress.skipped + progress.failed} of ${progress.total}…`}</Muted>
        </View>
      ) : null}
      {storage ? <StorageBar used={storage.used_bytes} limit={storage.limit_bytes} onPress={() => router.push('/plan' as never)} /> : null}
      {showAfterTrip ? (
        <AfterTripCard
          city={space?.destination_name ?? space?.title ?? 'trip'}
          onSee={() => openPaywall({ trigger: 'after_trip', trip: id, tripName: space?.title, city: space?.destination_name ?? undefined })}
          onDismiss={() => {
            setAfterDismissed(true);
            void AsyncStorage.setItem(`after-trip:${id}`, '1');
          }}
        />
      ) : null}
      {notice ? <Muted>{notice}</Muted> : null}
      <ErrorNote message={error} />

      {cities.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cities}>
          {[{ city: null, count: photos.length }, ...cities].map((item) => {
            const on = item.city === cityShown;
            return (
              <PressableScale
                key={item.city ?? 'all'}
                onPress={() => {
                  tap();
                  setCityPick(item.city);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${item.city ?? 'All'}, ${item.count} photos`}
                style={[styles.city, on && styles.cityOn]}>
                <Text style={[styles.cityText, on && { color: theme.mintInk }]}>{item.city ?? 'All'}</Text>
                <Text style={[styles.cityText, { fontWeight: '500', color: on ? theme.mintInk : theme.muted }]}>{item.count}</Text>
              </PressableScale>
            );
          })}
        </ScrollView>
      ) : null}
      {photos.length > 0 ? (
        <View style={styles.segment}>
          {(['place', 'day'] as const).map((value) => (
            <PressableScale
              key={value}
              onPress={() => {
                tap();
                setView(value);
              }}
              style={[styles.segmentItem, view === value && styles.segmentOn]}>
              <Text style={[styles.segmentLabel, view === value && styles.segmentLabelOn]}>{value === 'place' ? 'By place' : 'By day'}</Text>
            </PressableScale>
          ))}
        </View>
      ) : window ? (
        <Empty icon="photo.on.rectangle" title="No memories yet" body="Share photos from this trip and they gather here, by day." />
      ) : null}

      {photos.some((p) => p.has_file) ? (
        <View style={styles.saveRow}>
          <Button
            label={selecting ? 'Cancel' : 'Select'}
            tone="quiet"
            onPress={() => {
              setSelecting(!selecting);
              setPicked(new Set());
            }}
          />
          {selecting ? (
            <Button
              label={picked.size ? `Save ${picked.size} to phone` : 'Save all to phone'}
              busy={saving}
              onPress={() => void saveSome(picked.size ? photos.filter((p) => picked.has(p.id)) : shown.filter((p) => p.has_file))}
            />
          ) : null}
        </View>
      ) : null}

      {groups.map(([key, items], index) => (
        <Appear key={key} index={index}>
          <View style={styles.group}>
            <View style={styles.groupHead}>
              <Text style={[styles.title, { flexShrink: 1 }]}>
                {view === 'day' && /^\d{4}-/.test(key) ? [`${weekday(key)} · ${prettyDay(key)}`, cityOn(key)].filter(Boolean).join(' · ') : key}
              </Text>
              <Muted>{items.length}</Muted>
            </View>
            {view === 'day' && plansOn.get(key) ? <Muted>{plansOn.get(key)}</Muted> : null}
            <View style={styles.grid}>
              {items.map((photo) => (
                <Pressable
                  key={photo.id}
                  onPress={() => {
                    if (!selecting) return setOpen(photo);
                    if (!photo.has_file) return;
                    const next = new Set(picked);
                    if (next.has(photo.id)) next.delete(photo.id);
                    else next.add(photo.id);
                    setPicked(next);
                  }}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={photo.caption || photo.place_label || (isVideo(photo) ? 'Video' : 'Photo')}
                  style={styles.memory}>
                  {photo.has_file && token ? (
                    <Image source={photoSource(token, photo.id, 'thumb')} style={styles.thumb} contentFit="cover" recyclingKey={photo.id} transition={150} />
                  ) : uris[photo.asset_key] ? (
                    <Image source={{ uri: uris[photo.asset_key] }} style={styles.thumb} contentFit="cover" recyclingKey={photo.id} transition={150} />
                  ) : (
                    <View style={[styles.thumb, styles.missing]}>
                      <Text style={styles.missingText}>Not shared yet</Text>
                    </View>
                  )}
                  {isVideo(photo) ? <View style={styles.playBadge}><Text style={styles.playBadgeText}>▶</Text></View> : null}
                  {selecting && picked.has(photo.id) ? <View style={styles.tick}><Text style={styles.tickText}>✓</Text></View> : null}
                </Pressable>
              ))}
            </View>
            {view === 'day' ? (
              <Muted>{[...new Set(items.map((p) => p.place_label).filter(Boolean))].join(' · ') || 'Places not recorded'}</Muted>
            ) : null}
            {view === 'day' && items.some((p) => p.has_file) ? (
              <PressableScale
                onPress={() => router.push(`/memories/story/${id}` as never)}
                accessibilityRole="button"
                accessibilityLabel={`Make a highlight from ${/^\d{4}-/.test(key) ? prettyDay(key) : 'these photos'}`}
                style={styles.highlight}>
                <Text style={styles.highlightText}>✦ Make a highlight</Text>
              </PressableScale>
            ) : null}
          </View>
        </Appear>
      ))}

      {photos.some((p) => p.latitude != null) ? (
        <PressableScale onPress={() => router.push(`/map?space=${id}&mode=all`)} style={styles.mapLink}>
          <Text style={styles.title}>See them on the map</Text>
          <Muted>Every photo with a location, pinned where you took it.</Muted>
        </PressableScale>
      ) : null}

      <Text style={styles.title}>Journal</Text>
      {(bundle?.notes ?? []).map((item) => (
        <View key={item.id} style={styles.note}>
          <Muted>{prettyDay(item.on_date)}</Muted>
          <Text style={styles.body}>{item.body}</Text>
        </View>
      ))}
      <Button label="Write today’s note" tone="quiet" onPress={() => setNoting(true)} />

      <Sheet visible={noting} title="Today’s note" onClose={() => setNoting(false)}>
        <Field label="What happened" value={note} onChangeText={setNote} placeholder="A few lines" multiline />
        <Button label="Save note" onPress={addNote} />
      </Sheet>

      <Sheet visible={shareOpen} title="Share photos" onClose={() => setShareOpen(false)}>
        <Muted>Only photos you pick or confirm are shared. Private ones stay on your phone.</Muted>
        <Button label="Share everything from the trip dates" onPress={() => void startShare('all')} />
        <Button label="Choose photos" tone="quiet" onPress={() => void startShare('choose')} />
      </Sheet>

      <Modal visible={picking !== null} animationType="slide" onRequestClose={() => setPicking(null)}>
        <View style={[styles.picker, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.viewerTop}>
            <Pressable onPress={() => setPicking(null)} hitSlop={12}>
              <Text style={styles.pickerLink}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => setChosen(chosen.size === (picking?.length ?? 0) ? new Set() : new Set((picking ?? []).map((a) => a.id)))}
              hitSlop={12}>
              <Text style={styles.pickerLink}>{chosen.size === (picking?.length ?? 0) ? 'Clear' : 'Select all'}</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.grid}>
            {(picking ?? []).map((asset) => (
              <Pressable
                key={asset.id}
                style={styles.cell}
                onPress={() => {
                  const next = new Set(chosen);
                  if (next.has(asset.id)) next.delete(asset.id);
                  else next.add(asset.id);
                  setChosen(next);
                }}>
                <Image source={{ uri: asset.uri }} style={styles.thumb} contentFit="cover" recyclingKey={asset.id} />
                {asset.isVideo ? <View style={styles.playBadge}><Text style={styles.playBadgeText}>▶</Text></View> : null}
                {chosen.has(asset.id) ? <View style={styles.tick}><Text style={styles.tickText}>✓</Text></View> : null}
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ paddingHorizontal: 20 }}>
            <Button
              label={chosen.size ? `Share ${chosen.size} ${chosen.size === 1 ? 'photo' : 'photos'}` : 'Pick photos to share'}
              onPress={() => (picking && chosen.size ? void upload(picking.filter((a) => chosen.has(a.id))) : undefined)}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={open !== null} animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={[styles.viewer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.viewerTop}>
            <Pressable onPress={() => setOpen(null)} hitSlop={12}>
              <Text style={styles.viewerClose}>Done</Text>
            </Pressable>
            {open && (open.mine || isOwner) ? (
              <Pressable onPress={() => void removePhoto(open)} hitSlop={12}>
                <Text style={styles.viewerRemove}>Remove from trip</Text>
              </Pressable>
            ) : null}
          </View>
          {open && open.has_file && token && isVideo(open) ? (
            <TripVideo key={open.id} token={token} photoId={open.id} />
          ) : open && open.has_file && token ? (
            <Image source={photoSource(token, open.id, 'original')} placeholder={photoSource(token, open.id, 'thumb')} style={styles.full} contentFit="contain" transition={150} />
          ) : open && uris[open.asset_key] ? (
            <Image source={{ uri: uris[open.asset_key] }} style={styles.full} contentFit="contain" transition={150} />
          ) : (
            <View style={styles.full} />
          )}
          {open ? (
            <View style={{ gap: 2, paddingHorizontal: 20 }}>
              <Text style={styles.viewerTitle}>{open.place_label ?? 'Place not recorded'}</Text>
              <Text style={styles.viewerMeta}>
                {[open.taken_on ? `${weekday(open.taken_on)} ${prettyDay(open.taken_on)}` : 'Date not recorded', open.uploaded_by ? `shared by ${open.mine ? 'you' : open.uploaded_by}` : null, open.file_size ? mb(open.file_size) : null].filter(Boolean).join(' · ')}
              </Text>
              {open.has_file ? (
                <Button label={saving ? 'Saving…' : 'Save to my phone'} busy={saving} onPress={() => void saveSome([open])} />
              ) : null}
            </View>
          ) : null}
        </View>
      </Modal>
      {full && space ? (
        <StorageFullSheet
          visible
          onClose={() => setFull(null)}
          trip={id}
          tripName={space.title}
          shared={full.shared}
          total={full.total}
          used={storage?.used_bytes ?? 0}
          limit={storage?.limit_bytes ?? 0}
          daysLeft={space.end_date ? Math.max(1, Math.ceil((new Date(`${space.end_date}T23:59:59`).getTime() - Date.now()) / 86_400_000)) : null}
          onRetry={() => void upload(full.waiting)}
        />
      ) : null}
      {bigVideo != null && space ? (
        <VideoTooLargeSheet
          visible
          onClose={() => setBigVideo(null)}
          trip={id}
          tripName={space.title}
          bytes={bigVideo}
          onPickShorter={() => void startShare('choose')}
        />
      ) : null}
    </Screen>
  );
}

const styles = createStyles(() => ({
  heading: { fontSize: 32, fontWeight: '800', color: theme.ink, letterSpacing: -0.5 },
  title: { fontSize: 17, fontWeight: '700', color: theme.ink },
  body: { color: theme.ink, fontSize: 16, lineHeight: 22 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: theme.card, borderRadius: 16, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: theme.line },
  statValue: { color: theme.ink, fontSize: 20, fontWeight: '800' },
  statLabel: { color: theme.muted, fontSize: 12, fontWeight: '700' },
  permission: { backgroundColor: theme.mossSoft, borderRadius: 20, padding: 16, gap: 8 },
  segment: { flexDirection: 'row', backgroundColor: theme.segmentTrack, borderRadius: 14, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center' },
  segmentOn: { backgroundColor: theme.card },
  segmentLabel: { color: theme.muted, fontWeight: '600' },
  segmentLabelOn: { color: theme.ink },
  group: { gap: 8 },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 },
  cell: { width: '33.333%', padding: 2 },
  memory: { width: '25%', padding: 2 },
  cities: { gap: 8 },
  city: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, borderRadius: 20, paddingHorizontal: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  cityOn: { backgroundColor: theme.mint, borderColor: theme.mint },
  cityText: { color: theme.ink, fontSize: 14, fontWeight: '700' },
  highlight: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  highlightText: { color: theme.clayDeep, fontSize: 14, fontWeight: '700' },
  thumb: { width: '100%', aspectRatio: 1, borderRadius: 10, backgroundColor: theme.mossSoft },
  missing: { alignItems: 'center', justifyContent: 'center' },
  missingText: { color: theme.muted, fontSize: 12, textAlign: 'center' },
  mapLink: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 4, borderWidth: 1, borderColor: theme.line },
  note: { backgroundColor: theme.card, borderRadius: 16, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.line },
  progress: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  saveRow: { flexDirection: 'row', gap: 8 },
  playBadge: { position: 'absolute', left: 8, bottom: 8, minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  playBadgeText: { color: theme.viewerText, fontSize: 11 },
  tick: { position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center' },
  tickText: { color: theme.onAccent, fontWeight: '800', fontSize: 13 },
  picker: { flex: 1, backgroundColor: theme.paper, gap: 12 },
  pickerLink: { color: theme.ink, fontWeight: '700', fontSize: 16 },
  viewer: { flex: 1, backgroundColor: theme.viewer, gap: 12 },
  viewerTop: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20 },
  viewerClose: { color: theme.viewerText, fontWeight: '700', fontSize: 16 },
  viewerRemove: { color: theme.viewerDanger, fontWeight: '600', fontSize: 15 },
  full: { flex: 1, width: '100%' },
  viewerTitle: { color: theme.viewerText, fontSize: 18, fontWeight: '700' },
  viewerMeta: { color: theme.viewerMeta },
}));
