/** Share screen (spec 11): template carousel, format and background, stats, privacy line, share row. Also Travel Wrapped (spec 11.2) when given a year. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { type ComponentRef, type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError, api } from '@/lib/api';
import { SHARE_CARDS } from '@/lib/flags';
import { useSession } from '@/lib/session';

import { cleanPhoto, exportCard, saveFile, shareFile } from '../capture';
import { loadOutlines } from '../geo/countries';
import { outlineCodes } from '../geo/countryShapes';
import { backgroundName, DEFAULT_TOGGLES, formatNumber, MAX_STATS, STAT_LABEL, STAT_ORDER, statAvailable, statValue, toggleStat, visibleStats } from '../logic';
import { linkErrorToast, shareMessage, TOAST_LINK_COPIED, type LinkConfig } from '../linkLogic';
import { createLinkCache, createShareLink, type ShareLinkResult } from '../links';
import { Scaled } from '../parts';
import {
  primaryAction, SHARE_ACTION_LABEL, shareRow, type ShareAction, stickerNeedsOffscreen, storyPayload,
  TOAST_EXPORT_FAILED, TOAST_NO_IMAGE_CLIPBOARD, TOAST_STICKER_COPIED,
} from '../shareActions';
import { copyPngToClipboard, instagramStoriesReady, META_APP_ID, shareImageWithMessage, shareToInstagramStories } from '../shareNative';
import { MAP_TEMPLATES, MILESTONE_TEMPLATES, NEW_COUNTRY_TEMPLATES, TRIP_TEMPLATES, WRAPPED_TEMPLATES } from '../templates/registry';
import type { WrappedCard } from '../templates/types';
import { themeFor, useCardFonts } from '../theme';
import { SIZES } from '../tokens';
import type { Background, BadgeKind, Format, ShareObject, MapCard, MapCardData, MilestoneData, NewCountryCard, NewCountryData, SolidColor, StatKey, StatToggleState, TripCardData, WrappedData } from '../types';
import { WRAPPED_CARDS, wrappedExportId } from '../wrapped';

const C = { bg: '#111716', surface: '#1A2120', surface2: '#222B29', text: '#E8EEEC', muted: '#A2B0AC', mint: '#8FD0C0', mintInk: '#0E2B25' };
const FORMATS: Format[] = ['9x16', '4x5', '1x1'];
const FORMAT_LABEL: Record<Format, string> = { '9x16': '9:16', '4x5': '4:5', '1x1': '1:1' };
const SWATCH: Record<SolidColor, string> = { teal: '#1D7463', night: '#0E3B35', paper: '#F5F2EA' };
type BgKind = 'photo' | 'colour' | 'clear';
type Busy = null | ShareAction;
const CLEAR: Background = { kind: 'clear' };
const ACTION_ICON: Record<ShareAction, string> = { share: '↑', sticker: '⧉', instagram: '◎', save: '↓', link: '🔗' };
/** How long Share waits for the public link before sharing the image without it. */
const LINK_WAIT_MS = 8000;
/**
 * What the card is about. The Map Sticker and New Country sit behind the same SHARE_CARDS flag as this screen;
 * New Country is only offered when this trip was the person's first visit to a country, and Badge only when a
 * milestone tier (countries, continents, days abroad) was crossed on this trip.
 */
type Obj = 'trip' | 'map' | 'newCountry' | 'badge' | 'wrapped';
const OBJECTS: { key: Obj; label: string }[] = [{ key: 'trip', label: 'Trip' }, { key: 'map', label: 'Map' }];
const NEW_COUNTRY_OBJECT: { key: Obj; label: string } = { key: 'newCountry', label: 'New country' };
const BADGE_OBJECT: { key: Obj; label: string } = { key: 'badge', label: 'Badge' };

/** One carousel page: a template bound to the loaded data. */
interface Slide {
  id: string;
  name: string;
  ok: boolean;
  note?: string;
  zone: Record<Format, number>;
  render: (bg: Background) => ReactElement;
}

