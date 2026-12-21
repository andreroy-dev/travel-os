import type { ReactElement } from 'react';

import type { CardTheme } from '../theme';
import type { Background, Format, ShareObject, SlotName, StatToggleState, TripCardData } from '../types';

export interface TemplateProps {
  data: TripCardData;
  format: Format;
  background: Background;
  theme: CardTheme;
  toggles: StatToggleState;
  showSlots?: boolean;
  /** Ink scrim alpha for photo backgrounds (spec 7). */
  scrim?: number;
  /** Where the text zone starts, as a share of the card height. */
  zone?: number;
}

export interface TemplateDef {
  id: string;
  name: string;
  object: ShareObject;
  slots: SlotName[];
  /** Text zone start per format, used to size the scrim. */
  zone: Record<Format, number>;
  supports: (data: TripCardData) => boolean;
  /** Shown under a greyed-out template when `supports` is false. */
  unsupportedNote?: string;
  render: (p: TemplateProps) => ReactElement;
}
