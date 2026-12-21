import { router } from 'expo-router';

import { ApiError } from '@/lib/api';
import type { PaidPlan } from '@/lib/plan';

/**
 * Every limit moment in the app leads to the one paywall (wireframe A) with a context line,
 * a preselected plan or Trip Pass and the place to come back to after a purchase.
 */
export type Trigger = 'ai_daily' | 'ai_monthly' | 'drafts' | 'trips' | 'storage' | 'video' | 'film' | 'after_trip' | 'plan';
export type PassTier = 'weekend' | 'week' | 'month';
export type Choice = { kind: 'plan'; plan: PaidPlan; yearly: boolean } | { kind: 'pass'; tier: PassTier };

export type PaywallParams = {
  trigger?: Trigger;
  trip?: string;
  tripName?: string;
  city?: string;
  tier?: PassTier;
  /** Preselect this plan (from Compare plans). */
  plan?: PaidPlan;
  bytes?: string;
  pending?: string;
  /** Where "Back to …" on the welcome screen goes; defaults to closing the paywall. */
  back?: string;
};

export const MB = 1024 ** 2;
export const GB = 1024 ** 3;
export const VIDEO_LIMITS = { free: 100 * MB, trip_pass: GB, keeper: 2 * GB, premium: 5 * GB };
export const PASS_TIERS: { tier: PassTier; label: string; storage: string; days: number; price: string }[] = [
  { tier: 'weekend', label: 'Weekend', storage: '8 GB', days: 10, price: '$3.99' },
  { tier: 'week', label: 'Week', storage: '18 GB', days: 21, price: '$7.99' },
  { tier: 'month', label: 'Month', storage: '30 GB', days: 45, price: '$12.99' },
];

/** The smallest pass that covers the days left of a trip. */
export function passTierFor(daysLeft: number | null | undefined): PassTier {
  if (daysLeft == null) return 'week';
  return PASS_TIERS.find((t) => t.days >= daysLeft)?.tier ?? 'month';
}

export const monthName = (offset = 1) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + offset, 1).toLocaleString(undefined, { month: 'long' });
};

export type PaywallContext = {
  chip: string;
  icon: 'sparkles' | 'list.bullet.rectangle' | 'suitcase' | 'photo.on.rectangle' | 'video' | 'film' | 'heart' | 'crown';
  headline: { keeper: string; premium: string };
  initial: Choice;
  /** Whether the Trip Pass section shows, and if it comes before the subscriptions. */
  passes: 'none' | 'first' | 'below';
  /** Plans that can't solve the moment are hidden (a 3 GB video only fits Premium). */
  plans: PaidPlan[];
};

const premiumYearly: Choice = { kind: 'plan', plan: 'premium', yearly: true };
const keeperYearly: Choice = { kind: 'plan', plan: 'keeper', yearly: true };

export function paywallContext(p: PaywallParams): PaywallContext {
  const trip = p.tripName || 'this trip';
  const tier = p.tier ?? 'week';
  const both: PaidPlan[] = ['keeper', 'premium'];
  const base = { keeper: 'Keep every trip the way it felt', premium: 'Plan every trip without counting' };
  switch (p.trigger) {
    case 'ai_daily':
      return { chip: "You've used today's 8 free messages", icon: 'sparkles', headline: { ...base, premium: 'Keep the conversation going' }, initial: premiumYearly, passes: 'none', plans: both };
    case 'ai_monthly':
      return { chip: "You've used this month's 40 free messages", icon: 'sparkles', headline: { ...base, premium: 'Keep the conversation going' }, initial: premiumYearly, passes: 'none', plans: both };
    case 'drafts':
      return { chip: "You've used this month's 3 free drafts", icon: 'list.bullet.rectangle', headline: { ...base, premium: 'Plan every trip without counting drafts' }, initial: premiumYearly, passes: 'none', plans: both };
    case 'trips':
      return { chip: 'You have 5 active trips', icon: 'suitcase', headline: { ...base, premium: 'Every trip, all at once' }, initial: premiumYearly, passes: 'none', plans: both };
    case 'storage':
      return { chip: `Make room for ${trip}'s photos`, icon: 'photo.on.rectangle', headline: { keeper: `Keep ${trip} the way it felt`, premium: `Room for all of ${trip}` }, initial: p.trip ? { kind: 'pass', tier } : keeperYearly, passes: p.trip ? 'first' : 'none', plans: both };
    case 'video': {
      const bytes = Number(p.bytes) || 0;
      const plans: PaidPlan[] = bytes > VIDEO_LIMITS.keeper ? ['premium'] : both;
      const pass = p.trip && bytes <= VIDEO_LIMITS.trip_pass;
      return {
        chip: `Share longer videos in ${trip}`,
        icon: 'video',
        headline: { keeper: 'Longer videos, full quality', premium: 'Longer videos, full quality' },
        initial: pass ? { kind: 'pass', tier } : bytes > VIDEO_LIMITS.keeper ? premiumYearly : keeperYearly,
        passes: pass ? 'first' : 'none',
        plans,
      };
    }
    case 'film':
      return { chip: `Unlock the full film of ${trip}`, icon: 'film', headline: { keeper: `Keep ${trip} the way it felt`, premium: `The whole of ${trip}, on film` }, initial: p.trip ? { kind: 'pass', tier } : keeperYearly, passes: p.trip ? 'first' : 'none', plans: both };
    case 'after_trip':
      return { chip: `Keep your ${p.city || trip} photos forever`, icon: 'heart', headline: { ...base, keeper: `Keep ${p.city || trip} forever` }, initial: keeperYearly, passes: p.trip ? 'below' : 'none', plans: both };
    default:
      return { chip: 'Choose the plan that fits', icon: 'crown', headline: base, initial: p.plan === 'keeper' ? keeperYearly : premiumYearly, passes: p.trip ? 'below' : 'none', plans: both };
  }
}

