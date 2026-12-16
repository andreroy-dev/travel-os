/** Design tokens (UI/UX plan 3.1). Import from '@/components/ui'; this file exists so motion and sheet code can use them without an import cycle. */

export type Scheme = 'light' | 'dark';

/**
 * Colour roles (Vyago redesign v1, design spec 0.2). Every older role name maps onto a spec token so
 * screens that have not been restyled still pick up the new palette. The spec names (bg, surface2,
 * mint, mintInk, mossFill, clayBg, coralInk, dangerBg, header, line2 ...) are added alongside.
 * Rules: status is never colour alone, and there is no white text on coral.
 */
const light = {
  /** Spec tokens. */
  bg: '#F6F5EF',
  surface2: '#EEF0EA',
  surface3: '#E4E8E1',
  line2: '#D3D7CD',
  text: '#17241F',
  mint: '#1D7463',
  mintInk: '#FFFFFF',
  /** The spec's "moss": a soft mint fill (confirmed labels, receipts). */
  mossFill: '#DCEFE8',
  clayBg: '#F8E7DC',
  coralInk: '#2A140C',
  dangerBg: '#FDE8E2',
  header: '#DCEBE5',
  /** Older role names, mapped onto the spec. */
  paper: '#F6F5EF',
  card: '#FFFFFF',
  /** Card and sheet surfaces; use instead of a literal white. */
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0EA',
  /** Sheets, popovers and menus: the highest surface. */
  elevated: '#F6F5EF',
  ink: '#17241F',
  muted: '#566560',
  faint: '#7B8883',
  line: '#E2E4DC',
  /** Borders of controls (outlined chips, radios), a step stronger than a divider. */
  outline: '#D3D7CD',
  /** Coral: the AI accent and fills that carry coralInk text. */
  clay: '#F0A088',
  /** Clay text: planned labels, "Sort out", warnings. */
  clayDeep: '#9A4A24',
  /** Primary accent (spec mint). */
  moss: '#1D7463',
  mossDeep: '#155A4D',
  mossSoft: '#DCEFE8',
  danger: '#B3341C',
  coralSoft: '#F8E7DC',
  /** Border of a coral-soft control. */
  coralLine: '#EFC8B2',
  /** Money owed to you, and money you owe. */
  positive: '#1D7463',
  positiveSoft: '#DCEFE8',
  negative: '#B3341C',
  negativeSoft: '#FDE8E2',
  warning: '#9A4A24',
  warningSoft: '#F8E7DC',
  /** Text and icons on a filled primary control. */
  onAccent: '#FFFFFF',
  /** Large brand surfaces (expense hero, plan card) and the text on them. */
  hero: '#1D7463',
  heroDeep: '#155A4D',
  onHero: '#FFFFFF',
  onHeroMuted: '#B9DDD3',
  /** Secondary text on a hero that needs more contrast than onHeroMuted. */
  onHeroSoft: '#DCEFE8',
  /** The filled part of a progress bar on a hero. */
  heroFill: '#FFFFFF',
  heroTrack: 'rgba(255,255,255,0.25)',
  /** Hero cards drawn on the page (plan, trip header, flight hero, next-up ticket). */
  heroStrong: '#155A4D',
  /** Translucent fills on a hero: icon buttons, pills and the stats strip. */
  heroGlass: 'rgba(255,255,255,0.16)',
  heroGlassSoft: 'rgba(255,255,255,0.1)',
  /** Tab bar, sheets, and floating chips over the map. */
  tabBar: '#FFFFFF',
  sheet: '#F6F5EF',
  floating: 'rgba(255,255,255,0.96)',
  /** Text and icons on a coral fill (FAB, Ask Vyago). Never white. */
  onClay: '#2A140C',
  /** The sweep across a loading skeleton. */
  shimmer: 'rgba(255,255,255,0.75)',
  /** Placeholder text in search fields. */
  placeholder: '#7B8883',
  placeholderWarm: '#7B8883',
  /** An unfilled step of a progress bar. */
  trackOff: '#E4E8E1',
  /** The muted segmented-control track. */
  segmentTrack: '#EEF0EA',
  /** Destructive text on the full-screen dark viewers (photo and document), which stay dark in both schemes. */
  viewerDanger: '#FF9A85',
  /** Full-screen photo and document viewers stay dark in both schemes. */
  viewer: '#111716',
  viewerText: '#E8EEEC',
  viewerMeta: '#A2B0AC',
  scrim: 'rgba(20,30,27,0.38)',
  shadow: '#14211C',
  /** Wireframe K1 names for the same colours. */
  teal: '#1D7463',
  coral: '#F0A088',
  cream: '#F6F5EF',
  forest: '#17241F',
  sage: '#90B9A5',
};

