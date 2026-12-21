import type { ReactElement } from 'react';

import type { CardTheme } from '../theme';
import type { Background, Format, ShareObject, SlotName, StatToggleState, TripCardData } from '../types';

export interface TemplateProps<D = TripCardData> {
  data: D;
  format: Format;
  background: Background;
  theme: CardTheme;
  toggles: StatToggleState;
  showSlots?: boolean;
  /** Ink scrim alpha for photo backgrounds (spec 7). */
  scrim?: number;
  /** Where the text zone starts, as a share of the card height. */
  zone?: number;
  /** Which card of a multi-card set to draw (Travel Wrapped: 0–3). */
  card?: WrappedCard;
}

export type WrappedCard = 0 | 1 | 2 | 3;

export interface TemplateDef<D = TripCardData> {
  id: string;
  name: string;
  object: ShareObject;
  slots: SlotName[];
  /** Text zone start per format, used to size the scrim. */
  zone: Record<Format, number>;
  supports: (data: D) => boolean;
  /** Shown under a greyed-out template when `supports` is false. */
  unsupportedNote?: string;
  render: (p: TemplateProps<D>) => ReactElement;
}
