/**
 * Pure rules for milestone badges (spec 5.3, 6.5): tier targets, progress and badge copy.
 * No React Native imports, so node tests can run them.
 */
import type { BadgeKind, MilestoneData, Tier } from './types';

export const TIERS: Tier[] = ['bronze', 'silver', 'gold'];

/** Inclusive targets per tier. Continents count the home continent, so 2 is the first new one. */
export const TIER_TARGETS: Record<BadgeKind, [number, number, number]> = {
  countries: [10, 25, 50],
  daysAbroad: [100, 250, 500],
  continents: [2, 4, 6],
};

/** The words under the number on the badge. */
export const BADGE_LABEL: Record<BadgeKind, string> = { countries: 'COUNTRIES', daysAbroad: 'DAYS ABROAD', continents: 'CONTINENTS' };

/** Lower-case words for titles: "25 countries", "500 days abroad". */
export function kindWords(kind: BadgeKind, value: number): string {
  if (kind === 'countries') return value === 1 ? 'country' : 'countries';
  if (kind === 'continents') return value === 1 ? 'continent' : 'continents';
  return value === 1 ? 'day abroad' : 'days abroad';
}

export function tierProgress(kind: BadgeKind, value: number): { tier: Tier | null; tiersEarned: Tier[]; nextTarget: number | null } {
  const targets = TIER_TARGETS[kind];
  const tiersEarned = TIERS.filter((_, i) => value >= targets[i]);
  return {
    tier: tiersEarned.length ? tiersEarned[tiersEarned.length - 1] : null,
    tiersEarned,
    nextTarget: tiersEarned.length < targets.length ? targets[tiersEarned.length] : null,
  };
}

export function tierName(tier: Tier): string {
  return tier[0].toUpperCase() + tier.slice(1);
}

/** The tier after this one, or null after gold. */
export function nextTier(tier: Tier): Tier | null {
  const i = TIERS.indexOf(tier);
  return i < TIERS.length - 1 ? TIERS[i + 1] : null;
}

/** Badge centre number size in the 100-unit viewBox: 23 for one digit, 21 for two, 17 for three or more. */
export function badgeNumberSize(value: number): number {
  const n = String(Math.max(0, Math.round(value))).length;
  if (n <= 1) return 23;
  if (n === 2) return 21;
  return n === 3 ? 17 : 14;
}

/** Fraction of the way from the current tier's target to the next one (Medal progress bar), 0..1. */
export function progressToNext(data: Pick<MilestoneData, 'kind' | 'value' | 'nextTarget' | 'tiersEarned'>): number {
  if (data.nextTarget == null) return 1;
  const from = TIER_TARGETS[data.kind][Math.max(0, data.tiersEarned.length - 1)];
  const span = data.nextTarget - from;
  return span <= 0 ? 1 : Math.min(1, Math.max(0, (data.value - from) / span));
}

/** "Silver · unlocked in Japan, April 2026". */
export function unlockedLine(data: Pick<MilestoneData, 'tier' | 'earnedPlace' | 'earnedMonth'>): string {
  const where = [data.earnedPlace, data.earnedMonth].filter(Boolean).join(', ');
  return where ? `${tierName(data.tier)} · unlocked in ${where}` : tierName(data.tier);
}

