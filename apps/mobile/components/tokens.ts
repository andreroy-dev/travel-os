/** Design tokens (UI/UX plan 3.1). Import from '@/components/ui'; this file exists so motion and sheet code can use them without an import cycle. */

export const theme = {
  paper: '#F5F5ED',
  card: '#ffffff',
  /** Card and sheet surfaces; use instead of a literal white. */
  surface: '#ffffff',
  surfaceMuted: '#EEEEE4',
  ink: '#1C342F',
  muted: '#566962',
  faint: '#8A9993',
  line: '#E3E3D6',
  clay: '#FF8A65',
  clayDeep: '#A5482B',
  moss: '#176B61',
  mossDeep: '#0F5249',
  mossSoft: '#DFEAE3',
  danger: '#B8391A',
  coralSoft: '#FFF0EA',
  /** Money owed to you, and money you owe. */
  positive: '#1E7A4F',
  positiveSoft: '#E3F2EA',
  negative: '#B8391A',
  negativeSoft: '#FBE9E3',
  warning: '#A86A00',
  warningSoft: '#FFF4DC',
  onAccent: '#FFFDF8',
  scrim: 'rgba(20, 33, 28, 0.35)',
  /** Wireframe K1 names for the same colours. */
  teal: '#176B61',
  coral: '#FF8A65',
  cream: '#F5F5ED',
  forest: '#243B36',
  sage: '#90B9A5',
};

/** One tint set for categories and SpaceHub tiles: [background, foreground]. */
export const tints = {
  teal: ['#DFEAE3', '#176B61'],
  coral: ['#FFE6DC', '#B4502F'],
  sun: ['#FFF1CF', '#8A6200'],
  sky: ['#DDEBF7', '#2A5F8F'],
  plum: ['#ECE3F3', '#6B3F8C'],
  rose: ['#F9E1E6', '#A33A55'],
  sage: ['#E6EFE0', '#4C6B3A'],
  stone: ['#ECEAE3', '#5E5A50'],
} as const;
export type Tint = keyof typeof tints;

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
} as const;