export type Palette = { [K in keyof typeof light]: string };

const dark: Palette = {
  bg: '#111716',
  surface2: '#222B29',
  surface3: '#2B3533',
  line2: '#36423F',
  text: '#E8EEEC',
  mint: '#8FD0C0',
  mintInk: '#0E2B25',
  mossFill: '#1D3A34',
  clayBg: '#3A2A22',
  coralInk: '#2A140C',
  dangerBg: '#3D221D',
  header: '#24403B',
  paper: '#111716',
  card: '#1A2120',
  surface: '#1A2120',
  surfaceMuted: '#222B29',
  elevated: '#2B3533',
  ink: '#E8EEEC',
  muted: '#A2B0AC',
  faint: '#76857F',
  line: '#2A3432',
  outline: '#36423F',
  clay: '#F0A088',
  clayDeep: '#E8A27C',
  moss: '#8FD0C0',
  mossDeep: '#8FD0C0',
  mossSoft: '#1D3A34',
  danger: '#FF9A85',
  coralSoft: '#3A2A22',
  coralLine: '#5A3A2C',
  positive: '#8FD0C0',
  positiveSoft: '#1D3A34',
  negative: '#FF9A85',
  negativeSoft: '#3D221D',
  warning: '#E8A27C',
  warningSoft: '#3A2A22',
  onAccent: '#0E2B25',
  hero: '#24403B',
  heroDeep: '#1D3A34',
  onHero: '#E8EEEC',
  onHeroMuted: '#A9CFC2',
  onHeroSoft: '#CFE3DC',
  heroFill: '#E8EEEC',
  heroTrack: 'rgba(232,238,236,0.18)',
  heroStrong: '#24403B',
  heroGlass: 'rgba(232,238,236,0.12)',
  heroGlassSoft: 'rgba(232,238,236,0.08)',
  tabBar: '#1A2120',
  sheet: '#222B29',
  floating: 'rgba(34,43,41,0.96)',
  onClay: '#2A140C',
  shimmer: 'rgba(232,238,236,0.06)',
  placeholder: '#76857F',
  placeholderWarm: '#76857F',
  trackOff: '#2A3432',
  segmentTrack: '#222B29',
  viewerDanger: '#FF9A85',
  /** Full-screen photo and document viewers stay dark in both schemes. */
  viewer: '#111716',
  viewerText: '#E8EEEC',
  viewerMeta: '#A2B0AC',
  scrim: 'rgba(4,8,7,0.62)',
  shadow: '#000000',
  teal: '#8FD0C0',
  coral: '#F0A088',
  cream: '#E8EEEC',
  forest: '#E8EEEC',
  sage: '#90B9A5',
};

/**
 * The live palette. It is one object that `setScheme` rewrites in place, so `theme.ink` always reads
 * the current scheme. Components re-render on a change through `useScheme()` (components/theme.tsx).
 */
export const theme: Palette = { ...light };

type TintPair = readonly [string, string];
type TintSet = Record<'teal' | 'coral' | 'sun' | 'sky' | 'plum' | 'rose' | 'sage' | 'stone', TintPair>;

const lightTints: TintSet = {
  teal: ['#DFEAE3', '#176B61'],
  coral: ['#FFE6DC', '#B4502F'],
  sun: ['#FFF1CF', '#8A6200'],
  sky: ['#DDEBF7', '#2A5F8F'],
  plum: ['#ECE3F3', '#6B3F8C'],
  rose: ['#F9E1E6', '#A33A55'],
  sage: ['#E6EFE0', '#4C6B3A'],
  stone: ['#ECEAE3', '#5E5A50'],
};