/** "25 more for Gold", or "Highest tier" after gold. */
export function toGoLine(data: Pick<MilestoneData, 'tier' | 'value' | 'nextTarget'>): string {
  const next = nextTier(data.tier);
  if (data.nextTarget == null || !next) return 'Highest tier';
  return `${Math.max(0, data.nextTarget - data.value)} more for ${tierName(next)}`;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** Numbers up to ten as words, otherwise digits. */
export function spelled(n: number): string {
  return n >= 0 && n <= 10 ? WORDS[n] : String(n);
}

/** Ladder title: "Asia makes it four continents", "Japan makes it 25 countries", "500 days abroad". */
export function ladderTitle(data: Pick<MilestoneData, 'kind' | 'value' | 'earnedPlace'>): string {
  const n = data.kind === 'continents' ? spelled(data.value) : String(data.value);
  const words = `${n} ${kindWords(data.kind, data.value)}`;
  if (data.kind === 'daysAbroad' || !data.earnedPlace) return words[0].toUpperCase() + words.slice(1);
  return `${data.earnedPlace} makes it ${words}`;
}

/** Ladder footer: "Two to go: Gold at 6 continents", or "Every tier earned". */
export function ladderFooter(data: Pick<MilestoneData, 'kind' | 'tier' | 'value' | 'nextTarget'>): string {
  const next = nextTier(data.tier);
  if (data.nextTarget == null || !next) return 'Every tier earned';
  const left = Math.max(0, data.nextTarget - data.value);
  const lead = spelled(left);
  return `${lead[0].toUpperCase()}${lead.slice(1)} to go: ${tierName(next)} at ${data.nextTarget} ${kindWords(data.kind, data.nextTarget)}`;
}

/** Share link and accessibility label: "25 countries · Silver" (spec 16). */
export function shareLabel(data: Pick<MilestoneData, 'kind' | 'value' | 'tier'>): string {
  return `${data.value} ${kindWords(data.kind, data.value)} · ${tierName(data.tier)}`;
}

/** Headline number size: base per format, stepping down for four digits or more. */
export function headlineNumberSize(value: number, base: number): number {
  return String(Math.round(value)).length >= 4 ? Math.round(base * 0.75) : base;
}

// ---------- badge metals ----------

export interface Metal {
  light: string;
  mid: string;
  ink: string;
}

export const METALS: Record<Tier, Metal> = {
  bronze: { light: '#D49563', mid: '#9A5B2E', ink: '#5A3014' },
  silver: { light: '#E3E8EA', mid: '#A3AEB2', ink: '#4E5A5E' },
  gold: { light: '#F6D37A', mid: '#C8972F', ink: '#6B4A0E' },
};

/** Luminance greyscale of a hex colour (react-native-svg has no CSS filter, so locked badges use this). */
export function greyscale(hex: string): string {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  const p = y.toString(16).padStart(2, '0').toUpperCase();
  return `#${p}${p}${p}`;
}

export function metalFor(tier: Tier, locked = false): Metal {
  const m = METALS[tier];
  return locked ? { light: greyscale(m.light), mid: greyscale(m.mid), ink: greyscale(m.ink) } : m;
}

/** The target of the highest tier earned (the number that unlocked it). */
export function crossedTarget(data: Pick<MilestoneData, 'kind' | 'tiersEarned'>): number {
  return TIER_TARGETS[data.kind][Math.max(0, data.tiersEarned.length - 1)];
}

/** Headline meta, two lines: "Gold · April 2026" and "Day 500 was in Kyoto." */
export function headlineMeta(data: MilestoneData): [string, string] {
  const first = [tierName(data.tier), data.earnedMonth].filter(Boolean).join(' · ');
  const n = crossedTarget(data);
  if (!data.earnedPlace) return [first, ''];
  if (data.kind === 'daysAbroad') return [first, `Day ${n} was in ${data.earnedPlace}.`];
  if (data.kind === 'countries') return [first, `Country ${n} was ${data.earnedPlace}.`];
  return [first, `${data.earnedPlace} made it ${spelled(n)}.`];
}

/** Ladder steps: earlier earned tiers, the new tier, then the next tier locked at its target. */
export function ladderSteps(data: Pick<MilestoneData, 'kind' | 'tier' | 'value'>): { tier: Tier; value: number; state: 'earned' | 'new' | 'locked'; label: string }[] {
  const targets = TIER_TARGETS[data.kind];
  const i = TIERS.indexOf(data.tier);
  const steps: { tier: Tier; value: number; state: 'earned' | 'new' | 'locked'; label: string }[] = [];
  for (let k = 0; k < i; k++) steps.push({ tier: TIERS[k], value: targets[k], state: 'earned', label: `${tierName(TIERS[k])} · ${targets[k]}` });
  steps.push({ tier: data.tier, value: data.value, state: 'new', label: `${tierName(data.tier)} · ${data.value} · New` });
  if (i + 1 < TIERS.length) steps.push({ tier: TIERS[i + 1], value: targets[i + 1], state: 'locked', label: `${tierName(TIERS[i + 1])} · ${targets[i + 1]}` });
  return steps;
}
