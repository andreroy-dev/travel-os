/**
 * Wrapped 6.6.2 Spotlight: photo-led, with a band at the bottom: caps label (34), the fact (320, or 190 when
 * longer than 6 characters) and the meta (38). With no photo the band moves to the vertical centre and the
 * year is drawn behind it as a 30% opacity numeral.
 */
import { StyleSheet, View } from 'react-native';

import { Slot } from '../../parts';
import { fonts } from '../../tokens';
import type { Format, WrappedData } from '../../types';
import { spotlightCopy, spotlightFactSize } from '../../wrapped';
import type { TemplateProps } from '../types';
import { Words, WrappedShell } from './common';

const SCALE: Record<Format, number> = { '9x16': 1, '4x5': 0.8, '1x1': 0.66 };
const YEAR: Record<Format, number> = { '9x16': 520, '4x5': 400, '1x1': 330 };

export function Spotlight(props: TemplateProps<WrappedData>) {
  const { data, format, theme, background, showSlots, card = 0 } = props;
  const copy = spotlightCopy(data, card);
  const k = SCALE[format];
  const photo = background.kind === 'photo';
  const fact = spotlightFactSize(copy.fact) * k;

  return (
    <WrappedShell {...props}>
      {!photo ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          <Words theme={{ ...theme, shadow: false }} size={YEAR[format]} font={fonts.number} color={theme.fg} opacity={0.3} lines={1}>
            {String(data.year)}
          </Words>
        </View>
      ) : null}
      <Slot name="photo" show={showSlots} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: photo ? 'flex-end' : 'center', paddingBottom: photo ? 24 : 0 }}>
          <Slot name="title" show={showSlots}>
            <Words theme={theme} size={34 * k} caps color={theme.accent}>{copy.label}</Words>
            <Words theme={theme} size={fact} font={fonts.number} color={theme.fg} lines={1} marginTop={8}>{copy.fact}</Words>
          </Slot>
          {copy.meta ? (
            <Slot name="stat1" show={showSlots}>
              <Words theme={theme} size={38 * k} color={theme.fg} marginTop={16}>{copy.meta}</Words>
            </Slot>
          ) : null}
        </View>
      </Slot>
    </WrappedShell>
  );
}
