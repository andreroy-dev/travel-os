/** Card colours per background (spec 4.1). */
import { useFonts } from 'expo-font';

import { colors, fonts } from './tokens';
import type { Background } from './types';

export interface CardTheme {
  fg: string;
  label: string;
  accent: string;
  land: string;
  route: string;
  dot: string;
  ring: string;
  spark: string;
  word: string;
  /** Solid fill behind the card; null for photo (the photo is the fill) and clear (transparent). */
  fill: string | null;
  /** Text shadow for transparent stickers. */
  shadow: boolean;
}

const white = '#FFFFFF';

const THEMES: Record<'photo' | 'teal' | 'night' | 'paper' | 'clear', CardTheme> = {
  photo: { fg: white, label: '#D5E3DE', accent: colors.saffron, land: 'rgba(255,255,255,0.13)', route: white, dot: colors.ink, ring: white, spark: colors.saffron, word: white, fill: null, shadow: false },
  teal: { fg: white, label: '#E3F0EC', accent: colors.lightSaffron, land: 'rgba(255,255,255,0.16)', route: white, dot: colors.teal, ring: white, spark: colors.lightSaffron, word: white, fill: colors.teal, shadow: false },
  night: { fg: white, label: colors.mint, accent: colors.saffron, land: 'rgba(255,255,255,0.13)', route: white, dot: colors.night, ring: white, spark: colors.saffron, word: white, fill: colors.night, shadow: false },
  paper: { fg: colors.ink, label: colors.stone, accent: colors.terracotta, land: colors.sand, route: colors.teal, dot: colors.paper, ring: colors.teal, spark: '#C4553A', word: colors.ink, fill: colors.paper, shadow: false },
  clear: { fg: white, label: white, accent: colors.saffron, land: 'rgba(255,255,255,0.2)', route: white, dot: colors.ink, ring: white, spark: colors.saffron, word: white, fill: null, shadow: true },
};

/** "Dark ink" variant for clear stickers pasted on light photos. */
const CLEAR_INK: CardTheme = { ...THEMES.clear, fg: colors.ink, label: colors.ink, route: colors.ink, ring: colors.ink, word: colors.ink, dot: white, shadow: false };

export function themeFor(bg: Background, darkInk = false): CardTheme {
  if (bg.kind === 'clear') return darkInk ? CLEAR_INK : THEMES.clear;
  if (bg.kind === 'photo') return THEMES.photo;
  return THEMES[bg.color];
}

export const PAPER_THEME = THEMES.paper;

export const STICKER_SHADOW = { textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 16 } as const;

/** Loads the card fonts. Only the share screen calls this, so app start-up is unchanged. */
export function useCardFonts(): boolean {
  const [loaded, error] = useFonts({
    [fonts.number]: require('../../assets/fonts/share/ArchivoCondensed-ExtraBold.ttf'),
    [fonts.title]: require('../../assets/fonts/share/ArchivoSemiCondensed-ExtraBold.ttf'),
    [fonts.medium]: require('../../assets/fonts/share/Inter-Medium.ttf'),
    [fonts.semibold]: require('../../assets/fonts/share/Inter-SemiBold.ttf'),
    [fonts.bold]: require('../../assets/fonts/share/Inter-Bold.ttf'),
  });
  return loaded || !!error;
}
