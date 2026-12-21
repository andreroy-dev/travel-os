/**
 * Map Sticker 6.3.3 Compass Stamp: a disc with 48 ticks, the cities in caps around the rim on a circular
 * TextPath, an inner ring, and inside it the month, a small route map, the distance and "14 DAYS · 3 COUNTRIES".
 */
import { Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, Text as SvgText, TextPath } from 'react-native-svg';

import { FadedLand, useSvgId } from '../../geo/FadedLand';
import { useMapGeometry } from '../../geo/useMapGeometry';
import { kickerMonth } from '../../logic';
import { Slot } from '../../parts';
import { STICKER_SHADOW } from '../../theme';
import { colors, fonts } from '../../tokens';
import type { Format, MapCard } from '../../types';
import type { TemplateProps } from '../types';
import { countryCount, InlineStat, MapShell } from './common';

const DIAMETER: Record<Format, number> = { '9x16': 820, '4x5': 760, '1x1': 700 };
const TICKS = 48;
const MAX_NAMES = 8;
/** Below this diameter the inner map goes and the rim text stays at 36 px or more (spec 6.3.3). */
const SMALL_DISC = 600;

/** City names for the rim: up to 8, else the first 7 and "+N". */
export function rimNames(names: string[]): string[] {
  const caps = names.map((n) => n.toUpperCase());
  return caps.length > MAX_NAMES ? [...caps.slice(0, MAX_NAMES - 1), `+${caps.length - (MAX_NAMES - 1)}`] : caps;
}

export function CompassStamp(props: TemplateProps<MapCard>) {
  const { data, format, background, theme, showSlots } = props;
  const D = DIAMETER[format];
  const R = D / 2;
  const c = R;
  const clear = background.kind === 'clear';
  const small = D < SMALL_DISC;
  const textR = R - 82;
  const fontSize = small ? Math.max(36, D * 0.045) : D * 0.045;
  const mapW = D * 0.62;
  const mapH = mapW * 0.5;
  const g = useMapGeometry(data, mapW, mapH, 'route');
  const pathId = useSvgId('rim');

  // One TextPath per name, evenly round the circle; a dot between names. The path starts at the top, clockwise.
  const names = rimNames(data.cities.map((x) => x.name));
  const circ = 2 * Math.PI * textR;
  const step = circ / Math.max(names.length, 1);
  const rimPath = `M${c} ${c - textR}A${textR} ${textR} 0 1 1 ${c} ${c + textR}A${textR} ${textR} 0 1 1 ${c} ${c - textR}`;
  const spacing = Math.min(fontSize * 0.32, Math.max(0, (step * 0.8) / Math.max(...names.map((n) => n.length), 1) - fontSize * 0.68));

  const ticks = Array.from({ length: TICKS }, (_, i) => {
    const major = i % 6 === 0;
    const a = (i * 7.5 * Math.PI) / 180;
    const len = major ? 26 : 13;
    const r0 = R - 3;
    const r1 = r0 - len;
    return { major, d: `M${c + r0 * Math.sin(a)} ${c - r0 * Math.cos(a)}L${c + r1 * Math.sin(a)} ${c - r1 * Math.cos(a)}` };
  });

  const month = kickerMonth(data.startDate);
  const n = countryCount(data);
  const sub = [`${data.days} ${data.days === 1 ? 'DAY' : 'DAYS'}`, `${n} ${n === 1 ? 'COUNTRY' : 'COUNTRIES'}`].join(' · ');
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const innerR = R - 128;

  return (
    <MapShell {...props}>
      <Slot name="map" show={showSlots}>
        <View style={{ width: D, height: D }}>
          <Svg width={D} height={D} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs>
              <Path id={pathId} d={rimPath} />
            </Defs>
            {clear ? <Circle cx={c} cy={c} r={R - 3} fill={colors.ink} fillOpacity={0.62} /> : null}
            <Circle cx={c} cy={c} r={R - 3} fill="none" stroke={theme.ring} strokeWidth={6} />
            {ticks.map((t, i) => (
              <Path key={i} d={t.d} stroke={theme.ring} strokeWidth={t.major ? 5 : 3} strokeLinecap="butt" />
            ))}
            <Circle cx={c} cy={c} r={innerR} fill="none" stroke={theme.ring} strokeWidth={2.5} strokeOpacity={0.7} />
            {names.map((name, i) => (
              <G key={`${name}${i}`}>
                <SvgText fill={theme.fg} fontFamily={fonts.bold} fontSize={fontSize} letterSpacing={spacing} textAnchor="middle">
                  <TextPath href={`#${pathId}`} startOffset={step * i + step / 2}>
                    {name}
                  </TextPath>
                </SvgText>
                {names.length > 1 ? (
                  <Circle
                    cx={c + textR * Math.sin((2 * Math.PI * i) / names.length)}
                    cy={c - textR * Math.cos((2 * Math.PI * i) / names.length) - fontSize * 0.35}
                    r={4}
                    fill={theme.fg}
                  />
                ) : null}
              </G>
            ))}
            {!small ? (
              <G x={c - mapW / 2} y={c - mapH / 2 - 30}>
                <FadedLand d={g.land} width={mapW} height={mapH} fill={theme.land} />
                {g.route ? <Path d={g.route} stroke={theme.route} strokeWidth={5} strokeLinecap="round" fill="none" /> : null}
                {g.dots.map((d, i) => (
                  <Circle key={i} cx={d.x} cy={d.y} r={9} fill={theme.dot} stroke={theme.ring} strokeWidth={3.5} />
                ))}
              </G>
            ) : null}
          </Svg>
          {/* Text inside the inner ring, laid out with flex over the drawing. */}
          <View style={{ position: 'absolute', left: c - innerR, top: c - innerR, width: innerR * 2, height: innerR * 2, alignItems: 'center', paddingTop: innerR * 0.18 }}>
            {month ? <Text style={[{ fontFamily: fonts.bold, fontSize: 30, letterSpacing: 30 * 0.13, color: theme.label }, shadow]}>{month}</Text> : null}
            <View style={{ flex: 1 }} />
            <InlineStat theme={theme} value={data.distanceKm} unit="km" size={118} />
            <Text style={[{ fontFamily: fonts.bold, fontSize: 30, letterSpacing: 30 * 0.08, color: theme.label, marginTop: 10, marginBottom: innerR * 0.2 }, shadow]}>{sub}</Text>
          </View>
        </View>
      </Slot>
    </MapShell>
  );
}