/** Open the paywall. Params are strings so they survive the route. */
export function openPaywall(params: PaywallParams) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string>;
  router.push({ pathname: '/premium', params: clean } as never);
}

/** The limit an API error stands for, or null when it isn't one. */
export type Limit = 'ai_daily' | 'ai_monthly' | 'ai_ceiling_day' | 'ai_ceiling_month' | 'draft_limit' | 'trip_limit' | 'storage_full' | 'video_too_large' | 'film_locked';

export function limitFromError(err: unknown): Limit | null {
  if (!(err instanceof ApiError) || !err.code) return null;
  switch (err.code) {
    case 'ai_ceiling':
      return /month/i.test(err.message) ? 'ai_ceiling_month' : 'ai_ceiling_day';
    case 'ai_daily':
    case 'ai_monthly':
    case 'draft_limit':
    case 'trip_limit':
    case 'storage_full':
    case 'video_too_large':
    case 'film_locked':
      return err.code;
    default:
      return null;
  }
}

/** Whole-percent saving of yearly over twelve months, or null when it's too small to mention. */
export function yearlySaving(monthly: number | null | undefined, yearly: number | null | undefined): number | null {
  if (!monthly || !yearly) return null;
  const pct = Math.floor((1 - yearly / (monthly * 12)) * 100);
  return pct >= 5 ? pct : null;
}

/** "$3.33" from a yearly price, in the store's currency. */
export function perMonth(yearly: number | null | undefined, currency: string | null | undefined): string | null {
  if (!yearly || !currency) return null;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Math.floor((yearly / 12) * 100) / 100);
  } catch {
    return null;
  }
}

export const formatBytes = (bytes: number) => (bytes >= GB ? `${Math.round((bytes / GB) * 10) / 10} GB` : `${Math.round(bytes / MB)} MB`);

/**
 * What to do once a purchase goes through (start the draft, resume uploads, reopen the new-trip
 * form). The origin sets it when it opens the paywall; the welcome screen runs it on the way back.
 */
let continuation: (() => void) | null = null;
export function openPaywallThen(params: PaywallParams, then: () => void) {
  continuation = then;
  openPaywall(params);
}
export function takeContinuation(): (() => void) | null {
  const fn = continuation;
  continuation = null;
  return fn;
}
export function dropContinuation() {
  continuation = null;
}

/** Compare plans → "Choose X": tells the paywall underneath which plan to select. */
type PlanListener = (plan: PaidPlan) => void;
const planListeners = new Set<PlanListener>();
export function onChoosePlan(fn: PlanListener) {
  planListeners.add(fn);
  return () => {
    planListeners.delete(fn);
  };
}
/** Returns true when an open paywall took the choice. */
export function choosePlan(plan: PaidPlan): boolean {
  planListeners.forEach((fn) => fn(plan));
  return planListeners.size > 0;
}
