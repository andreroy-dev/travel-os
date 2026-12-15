/** Design tokens (UI/UX plan 3.1). Import from '@/components/ui'; this file exists so motion and sheet code can use them without an import cycle. */

export type Scheme = 'light' | 'dark';

/**
 * Colour roles (dark mode wireframe L1). Light values are unchanged from the UI/UX foundation; dark is
 * remapped by role, never inverted: higher surfaces are lighter, text is never pure white, and the
 * brand colours are softened so they can sit on dark without glowing.
 */
const light = {
  paper: '#F5F5ED',
  card: '#ffffff',
  /** Card and sheet surfaces; use instead of a literal white. */
  surface: '#ffffff',
  surfaceMuted: '#EEEEE4',
  /** Sheets, popovers and menus: the highest surface. */
  elevated: '#F5F5ED',
  ink: '#1C342F',
  muted: '#566962',
  faint: '#8A9993',
  line: '#E3E3D6',
  /** Borders of controls (outlined chips, radios), a step stronger than a divider in dark. */
  outline: '#E3E3D6',
  clay: '#FF8A65',
  clayDeep: '#A5482B',
  moss: '#176B61',
  mossDeep: '#0F5249',
  mossSoft: '#DFEAE3',
  danger: '#B8391A',
  coralSoft: '#FFF0EA',
  /** Border of a coral-soft control. */
  coralLine: '#F3C9B8',
  /** Money owed to you, and money you owe. */
  positive: '#1E7A4F',
  positiveSoft: '#E3F2EA',
  negative: '#B8391A',
  negativeSoft: '#FBE9E3',
  warning: '#A86A00',
  warningSoft: '#FFF4DC',
  /** Text and icons on a filled primary or coral control. */
  onAccent: '#FFFDF8',
  /** Large brand surfaces (expense hero, plan card) and the text on them. */
  hero: '#176B61',
  heroDeep: '#0F5249',
  onHero: '#FFFDF8',
  onHeroMuted: '#a9cfc2',
  /** Secondary text on a hero that needs more contrast than onHeroMuted. */
  onHeroSoft: '#DFEAE3',
  /** The filled part of a progress bar on a hero. */
  heroFill: '#ffffff',
  heroTrack: 'rgba(255,255,255,0.25)',
  /** Hero cards drawn on the page (plan, trip header, flight hero, next-up ticket). */
  heroStrong: '#0F5249',
  /** Translucent fills on a hero: icon buttons, pills and the stats strip. */
  heroGlass: 'rgba(255,255,255,0.16)',
  heroGlassSoft: 'rgba(255,255,255,0.1)',
  /** Tab bar, sheets, and floating chips over the map. */
  tabBar: '#ffffff',
  sheet: '#F5F5ED',
  floating: 'rgba(255,255,255,0.96)',
  /** Text and icons on a coral fill (FAB, Go Premium). */
  onClay: '#1C342F',
  /** The sweep across a loading skeleton. */
  shimmer: 'rgba(255,255,255,0.75)',
  /** Placeholder text in search fields. */
  placeholder: '#8b978f',
  placeholderWarm: '#a3988b',
  /** An unfilled step of a progress bar. */
  trackOff: '#d7e0da',
  /** The muted segmented-control track. */
  segmentTrack: '#e6ece8',
  /** Destructive text on the full-screen dark viewers (photo and document), which stay dark in both schemes. */
  viewerDanger: '#ff9b85',
  /** Full-screen photo and document viewers stay dark in both schemes. */
  viewer: '#0D1512',
  viewerText: '#FFFDF8',
  viewerMeta: '#B7C4BE',
  scrim: 'rgba(20, 33, 28, 0.35)',
  shadow: '#14211c',
  /** Wireframe K1 names for the same colours. */
  teal: '#176B61',
  coral: '#FF8A65',
  cream: '#F5F5ED',
  forest: '#243B36',
  sage: '#90B9A5',
};

export type Palette = { [K in keyof typeof light]: string };

const dark: Palette = {
  paper: '#101513',
  card: '#171E1B',
  surface: '#171E1B',
  surfaceMuted: '#1E2623',
  elevated: '#262F2C',
  ink: '#E4EBE8',
  muted: '#A3B1AB',
  faint: '#6E7B76',
  line: '#2A3430',
  outline: '#6B7A75',
  clay: '#FF9E80',
  clayDeep: '#FFB59E',
  moss: '#7FD1C0',
  mossDeep: '#7FD1C0',
  mossSoft: '#1D3A33',
  danger: '#FFB59E',
  coralSoft: '#3A221C',
  coralLine: '#5A3328',
  positive: '#8FDCC9',
  positiveSoft: '#1D3A33',
  negative: '#FFB59E',
  negativeSoft: '#3A221C',
  warning: '#F2C66D',
  warningSoft: '#3A2F14',
  onAccent: '#0B2A25',
  hero: '#1C4740',
  heroDeep: '#16302B',
  onHero: '#E4EBE8',
  onHeroMuted: '#A9CFC2',
  onHeroSoft: '#CFE3DC',
  heroFill: '#E4EBE8',
  heroTrack: 'rgba(228,235,232,0.18)',
  heroStrong: '#1C4740',
  heroGlass: 'rgba(228,235,232,0.12)',
  heroGlassSoft: 'rgba(228,235,232,0.08)',
  tabBar: '#1E2623',
  sheet: '#262F2C',
  floating: 'rgba(38,47,44,0.96)',
  onClay: '#0B2A25',
  shimmer: 'rgba(228,235,232,0.06)',
  placeholder: '#6E7B76',
  placeholderWarm: '#6E7B76',
  trackOff: '#2A3430',
  segmentTrack: '#1E2623',
  viewerDanger: '#FFB59E',
  /** Full-screen photo and document viewers stay dark in both schemes. */
  viewer: '#0D1512',
  viewerText: '#FFFDF8',
  viewerMeta: '#B7C4BE',
  scrim: 'rgba(0, 0, 0, 0.55)',
  shadow: '#000000',
  teal: '#7FD1C0',
  coral: '#FF9E80',
  cream: '#E4EBE8',
  forest: '#E4EBE8',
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
export const radius = { input: 8, row: 14, card: 22, pill: 999 } as const;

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