function Seg<T extends string>({ items, value, onChange, label }: { items: { key: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable
            key={it.key}
            onPress={() => onChange(it.key)}
            style={[s.segItem, on && s.segOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${it.label}${on ? ', selected' : ''}`}
          >
            <Text style={[s.segText, on && { color: C.mintInk }]}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const nextFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/**
 * Pass `tripId` for a trip's cards, or `wrappedYear` for Travel Wrapped (a 4-card series per template,
 * picked with the Card 1–4 control; "Save all 4" exports the series one card after another).
 */
export function ShareScreen({ tripId = '', wrappedYear }: { tripId?: string; wrappedYear?: number }) {
  const wrappedMode = SHARE_CARDS && wrappedYear != null;
  const { token } = useSession();
  const fontsReady = useCardFonts();
  const { width: screenW } = useWindowDimensions();
  const [data, setData] = useState<TripCardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [object, setObject] = useState<Obj>(wrappedMode ? 'wrapped' : 'trip');
  const [wrappedData, setWrappedData] = useState<WrappedData | null>(null);
  const [wrappedError, setWrappedError] = useState<string | null>(null);
  const [card, setCard] = useState<WrappedCard>(0);
  const [mapData, setMapData] = useState<MapCard | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<string[]>([]);
  const [countryData, setCountryData] = useState<NewCountryCard | null>(null);
  const [countryError, setCountryError] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<BadgeKind[]>([]);
  const [badgeData, setBadgeData] = useState<MilestoneData | null>(null);
  const [badgeError, setBadgeError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [format, setFormat] = useState<Format>('9x16');
  const [bgKind, setBgKind] = useState<BgKind>('colour');
  const [color, setColor] = useState<SolidColor>('teal');
  const [photo, setPhoto] = useState<string | null>(null);
  const [darkInk, setDarkInk] = useState(false);
  const [toggles, setToggles] = useState<StatToggleState>(DEFAULT_TOGGLES);
  const [statsOpen, setStatsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastRetry, setToastRetry] = useState<ShareAction | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [igReady, setIgReady] = useState(false);
  // Copy sticker on a photo or colour card renders the Clear variant in a second off-screen host.
  const [stickerHost, setStickerHost] = useState(false);
  const stickerRef = useRef<ComponentRef<typeof View>>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  // Which object's saved choices have been read back, so switching doesn't overwrite them before they load.
  const restored = useRef<Obj | null>(null);
  // Public links made while this screen is open (spec 11.6). Not kept across opens, so a confirmed draft re-uploads.
  const [linkCache] = useState(createLinkCache);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  // Instagram Stories shows only with a Meta app id, on a phone, with Instagram installed.
  useEffect(() => {
    let live = true;
    instagramStoriesReady().then((ok) => live && setIgReady(ok)).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    if (!token || !tripId) return;
    api<TripCardData>(`/share-cards/trip/${tripId}`, { token }).then(setData).catch(() => setError('Could not load this trip.'));
  }, [token, tripId]);

  // Travel Wrapped: one DTO for the year (404 when there is nothing to show yet).
  useEffect(() => {
    if (!wrappedMode || !token) return;
    setWrappedError(null);
    api<WrappedData>(`/share-cards/wrapped/${wrappedYear}`, { token })
      .then(setWrappedData)
      .catch(() => setWrappedError(`No ${wrappedYear} Wrapped yet. It needs at least one confirmed trip that year.`));
  }, [wrappedMode, token, wrappedYear]);

  // The map DTO loads the first time Map is picked; country outlines follow from GET /geo/countries (cached).
  const mapFor = useRef<string | null>(null);
  useEffect(() => {
    if (!SHARE_CARDS || object !== 'map' || !token || mapFor.current === tripId) return;
    mapFor.current = tripId;
    setMapError(null);
    api<MapCardData>(`/share-cards/map/${tripId}`, { token })
      .then(async (dto) => {
        if (mapFor.current !== tripId) return;
        setMapData({ ...dto, outlines: [] });
        const outlines = await loadOutlines(dto.countries.map((c) => c.code), token).catch(() => []);
        if (mapFor.current === tripId && outlines.length) setMapData({ ...dto, outlines });
      })
      .catch(() => {
        if (mapFor.current !== tripId) return;
        mapFor.current = null;
        setMapError('Could not load the map for this trip.');
      });
  }, [object, token, tripId]);

  // Which countries this trip unlocked (first visits). Decides whether "New country" is offered at all.
  useEffect(() => {
    if (!SHARE_CARDS || !token || !tripId) return;
    setUnlocked([]);
    api<{ countryCodes: string[] }>(`/share-cards/trip/${tripId}/new-countries`, { token })
      .then((r) => setUnlocked(r.countryCodes))
      .catch(() => setUnlocked([]));
  }, [token, tripId]);

  // The New Country card loads when picked: the first country this trip unlocked, then outlines for its tiles.
  const countryFor = useRef<string | null>(null);
  useEffect(() => {
    const code = unlocked[0];
    if (!SHARE_CARDS || object !== 'newCountry' || !token || !code || countryFor.current === `${tripId}:${code}`) return;
    const key = `${tripId}:${code}`;
    countryFor.current = key;
    setCountryError(null);
    api<NewCountryData>(`/share-cards/new-country/${code}`, { token })
      .then(async (dto) => {
        if (countryFor.current !== key) return;
        setCountryData({ ...dto, outlines: [] });
        const outlines = await loadOutlines(outlineCodes(dto.visitedCodes, dto.countryCode), token).catch(() => []);
        if (countryFor.current === key && outlines.length) setCountryData({ ...dto, outlines });
      })
      .catch(() => {
        if (countryFor.current !== key) return;
        countryFor.current = null;
        setCountryError('Could not load the new country card.');
      });
  }, [object, token, tripId, unlocked]);

  // Which milestone tiers were crossed on this trip. Decides whether "Badge" is offered at all.
  useEffect(() => {
    if (!SHARE_CARDS || !token || !tripId) return;
    setMilestones([]);
    api<{ kinds: BadgeKind[] }>(`/share-cards/trip/${tripId}/milestones`, { token })
      .then((r) => setMilestones(r.kinds))
      .catch(() => setMilestones([]));
  }, [token, tripId]);

  // The badge card loads when picked: the first milestone this trip crossed.
  const badgeFor = useRef<string | null>(null);
  useEffect(() => {
    const kind = milestones[0];
    if (!SHARE_CARDS || object !== 'badge' || !token || !kind || badgeFor.current === `${tripId}:${kind}`) return;
    const key = `${tripId}:${kind}`;
    badgeFor.current = key;
    setBadgeError(null);
    api<MilestoneData>(`/share-cards/milestone/${kind}`, { token })
      .then((dto) => {
        if (badgeFor.current === key) setBadgeData(dto);
      })
      .catch(() => {
        if (badgeFor.current !== key) return;
        badgeFor.current = null;
        setBadgeError('Could not load the badge card.');
      });
  }, [object, token, tripId, milestones]);

  // Remember toggles per trip, and template, format and background per object.
  const togglesKey = `share:toggles:${tripId || 'wrapped'}`;
  useEffect(() => {
    restored.current = null;
    void AsyncStorage.multiGet([togglesKey, `share:last:${object}`]).then(([[, t], [, last]]) => {
      restored.current = object;
      if (t) setToggles({ ...DEFAULT_TOGGLES, ...JSON.parse(t) });
      if (last) {
        const v = JSON.parse(last) as { index?: number; format?: Format; bgKind?: BgKind; color?: SolidColor };
        if (v.format) setFormat(v.format);
        if (v.bgKind && v.bgKind !== 'photo') setBgKind(v.bgKind);
        if (v.color) setColor(v.color);
        setIndex(typeof v.index === 'number' ? v.index : 0);
      } else setIndex(0);
    });
  }, [togglesKey, object]);
  useEffect(() => {
    if (!tripId) return;
    void AsyncStorage.setItem(togglesKey, JSON.stringify(toggles));
  }, [toggles, togglesKey, tripId]);
  useEffect(() => {
    if (restored.current !== object) return;
    void AsyncStorage.setItem(`share:last:${object}`, JSON.stringify({ index, format, bgKind: bgKind === 'photo' ? 'colour' : bgKind, color }));
  }, [object, index, format, bgKind, color]);

  const background: Background = useMemo(() => {
    if (bgKind === 'photo' && photo) return { kind: 'photo', uri: photo };
    if (bgKind === 'clear') return { kind: 'clear' };
    return { kind: 'solid', color };
  }, [bgKind, photo, color]);

  const theme = themeFor(background, darkInk);
  const mapMode = SHARE_CARDS && object === 'map';
  const countryMode = SHARE_CARDS && object === 'newCountry';
  const badgeMode = SHARE_CARDS && object === 'badge';
  const slides: Slide[] = useMemo(() => {
    const common = { format, toggles };
    if (wrappedMode) {
      if (!wrappedData) return [];
      return WRAPPED_TEMPLATES.map((t) => ({
        id: t.id, name: t.name, zone: t.zone, ok: t.supports(wrappedData), note: t.unsupportedNote,
        render: (bg: Background) => t.render({ ...common, data: wrappedData, card, background: bg, theme: themeFor(bg, darkInk), zone: t.zone[format] }),
      }));
    }
    if (badgeMode) {
      if (!badgeData) return [];
      return MILESTONE_TEMPLATES.map((t) => ({
        id: t.id, name: t.name, zone: t.zone, ok: t.supports(badgeData), note: t.unsupportedNote,
        render: (bg: Background) => t.render({ ...common, data: badgeData, background: bg, theme: themeFor(bg, darkInk), zone: t.zone[format] }),
      }));
    }
    if (countryMode) {
      if (!countryData) return [];
      return NEW_COUNTRY_TEMPLATES.map((t) => ({
        id: t.id, name: t.name, zone: t.zone, ok: t.supports(countryData), note: t.unsupportedNote,
        render: (bg: Background) => t.render({ ...common, data: countryData, background: bg, theme: themeFor(bg, darkInk), zone: t.zone[format] }),
      }));
    }
    if (mapMode) {
      if (!mapData) return [];
      return MAP_TEMPLATES.map((t) => ({
        id: t.id, name: t.name, zone: t.zone, ok: t.supports(mapData), note: t.unsupportedNote,
        render: (bg: Background) => t.render({ ...common, data: mapData, background: bg, theme: themeFor(bg, darkInk), zone: t.zone[format] }),
      }));
    }
    if (!data) return [];
    return TRIP_TEMPLATES.map((t) => ({
      id: t.id, name: t.name, zone: t.zone, ok: t.supports(data), note: t.unsupportedNote,
      render: (bg: Background) => t.render({ ...common, data, background: bg, theme: themeFor(bg, darkInk), zone: t.zone[format] }),
    }));
  }, [wrappedMode, wrappedData, card, badgeMode, badgeData, countryMode, countryData, mapMode, mapData, data, format, toggles, darkInk]);
  const def = slides[Math.min(index, slides.length - 1)] as Slide | undefined;
  const { width: cardW, height: cardH } = SIZES[format];
  const pageW = screenW;
  const previewScale = Math.min(0.19 * (1920 / cardH) * (390 / 390), (screenW * 0.56) / cardW);

  const showToast = (msg: string, retry: ShareAction | null = null) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    setToastRetry(retry);
    toastTimer.current = setTimeout(() => {
      setToast(null);
      setToastRetry(null);
    }, retry ? 5000 : 2600);
  };

  const onSnap = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / pageW);
    if (next !== index) {
      setIndex(next);
      void Haptics.selectionAsync();
    }
  };

  const pickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    setPhoto(await cleanPhoto(a.uri, a.width, a.height));
    setBgKind('photo');
  };

  const exportFrom = (ref: typeof cardRef, bg: Background) => {
    if (!def) throw new Error('No template');
    return wrappedMode
      ? exportCard(ref, 'wrapped', wrappedExportId(def.id, card), format, bg)
      : exportCard(ref, badgeMode ? 'badge' : countryMode ? 'newCountry' : mapMode ? 'map' : 'trip', def.id, format, bg);
  };

  // Public link config for the card on screen. The server keeps one link per config and replaces its image.
  const linkConfig = (): LinkConfig | null => {
    if (!def) return null;
    const shareObject: ShareObject = wrappedMode ? 'wrapped' : object;
    const refId = wrappedMode
      ? String(wrappedYear)
      : object === 'badge'
        ? (badgeData?.kind ?? milestones[0] ?? '')
        : object === 'newCountry'
          ? (countryData?.countryCode ?? unlocked[0] ?? '')
          : tripId;
    if (!refId) return null;
    const template = wrappedMode ? wrappedExportId(def.id, card) : def.id;
    return { object: shareObject, refId, template, format, background, toggles };
  };
  // What changes the image without changing the config, so the cache re-uploads a changed card.
  const linkLook = () => [darkInk ? 'dark' : 'light', background.kind === 'photo' ? background.uri : '', data?.status ?? ''].join('|');

  /** Upload this card (already exported to `uri`) and get its link, or the cached one. */
  const makeLink = (config: LinkConfig, uri: string): Promise<ShareLinkResult> => {
    if (!token) return Promise.reject(new ApiError(401, 'Sign in again.'));
    return linkCache.getOrCreate(linkCache.key(config, linkLook()), () => createShareLink({ ...config, imageUri: uri, token }));
  };

  // Share (spec 11.5): the image plus "See my trip on Vyago: {url}". The link never blocks sharing:
  // offline, rate limited or slow, the image goes alone.
  const shareCard = async (uri: string) => {
    const png = background.kind === 'clear';
    const config = SHARE_CARDS ? linkConfig() : null;
    if (config) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LINK_WAIT_MS);
      });
      const link = await Promise.race([makeLink(config, uri).catch(() => null), timeout]);
      clearTimeout(timer);
      if (link && (await shareImageWithMessage(uri, png, shareMessage(config.object, link.url)))) return;
    }
    await shareFile(uri, png);
  };

  // Copy link (spec 11.5): create or reuse the public link and copy it.
  const copyLink = async () => {
    const config = linkConfig();
    if (!config) throw new Error('Nothing to link');
    let link = linkCache.get(linkCache.key(config, linkLook()));
    if (!link) {
      const uri = await exportFrom(cardRef, background);
      link = await makeLink(config, uri);
    }
    await Clipboard.setStringAsync(link.url);
    showToast(TOAST_LINK_COPIED);
  };

  // Copy sticker (spec 11.5): always the Clear variant as a transparent PNG on the clipboard.
  const copySticker = async () => {
    let uri: string;
    if (stickerNeedsOffscreen(background)) {
      setStickerHost(true);
      try {
        await nextFrames();
        await nextFrames();
        uri = await exportFrom(stickerRef, CLEAR);
      } finally {
        setStickerHost(false);
      }
    } else {
      uri = await exportFrom(cardRef, CLEAR);
    }
    if (await copyPngToClipboard(uri)) {
      showToast(TOAST_STICKER_COPIED);
      return;
    }
    showToast(TOAST_NO_IMAGE_CLIPBOARD);
    await shareFile(uri, true);
  };

  const run = async (action: ShareAction) => {
    if ((!data && !wrappedMode) || !def || busy) return;
    setBusy(action);
    try {
      // Two frames so fonts, the photo and the map are drawn before capture.
      await nextFrames();
      if (action === 'sticker') {
        await copySticker();
        return;
      }
      if (action === 'link') {
        await copyLink();
        return;
      }
      const uri = await exportFrom(cardRef, background);
      if (action === 'share') await shareCard(uri);
      else if (action === 'instagram') await shareToInstagramStories(storyPayload(background, uri, META_APP_ID));
      else if (await saveFile(uri)) showToast('Saved to Photos');
      else showToast('Allow photo access in Settings to save cards.');
    } catch (err) {
      const linkToast = err instanceof ApiError ? linkErrorToast(err.status) : null;
      if (linkToast) showToast(linkToast);
      else showToast(TOAST_EXPORT_FAILED, action);
    } finally {
      setBusy(null);
    }
  };

  // Wrapped: save the 4 cards of the current template in order, re-drawing the off-screen card for each.
  const saveAll = async () => {
    if (!wrappedMode || !def || busy) return;
    const start = card;
    setBusy('save');
    try {
      let saved = 0;
      for (const c of WRAPPED_CARDS) {
        setCard(c);
        await nextFrames();
        await nextFrames();
        const uri = await exportCard(cardRef, 'wrapped', wrappedExportId(def.id, c), format, background);
        if (!(await saveFile(uri))) {
          showToast('Allow photo access in Settings to save cards.');
          return;
        }
        saved += 1;
      }
      showToast(`Saved ${saved} cards to Photos`);
    } catch {
      showToast("Couldn't make the images. Try again.");
    } finally {
      setCard(start);
      setBusy(null);
    }
  };

  const flip = (key: StatKey) => {
    if (!data) return;
    const next = toggleStat(data, toggles, key);
    if (!next) {
      setHint(`${MAX_STATS} of ${MAX_STATS} stats shown. Turn one off to add another.`);
      return;
    }
    setHint(null);
    setToggles(next);
  };

  if (error) {
    return (
      <SafeAreaView style={[s.root, s.center]}>
        <Text style={s.muted}>{error}</Text>
      </SafeAreaView>
    );
  }
  if ((!data && !wrappedMode) || !fontsReady || !def) {
    const objectError = wrappedMode ? wrappedError : mapMode ? mapError : countryMode ? countryError : badgeMode ? badgeError : null;
    if (objectError) {
      return (
        <SafeAreaView style={[s.root, s.center]}>
          <Text style={[s.muted, { textAlign: 'center', paddingHorizontal: 24 }]}>{objectError}</Text>
          <Pressable onPress={() => (wrappedMode ? router.back() : setObject('trip'))} accessibilityRole="button" style={s.textBtn}>
            <Text style={[s.text, { color: C.mint }]}>{wrappedMode ? 'Close' : 'Back to trip cards'}</Text>
          </Pressable>
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={[s.root, s.center]}>
        <ActivityIndicator color={C.mint} />
      </SafeAreaView>
    );
  }

  const tripStats = !wrappedMode && !mapMode && !countryMode && !badgeMode;
  const available = data ? STAT_ORDER.filter((k) => statAvailable(data, k)).length : 0;
  const shown = data ? visibleStats(data, toggles).length : 0;
  const fewStats = tripStats && !!data && data.cities <= 1;
  const actions = shareRow({ platform: Platform.OS, appId: META_APP_ID, instagramReady: igReady }).filter((a) => a !== 'link' || SHARE_CARDS);
  const primary = primaryAction(background, actions);
  const objects = [...OBJECTS, ...(unlocked.length ? [NEW_COUNTRY_OBJECT] : []), ...(milestones.length ? [BADGE_OBJECT] : [])];

  return (
    <SafeAreaView style={s.root} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={s.header}>
        <Pressable onPress={() => router.back()} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={s.closeX}>✕</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.h1}>{wrappedMode ? 'Share Wrapped' : badgeMode ? 'Share badge' : countryMode ? 'Share new country' : mapMode ? 'Share map' : 'Share trip'}</Text>
          <Text style={s.muted} numberOfLines={1}>{wrappedMode ? `Your ${wrappedYear} in travel` : data?.title}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {SHARE_CARDS && !wrappedMode ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
            <Seg label="Card" items={objects} value={object} onChange={(o: Obj) => { setStatsOpen(false); setIndex(0); setObject(o); }} />
          </View>
        ) : null}
        {data?.status === 'draft' && !wrappedMode ? (
          <View style={s.note}>
            <Text style={s.noteText}>
              <Text style={s.bold}>Imported, not confirmed yet. </Text>Cards show a small &quot;Draft&quot; tag until you confirm the dates.
            </Text>
          </View>
        ) : null}
        {fewStats ? (
          <View style={s.note}>
            <Text style={s.noteText}>
              <Text style={s.bold}>Short trip, fewer stats. </Text>We hide counts of 1 and anything that&apos;s zero. Add a photo to make it yours.
            </Text>
          </View>
        ) : null}

        {/* Carousel */}
        <ScrollView
          key={object}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onSnap}
          contentOffset={{ x: index * pageW, y: 0 }}
          accessibilityLabel={`Template, ${def.name}, ${index + 1} of ${slides.length}, swipe left or right for more`}
        >
          {slides.map((t, i) => {
            const ok = t.ok;
            return (
              <View key={t.id} style={{ width: pageW, alignItems: 'center', paddingVertical: 12 }}>
                <View style={[s.cardShadow, { opacity: ok ? 1 : 0.4, transform: reduceMotion || i === index ? [] : [{ scale: 0.8 }] }]}>
                  <Scaled format={format} scale={previewScale}>{t.render(background)}</Scaled>
                </View>
                {!ok ? <Text style={[s.muted, { marginTop: 8 }]}>{t.note}</Text> : null}
              </View>
            );
          })}
        </ScrollView>
        <Text style={s.templateName}>{def.name}</Text>
        <View style={s.dots}>
          {slides.map((t, i) => (
            <View key={t.id} style={[s.dot, i === index && s.dotOn]} />
          ))}
          <Text style={[s.muted, { marginLeft: 8 }]}>{`${index + 1} of ${slides.length}`}</Text>
        </View>

        {/* Controls */}
        <View style={s.controls}>
          {wrappedMode ? (
            <Seg
              label="Wrapped card"
              items={WRAPPED_CARDS.map((c) => ({ key: String(c), label: `Card ${c + 1}` }))}
              value={String(card)}
              onChange={(v: string) => setCard(Number(v) as WrappedCard)}
            />
          ) : null}
          <Seg label="Format" items={FORMATS.map((f) => ({ key: f, label: FORMAT_LABEL[f] }))} value={format} onChange={setFormat} />
          <Seg
            label="Background"
            items={[{ key: 'photo', label: 'Photo' }, { key: 'colour', label: 'Colour' }, { key: 'clear', label: 'Clear' }]}
            value={bgKind}
            onChange={(k: BgKind) => (k === 'photo' && !photo ? void pickPhoto() : setBgKind(k))}
          />
          {bgKind === 'colour' ? (
            <View style={s.swatches}>
              {(Object.keys(SWATCH) as SolidColor[]).map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[s.swatch, { backgroundColor: SWATCH[c] }, color === c && s.swatchOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: color === c }}
                  accessibilityLabel={`${c}${color === c ? ', selected' : ''}`}
                />
              ))}
            </View>
          ) : null}
          {bgKind === 'clear' ? (
            <View style={s.row}>
              <Text style={s.text}>Dark ink</Text>
              <Switch value={darkInk} onValueChange={setDarkInk} accessibilityLabel="Dark ink" />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable style={s.tile} onPress={() => void pickPhoto()} accessibilityRole="button" accessibilityLabel="Photo, change">
              <Text style={s.text}>Photo</Text>
              <Text style={s.muted}>{photo ? 'Change' : 'Choose'}</Text>
            </Pressable>
            {tripStats ? (
              <Pressable style={s.tile} onPress={() => setStatsOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={`Stats, ${shown} of ${available} shown`}>
                <Text style={s.text}>Stats</Text>
                <Text style={s.muted}>{`${shown} of ${available} shown`}</Text>
              </Pressable>
            ) : null}
          </View>

          {statsOpen && tripStats && data ? (
            <View style={s.sheet}>
              {STAT_ORDER.map((k) => {
                const ok = statAvailable(data, k);
                const v = k === 'distance' ? `${formatNumber(statValue(data, k))} km` : formatNumber(statValue(data, k));
                return (
                  <View key={k} style={s.row}>
                    <Text style={[s.text, !ok && s.muted]}>{`${STAT_LABEL[k]}  ${ok ? v : '(not on this trip)'}`}</Text>
                    <Switch
                      value={ok && toggles[k]}
                      disabled={!ok}
                      onValueChange={() => flip(k)}
                      accessibilityLabel={`${STAT_LABEL[k]}, ${v}, ${toggles[k] ? 'on' : 'off'}`}
                    />
                  </View>
                );
              })}
              {(['routeStrip', 'dates'] as const).map((k) => (
                <View key={k} style={s.row}>
                  <Text style={s.text}>{k === 'routeStrip' ? 'Route strip' : 'Dates'}</Text>
                  <Switch value={toggles[k]} onValueChange={(v) => setToggles({ ...toggles, [k]: v })} accessibilityLabel={k === 'routeStrip' ? 'Route strip' : 'Dates'} />
                </View>
              ))}
              {hint ? <Text style={[s.muted, { marginTop: 6 }]}>{hint}</Text> : null}
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 16, marginTop: 8 }}>
                <Pressable onPress={() => { setToggles(DEFAULT_TOGGLES); setHint(null); }} accessibilityRole="button" style={s.textBtn}>
                  <Text style={s.muted}>Reset</Text>
                </Pressable>
                <Pressable onPress={() => setStatsOpen(false)} accessibilityRole="button" style={s.textBtn}>
                  <Text style={[s.text, { color: C.mint }]}>Done</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Privacy line */}
          <Pressable onPress={() => setPrivacyOpen((v) => !v)} style={s.privacy} accessibilityRole="button" accessibilityLabel="Country and city only. No hotels, addresses or exact places. What's on a card">
            <Text style={s.noteText}>
              🛡 <Text style={s.bold}>Country and city only.</Text> No hotels, addresses or exact places.
            </Text>
          </Pressable>
          {privacyOpen ? (
            <View style={s.sheet}>
              <Text style={s.text}>What&apos;s on a card</Text>
              <Text style={s.muted}>
                Your trip title, the dates, counts of days, nights, countries, cities and flights, the total distance, and the names of the cities and countries.
                Maps show city centres only. Never hotels, addresses, flight numbers, booking references or where a photo was taken.
              </Text>
            </View>
          ) : null}
        </View>

        {/* Share row */}
        <View style={s.shareRow}>
          {actions.map((key) => {
            const filled = key === primary;
            return (
              <Pressable
                key={key}
                onPress={() => void run(key)}
                disabled={busy !== null}
                style={[s.action, { opacity: busy && busy !== key ? 0.4 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={SHARE_ACTION_LABEL[key]}
                accessibilityState={{ disabled: busy !== null, busy: busy === key }}
              >
                <View style={[s.circle, filled && { backgroundColor: C.mint }]}>
                  {busy === key ? <ActivityIndicator color={filled ? C.mintInk : C.text} /> : <Text style={[s.icon, filled && { color: C.mintInk }]}>{ACTION_ICON[key]}</Text>}
                </View>
                <Text style={[s.muted, { marginTop: 6, textAlign: 'center' }]}>{SHARE_ACTION_LABEL[key]}</Text>
              </Pressable>
            );
          })}
          {wrappedMode ? (
            <Pressable
              onPress={() => void saveAll()}
              disabled={busy !== null}
              style={[s.action, { opacity: busy ? 0.4 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel="Save all 4 cards to Photos"
            >
              <View style={s.circle}>
                <Text style={s.icon}>⇊</Text>
              </View>
              <Text style={[s.muted, { marginTop: 6, textAlign: 'center' }]}>Save all 4</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {toast ? (
        <View style={s.toast} accessibilityLiveRegion="polite">
          <Text style={[s.text, { flexShrink: 1 }]}>{toast}</Text>
          {toast.startsWith('Allow photo') ? (
            <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button">
              <Text style={[s.text, { color: C.mint, marginLeft: 12 }]}>Open Settings</Text>
            </Pressable>
          ) : null}
          {toastRetry ? (
            <Pressable
              onPress={() => {
                const retry = toastRetry;
                setToast(null);
                setToastRetry(null);
                void run(retry);
              }}
              accessibilityRole="button"
              style={s.textBtn}
            >
              <Text style={[s.text, { color: C.mint, marginLeft: 12 }]}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* The real-size card that gets captured, kept off screen. */}
      <View style={s.offscreen} pointerEvents="none">
        <View ref={cardRef} collapsable={false} style={{ width: cardW, height: cardH, backgroundColor: background.kind === 'clear' ? 'transparent' : undefined }}>
          {def.render(background)}
        </View>
        {stickerHost ? (
          <View ref={stickerRef} collapsable={false} style={{ width: cardW, height: cardH, backgroundColor: 'transparent' }}>
            {def.render(CLEAR)}
          </View>
        ) : null}
      </View>
      {/* background name kept for analytics when it lands (spec 16) */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`bg-${backgroundName(background)}`} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  closeX: { color: C.text, fontSize: 20 },
  h1: { color: C.text, fontSize: 18, fontWeight: '700' },
  text: { color: C.text, fontSize: 15 },
  muted: { color: C.muted, fontSize: 13 },
  bold: { fontWeight: '700', color: C.text },
  note: { marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: C.surface },
  noteText: { color: C.muted, fontSize: 13, lineHeight: 18 },
  cardShadow: { borderRadius: 12, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  templateName: { color: C.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 6, gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.surface2 },
  dotOn: { backgroundColor: C.mint },
  controls: { paddingHorizontal: 16, marginTop: 16, gap: 12 },
  seg: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 12, padding: 3 },
  segItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  segOn: { backgroundColor: C.mint },
  segText: { color: C.text, fontSize: 14, fontWeight: '600' },
  swatches: { flexDirection: 'row', gap: 12 },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: C.surface2 },
  swatchOn: { borderColor: C.mint, borderWidth: 3 },
  tile: { flex: 1, minHeight: 56, padding: 12, borderRadius: 12, backgroundColor: C.surface, justifyContent: 'center' },
  sheet: { padding: 12, borderRadius: 12, backgroundColor: C.surface, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  textBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  privacy: { minHeight: 44, justifyContent: 'center' },
  shareRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 20, paddingHorizontal: 8 },
  circle: { width: 50, height: 50, borderRadius: 25, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  icon: { color: C.text, fontSize: 22, fontWeight: '700' },
  action: { alignItems: 'center', width: 68 },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 32, flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, backgroundColor: C.surface2 },
  offscreen: { position: 'absolute', left: -10000, top: 0, opacity: 1 },
});
