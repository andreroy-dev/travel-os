/** Trip card 2.2 Route Poster: photo or colour on top with the title; a paper panel with the route map and stats below. */
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { FadedLand } from '../../geo/FadedLand';
import { useLandFor } from '../../geo/useMapGeometry';
import { kickerMonth, metaLine, visibleStats } from '../../logic';
import { projectStops, routePath, stopsTransform } from '../../maps';
import { Kicker, Logo, Meta, Slot, Title } from '../../parts';
import { PAPER_THEME } from '../../theme';
import { colors, SAFE, SIZES } from '../../tokens';
import type { TemplateProps } from '../types';
import { TripStat } from './common';

const TOP = { '9x16': 0.46, '4x5': 0.4, '1x1': 0.42 } as const;
const TITLE = { '9x16': 118, '4x5': 100, '1x1': 84 } as const;
const MAP_H = { '9x16': 470, '4x5': 400, '1x1': 300 } as const;
const STROKE = { '9x16': 10, '4x5': 7, '1x1': 7 } as const;
// Design cards.css .t-poster .grid: four stats on every format, 112 (84 at 1:1), 56 apart.
const NUM = { '9x16': 112, '4x5': 112, '1x1': 84 } as const;
const MAX_STATS = 4;

export function RoutePoster({ data, format, background, theme, toggles, showSlots }: TemplateProps) {
  const { width, height } = SIZES[format];
  const safe = SAFE[format];
  const clear = background.kind === 'clear';
  const topH = Math.round(height * TOP[format]);
  const panel = clear ? theme : PAPER_THEME;
  const mapW = width - safe.side * 2;
  const pts = projectStops(data.stops, mapW, MAP_H[format]);
  // Faded 110m land under the route, in the same projection as the stops.
  const land = useLandFor(stopsTransform(data.stops, mapW, MAP_H[format]), mapW, MAP_H[format]);
  const stats = visibleStats(data, toggles).slice(0, MAX_STATS);

  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: clear ? 'transparent' : PAPER_THEME.fill! }} collapsable={false}>
      {/* Top part: photo or colour, pinned title */}
      {!clear ? (
        <Slot name="photo" show={showSlots} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: topH, backgroundColor: theme.fill ?? colors.ink }}>
          {background.kind === 'photo' ? <Image source={{ uri: background.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          {background.kind === 'photo' ? (
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id="poster" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.ink} stopOpacity={0.42} />
                  <Stop offset="0.22" stopColor={colors.ink} stopOpacity={0} />
                  <Stop offset="0.5" stopColor={colors.ink} stopOpacity={0} />
                  <Stop offset="1" stopColor={colors.ink} stopOpacity={0.72} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#poster)" />
            </Svg>
          ) : null}
        </Slot>
      ) : null}
      <View style={{ position: 'absolute', left: safe.side, right: safe.side, top: safe.top, height: topH - safe.top - 48 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Slot name="logo" show={showSlots}>
            <Logo theme={theme} draft={data.status === 'draft'} />
          </Slot>
          {kickerMonth(data.startDate) ? <Kicker theme={theme}>{kickerMonth(data.startDate)}</Kicker> : null}
        </View>
        <View style={{ flex: 1 }} />
        <Slot name="title" show={showSlots}>
          <Title theme={theme} text={data.title} base={TITLE[format]} />
          <Meta theme={theme} style={format === '1x1' ? { marginTop: 12, fontSize: 30, lineHeight: 30 * 1.35 } : undefined}>{metaLine(data, toggles)}</Meta>
        </Slot>
      </View>
      {/* Bottom panel: map + stats */}
      <View style={{ position: 'absolute', left: safe.side, right: safe.side, top: topH + 48, bottom: safe.bottom, rowGap: 56 }}>
        <Slot name="map" show={showSlots}>
          <Svg width={mapW} height={MAP_H[format]}>
            <FadedLand d={land} width={mapW} height={MAP_H[format]} fill={panel.land} />
            <Path d={routePath(pts)} stroke={panel.route} strokeWidth={STROKE[format]} strokeLinecap="round" fill="none" />
            {pts.map((p, i) => (
              <Circle key={i} cx={p.x} cy={p.y} r={STROKE[format] * 1.6} fill={panel.dot} stroke={panel.ring} strokeWidth={STROKE[format] * 0.7} />
            ))}
          </Svg>
        </Slot>
        <View style={{ flexDirection: 'row', columnGap: 56 }}>
          {stats.map((k, i) => (
            <Slot key={k} name={`stat${i + 1}` as 'stat1'} show={showSlots}>
              <TripStat theme={panel} data={data} k={k} size={NUM[format]} short />
            </Slot>
          ))}
        </View>
      </View>
    </View>
  );
}
