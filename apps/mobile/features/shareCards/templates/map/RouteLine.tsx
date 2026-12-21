/**
 * Map Sticker 6.3.1 Route Line: the route over faded 110m land, labels on the first city, first hub and last city,
 * and "{km} KM · {n} COUNTRIES · {n} DAYS" underneath. A one-city trip shows its country outline (spec 14.1).
 */
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { FadedLand } from '../../geo/FadedLand';
import { useMapGeometry } from '../../geo/useMapGeometry';
import { Slot } from '../../parts';
import type { MapCard } from '../../types';
import type { TemplateProps } from '../types';
import { countryCount, InlineStat, landOutline, MAP_W, MapLabel, MapShell } from './common';

const STROKE = 9;
const NUM = 76;

export function RouteLine(props: TemplateProps<MapCard>) {
  const { data, format, background, theme, showSlots } = props;
  const w = MAP_W[format];
  const h = w * 0.5;
  const g = useMapGeometry(data, w, h, 'route');
  const clear = background.kind === 'clear';
  const single = data.cities.length <= 1;
  const stats: { value: number; unit: string }[] = [
    { value: data.distanceKm, unit: 'km' },
    { value: countryCount(data), unit: countryCount(data) === 1 ? 'country' : 'countries' },
    { value: data.days, unit: data.days === 1 ? 'day' : 'days' },
  ].filter((s) => s.value > 0 && !(single && s.unit === 'km'));

  return (
    <MapShell {...props}>
      <Slot name="map" show={showSlots}>
        <Svg width={w} height={h}>
          <FadedLand d={g.land} width={w} height={h} fill={theme.land} outline={landOutline(clear)} />
          {single
            ? g.countries.map((c) => <Path key={c.code} d={c.d} fill={theme.land} stroke={theme.route} strokeWidth={4} strokeLinejoin="round" />)
            : null}
          {g.route ? <Path d={g.route} stroke={theme.route} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
          {g.dots.map((d, i) => (
            <Circle key={i} cx={d.x} cy={d.y} r={STROKE * 1.6} fill={theme.dot} stroke={theme.ring} strokeWidth={STROKE * 0.6} />
          ))}
          {g.labels.map((l, i) => (
            <MapLabel key={i} x={l.x} y={l.y - STROKE * 1.6 - 18} text={l.text} width={w} theme={theme} />
          ))}
        </Svg>
      </Slot>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', columnGap: 48, marginTop: 40 }}>
        {stats.map((s, i) => (
          <Slot key={s.unit} name={`stat${i + 1}` as 'stat1'} show={showSlots}>
            <InlineStat theme={theme} value={s.value} unit={s.unit} size={NUM} />
          </Slot>
        ))}
      </View>
    </MapShell>
  );
}