/** Dark tints: low-saturation fills with a light foreground, so icon tiles read without glowing. */
const darkTints: TintSet = {
  teal: ['#1D3A33', '#8FDCC9'],
  coral: ['#3A221C', '#FFB59E'],
  sun: ['#3A2F14', '#F2C66D'],
  sky: ['#1A2C3D', '#9CC7EE'],
  plum: ['#2E2238', '#D2B4EA'],
  rose: ['#3A1F27', '#F2A7BA'],
  sage: ['#243020', '#B5D29E'],
  stone: ['#2A2925', '#CFCABD'],
};

/** One tint set for categories and SpaceHub tiles: [background, foreground]. Live, like `theme`. */
export const tints: TintSet = { ...lightTints };
export type Tint = keyof TintSet;

let current: Scheme = 'light';

export function currentScheme(): Scheme {
  return current;
}

/** Swap every live token to the given scheme. Called by ThemeProvider before it renders. */
export function setScheme(next: Scheme) {
  if (next === current) return;
  current = next;
  Object.assign(theme, next === 'dark' ? dark : light);
  Object.assign(tints, next === 'dark' ? darkTints : lightTints);
  elevation.card.shadowColor = theme.shadow;
  elevation.floating.shadowColor = theme.shadow;
  elevation.card.shadowOpacity = next === 'dark' ? 0.3 : 0.05;
  elevation.floating.shadowOpacity = next === 'dark' ? 0.45 : 0.16;
}

export const palettes = { light, dark } as const;

/** Type scale (iOS sizes). Nothing in the app goes below caption (12). */
export const type = {
  display: { fontSize: 34, fontWeight: '800', lineHeight: 41, letterSpacing: -0.4 },
  title1: { fontSize: 28, fontWeight: '800', lineHeight: 34, letterSpacing: -0.3 },
  title2: { fontSize: 22, fontWeight: '700', lineHeight: 28 },
  title3: { fontSize: 20, fontWeight: '700', lineHeight: 25 },
  headline: { fontSize: 17, fontWeight: '600', lineHeight: 22 },
  body: { fontSize: 17, fontWeight: '400', lineHeight: 22 },
  callout: { fontSize: 16, fontWeight: '400', lineHeight: 21 },
  subhead: { fontSize: 15, fontWeight: '400', lineHeight: 20 },
  footnote: { fontSize: 13, fontWeight: '400', lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '600', lineHeight: 16 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
/** Spec radii: chip 18, input/icon 12, card 20, hero 24, sheet 28, pills full. `row` stays for older rows. */
export const radius = { input: 12, icon: 12, row: 14, chip: 18, card: 20, hero: 24, sheet: 28, pill: 999 } as const;

/** Spec type roles (Inter; the system font stands in until Inter ships). Times use tabular figures. */
export const text = {
  largeTitle: { fontSize: 28, fontWeight: '800', lineHeight: 34, letterSpacing: -0.56 },
  title: { fontSize: 20, fontWeight: '800', lineHeight: 25 },
  section: { fontSize: 17, fontWeight: '700', lineHeight: 22 },
  row: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  body: { fontSize: 15, fontWeight: '500', lineHeight: 21 },
  detail: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  eyebrow: { fontSize: 11, fontWeight: '700', lineHeight: 14, letterSpacing: 0.9, textTransform: 'uppercase' },
} as const;

/** Spec sizes: buttons 48 (sm 40, xs 36), icon buttons 44, AskBar 56. */
export const size = { button: 48, buttonSm: 40, buttonXs: 36, iconButton: 44, askBar: 56, rowMin: 68 } as const;

/** Two elevation levels only: resting cards and floating things (Fab, sheet, toast). */
export const elevation = {
  card: {
    shadowColor: '#14211c',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  floating: {
    shadowColor: '#14211c',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
};
