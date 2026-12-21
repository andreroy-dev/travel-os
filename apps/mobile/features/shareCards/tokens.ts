/** Card design tokens (spec section 4). Cards use only these values. */
import type { Format } from './types';

export const colors = {
  teal: '#1D7463',
  deepTeal: '#176B61',
  night: '#0E3B35',
  ink: '#0F1A18',
  paper: '#F5F2EA',
  sand: '#E3DCCD',
  stone: '#4F5D59',
  mint: '#A9D3C7',
  saffron: '#F2B04E',
  lightSaffron: '#FFD48A',
  terracotta: '#A8452E',
} as const;

export const SIZES: Record<Format, { width: number; height: number }> = {
  '9x16': { width: 1080, height: 1920 },
  '4x5': { width: 1080, height: 1350 },
  '1x1': { width: 1080, height: 1080 },
};

export const SAFE: Record<Format, { side: number; top: number; bottom: number }> = {
  '9x16': { side: 72, top: 210, bottom: 270 },
  '4x5': { side: 72, top: 72, bottom: 72 },
  '1x1': { side: 64, top: 64, bottom: 64 },
};

/** Static instances cut from the variable fonts (wdth 75 / 87.5, wght 800), so exports match on both platforms. */
export const fonts = {
  number: 'ArchivoCondensed-ExtraBold',
  title: 'ArchivoSemiCondensed-ExtraBold',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
} as const;
