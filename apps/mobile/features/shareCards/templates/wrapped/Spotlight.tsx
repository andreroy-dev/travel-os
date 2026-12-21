/**
 * Wrapped 6.6.2 Spotlight: photo-led, with a band at the bottom: caps label (34), the fact (320, or 190 when
 * longer than 6 characters) and the meta (38). With no photo the band moves to the vertical centre and the
 * year is drawn behind it as a 30% opacity numeral (at 1:1 the year sits above the band so it never covers the fact).
 * Year and fact sizes are measured from the number font so they fit on every platform.
 */
import { StyleSheet, View } from 'react-native';

import { Slot } from '../../parts';
import { fonts, SAFE, SIZES } from '../../tokens';
import type { Format, WrappedData } from '../../types';
import { fitNumberSize, SPOTLIGHT_FACT_LINES, spotlightCopy, spotlightFactSize } from '../../wrapped';
import type { TemplateProps } from '../types';
import { Words, WrappedShell } from './common';

// Design .t-wspot: the fact is 320 at 9:16, 260 at 4:5 and 210 at 1:1; the label and meta scale with it.
const SCALE: Record<Format, number> = { '9x16': 1, '4x5': 260 / 320, '1x1': 210 / 320 };
const YEAR: Record<Format, number> = { '9x16': 520, '4x5': 400, '1x1': 330 };

export function Spotlight(props: TemplateProps<WrappedData>) {
  const { data, format, theme, background, showSlots, card = 0 } = props;
  const copy = spotlightCopy(data, card);
  const k = SCALE[format];
  const photo = background.kind === 'photo';
  const width = SIZES[format].width - 2 * SAFE[format].side;
  // Sizes come from the font's measured widths, so they fit on web as well as native (adjustsFontSizeToFit is native only).
  const fact = spotlightFactSize(copy.fact, 320 * k, 190 * k, width);
  const year = String(data.year);
  const yearSize = fitNumberSize(year, YEAR[format], width);
  // At 1:1 there is no room for the year behind a centred band without covering the fact, so the year sits at the
  // top of the body and the band at the bottom.
  const square = format === '1x1';

  return (
    <WrappedShell {...props} topRight={`${data.year} Wrapped`}>
      {!photo ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: square ? 'flex-start' : 'center' }]} pointerEvents="none">
          <Words theme={{ ...theme, shadow: false }} size={yearSize} font={fonts.number} color={theme.fg} opacity={0.3} lines={1}>
            {year}
          </Words>
        </View>
      ) : null}
      <Slot name="photo" show={showSlots} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: photo || square ? 'flex-end' : 'center', paddingBottom: photo || square ? Math.round(60 * k) : 0 }}>
          <Slot name="title" show={showSlots}>
            <Words theme={theme} size={34 * k} caps>{copy.label}</Words>
            <Words theme={theme} size={fact} font={fonts.number} color={theme.fg} lines={SPOTLIGHT_FACT_LINES} marginTop={16 * k}>{copy.fact}</Words>
          </Slot>
          {copy.meta ? (
            <Slot name="stat1" show={showSlots}>
              <Words theme={theme} size={38 * k} marginTop={16 * k}>{copy.meta}</Words>
            </Slot>
          ) : null}
        </View>
      </Slot>
    </WrappedShell>
  );
}
