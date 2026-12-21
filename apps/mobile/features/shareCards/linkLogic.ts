/**
 * Public share link rules (spec 11.5, 11.6), pure so they can be tested with node --test:
 * the `meta` sent with the upload, the cache key, the share text and the Shared links labels.
 * No React Native imports.
 */
import type { Background, Format, ShareObject } from './types';

/** Object names the API uses. */
export type LinkObject = 'trip' | 'map' | 'new_country' | 'milestone' | 'wrapped';

export interface LinkMeta {
  object: LinkObject;
  refId: string;
  template: string;
  format: string;
  background: 'photo' | 'teal' | 'night' | 'paper' | 'clear';
  toggles: Record<string, unknown>;
}

export interface LinkConfig {
  object: ShareObject;
  /** Trip id for trip and map, country code for a new country, badge kind, or the Wrapped year. */
  refId: string;
  /** Template id as the app knows it, e.g. "trip.ledger" or "wrapped.bigNumber-card2". */
  template: string;
  format: Format;
  background: Background;
  toggles?: object | null;
}

export const TOAST_LINK_COPIED = 'Link copied';
export const TOAST_LINK_RATE_LIMITED = "You've made a lot of links. Try again in an hour.";
export const TOAST_LINK_STOPPED = 'Link stopped';
export const STOP_SHARING_TITLE = 'Stop sharing this card?';
export const STOP_SHARING_BODY = 'The link will stop working.';
export const SHARED_LINKS_EMPTY = 'No shared links yet. Links you share from a card appear here.';

const OBJECT_NAME: Record<ShareObject, LinkObject> = {
  trip: 'trip',
  map: 'map',
  newCountry: 'new_country',
  badge: 'milestone',
  wrapped: 'wrapped',
};

export function linkObject(object: ShareObject): LinkObject {
  return OBJECT_NAME[object];
}

/** The API takes short names ([A-Za-z0-9_-], up to 32): "trip.ledger" → "ledger". */
export function templateToken(templateId: string): string {
  const last = templateId.split('.').pop() ?? '';
  const clean = last.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return (clean || 'card').slice(0, 32);
}

export function backgroundToken(bg: Background): LinkMeta['background'] {
  return bg.kind === 'solid' ? bg.color : bg.kind;
}

/** Copy toggles with sorted keys so the same choices always give the same JSON. */
function sortedToggles(toggles: object | null | undefined): Record<string, unknown> {
  if (!toggles || typeof toggles !== 'object' || Array.isArray(toggles)) return {};
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(toggles).sort()) out[key] = (toggles as Record<string, unknown>)[key];
  return out;
}

export function buildLinkMeta(config: LinkConfig): LinkMeta {
  return {
    object: linkObject(config.object),
    refId: config.refId,
    template: templateToken(config.template),
    format: config.format,
    background: backgroundToken(config.background),
    toggles: sortedToggles(config.toggles),
  };
}

/**
 * Cache key for "this exact card". The server reuses one link per meta; `look` adds what changes
 * the image but not the meta (the chosen photo, dark ink), so a changed card is uploaded again.
 */
export function linkCacheKey(meta: LinkMeta, look = ''): string {
  return JSON.stringify([meta.object, meta.refId, meta.template, meta.format, meta.background, meta.toggles, look]);
}

/** JPEG for photo and colour backgrounds, PNG (with alpha) for clear. */
export function uploadFile(bg: Background): { name: string; type: 'image/jpeg' | 'image/png' } {
  return bg.kind === 'clear' ? { name: 'card.png', type: 'image/png' } : { name: 'card.jpg', type: 'image/jpeg' };
}

/** Text that goes with the image in the share sheet (spec 11.5). */
export function shareMessage(object: ShareObject, url: string): string {
  return object === 'trip' || object === 'map' ? `See my trip on Vyago: ${url}` : `See it on Vyago: ${url}`;
}

/** A specific toast for a failed link, or null to use the general export failure toast. */
export function linkErrorToast(status: number | undefined): string | null {
  return status === 429 ? TOAST_LINK_RATE_LIMITED : null;
}

const OBJECT_LABEL: Record<LinkObject, string> = {
  trip: 'Trip card',
  map: 'Map card',
  new_country: 'New country card',
  milestone: 'Badge card',
  wrapped: 'Travel Wrapped card',
};

export function linkObjectLabel(object: string): string {
  return OBJECT_LABEL[object as LinkObject] ?? 'Card';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Shared 3 Dec 2026" from an ISO time (UTC date), or "Shared" when it can't be read. */
export function sharedOn(iso: string | null | undefined): string {
  const when = iso ? new Date(iso) : null;
  if (!when || Number.isNaN(when.getTime())) return 'Shared';
  return `Shared ${when.getUTCDate()} ${MONTHS[when.getUTCMonth()]} ${when.getUTCFullYear()}`;
}

export function stopSharingLabel(title: string | null | undefined): string {
  return `Stop sharing ${title?.trim() || 'this card'}`;
}
