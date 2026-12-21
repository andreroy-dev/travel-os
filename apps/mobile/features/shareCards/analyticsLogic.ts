/**
 * Share card analytics rules (spec 16), kept in step with the API's allowlist
 * (apps/api/app/services/share_events.py). Values are names from short fixed lists only:
 * never titles, places, dates or image URLs. No React Native imports, so node tests can run them.
 */
import type { LinkObject } from './linkLogic';

export type ShareEvent =
  | 'share_screen_opened'
  | 'share_template_changed'
  | 'share_format_changed'
  | 'share_background_changed'
  | 'share_stats_changed'
  | 'share_photo_changed'
  | 'share_action';

export type EntryPoint = 'trip_menu' | 'trip_ended' | 'memories' | 'profile' | 'profile_wrapped' | 'other';

export type EventProps = Record<string, string | string[]>;

const OBJECTS: readonly LinkObject[] = ['trip', 'map', 'new_country', 'milestone', 'wrapped'];
export const ENTRY_POINTS: readonly EntryPoint[] = ['trip_menu', 'trip_ended', 'memories', 'profile', 'profile_wrapped', 'other'];
const TEMPLATES = [
  'ledger', 'routePoster', 'stopline', 'routeLine', 'countryFill', 'compassStamp', 'unlock', 'passportStamp', 'tally',
  'medal', 'ladder', 'headline', 'bigNumber', 'spotlight', 'chart',
] as const;
const FORMATS = ['9x16', '4x5', '1x1'] as const;
const BACKGROUNDS = ['photo', 'teal', 'night', 'paper', 'clear'] as const;
const STATS = ['days', 'countries', 'cities', 'distance', 'flights', 'nights'] as const;
const PHOTO_SOURCES = ['trip', 'library', 'colour'] as const;
const ACTIONS = ['share', 'sticker', 'instagram', 'save', 'link', 'save_all'] as const;

type Rule = readonly string[] | 'stats';

export const EVENT_RULES: Record<ShareEvent, Record<string, Rule>> = {
  share_screen_opened: { object: OBJECTS, entry_point: ENTRY_POINTS },
  share_template_changed: { object: OBJECTS, template: TEMPLATES },
  share_format_changed: { value: FORMATS },
  share_background_changed: { value: BACKGROUNDS },
  share_stats_changed: { stats_on: 'stats' },
  share_photo_changed: { source: PHOTO_SOURCES },
  share_action: { action: ACTIONS, object: OBJECTS, template: TEMPLATES, format: FORMATS, background: BACKGROUNDS },
};

/** The allowed properties of a known event; null for an unknown one. Anything off-list is dropped. */
export function cleanProps(event: string, props: Record<string, unknown> | null | undefined): EventProps | null {
  const rules = (EVENT_RULES as Record<string, Record<string, Rule>>)[event];
  if (!rules) return null;
  const given = props && typeof props === 'object' && !Array.isArray(props) ? props : {};
  const out: EventProps = {};
  for (const [name, rule] of Object.entries(rules)) {
    const value = given[name];
    if (rule === 'stats') {
      if (Array.isArray(value)) out[name] = [...new Set(value.filter((v): v is string => typeof v === 'string' && (STATS as readonly string[]).includes(v)))].sort();
    } else if (typeof value === 'string' && rule.includes(value)) {
      out[name] = value;
    }
  }
  return out;
}

/** The route's ?entry= value, or "other" for anything unexpected (deep links, old builds). */
export function entryPoint(raw: string | string[] | null | undefined): EntryPoint {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (ENTRY_POINTS as readonly string[]).includes(value ?? '') ? (value as EntryPoint) : 'other';
}

/** Stat names switched on, for share_stats_changed. */
export function statsOn(toggles: Record<string, boolean>): string[] {
  return Object.keys(toggles).filter((k) => toggles[k]).sort();
}

/** The API takes at most this many events per request. */
export const MAX_BATCH = 20;

/** Split queued events into request-sized batches, dropping anything past `cap` (a runaway loop). */
export function batches<T>(queue: readonly T[], size = MAX_BATCH, cap = 100): T[][] {
  const kept = queue.slice(0, cap);
  const out: T[][] = [];
  for (let i = 0; i < kept.length; i += size) out.push(kept.slice(i, i + size));
  return out;
}
