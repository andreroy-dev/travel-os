/**
 * Map Sticker 6.3.2 Country Fill: faded land, visited countries filled with the accent (50m outlines from
 * GET /geo/countries), a callout per country, then countries / cities / days and the month.
 * Until outlines load, a country's callout sits on its first city.
 */
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { FadedLand } from '../../geo/FadedLand';
import { useMapGeometry } from '../../geo/useMapGeometry';
import { Slot, Stat } from '../../parts';
import type { CardTheme } from '../../theme';
import type { MapCard } from '../../types';
import type { TemplateProps } from '../types';
import { countryCount, landOutline, MAP_W, MapLabel, MapShell, MonthLine } from './common';

const RING = 9;
const LEADER = 2.5;
const REACH = 46;

interface Callout { code: string; name: string; x: number; y: number; small: boolean }

function CalloutMark({ c, width, height, theme }: { c: Callout; width: number; height: number; theme: CardTheme }) {
  // Leader goes down by default, up near the bottom, and up-left at the right edge (spec 6.3.2 board).
  const right = c.x > width * 0.85;
  const up = right || c.y > height * 0.68;
  const ex = right ? c.x - REACH : c.x;
  const ey = up ? c.y - REACH : c.y + REACH;
  const ty = up ? ey - 12 : ey + 30;
  const tx = right ? ex - 4 : ex;
  return (
    <>
      <Line x1={c.x} y1={c.y + (up ? -RING : RING)} x2={ex} y2={ey} stroke={theme.fg} strokeWidth={LEADER} strokeLinecap="round" />
      <Circle cx={c.x} cy={c.y} r={RING} fill="none" stroke={theme.fg} strokeWidth={3} />
      {c.small ? <Circle cx={c.x} cy={c.y} r={3.5} fill={theme.fg} /> : null}
      <MapLabel x={tx} y={ty} text={c.name} width={width} theme={theme} />
    </>
  );
}

export function CountryFill(props: TemplateProps<MapCard>) {
  const { data, format, background, theme, showSlots } = props;
  const w = MAP_W[format];
  const h = w * 0.5;
  const g = useMapGeometry(data, w, h, 'countries');
  const clear = background.kind === 'clear';
  const num = format === '1x1' ? 110 : 150;

  const callouts: Callout[] = data.countries
    .map((country) => {
      const shape = g.countries.find((c) => c.code === country.code);
      if (shape && Number.isFinite(shape.centroid.x)) return { code: country.code, name: country.name, x: shape.centroid.x, y: shape.centroid.y, small: shape.small };
      const cityIdx = data.cities.findIndex((c) => c.countryCode === country.code);
      const dot = g.dots.find((d) => d.members.includes(cityIdx));
      return dot ? { code: country.code, name: country.name, x: dot.x, y: dot.y, small: true } : null;
    })
    .filter((c): c is Callout => c !== null);

  const stats = [
    { value: countryCount(data), label: countryCount(data) === 1 ? 'country' : 'countries' },
    { value: data.cities.length, label: data.cities.length === 1 ? 'city' : 'cities' },
    { value: data.days, label: data.days === 1 ? 'day' : 'days' },
  ].filter((s) => s.value > 0);

  return (
    <MapShell {...props} footer={<MonthLine theme={theme} start={data.startDate} />}>
      <Slot name="map" show={showSlots}>
        <Svg width={w} height={h}>
          <FadedLand d={g.land} width={w} height={h} fill={theme.land} outline={landOutline(clear)} />
          {g.countries.map((c) => (
            <Path key={c.code} d={c.d} fill={theme.accent} />
          ))}
          {callouts.map((c) => (
            <CalloutMark key={c.code} c={c} width={w} height={h} theme={theme} />
          ))}
        </Svg>
      </Slot>
      <View style={{ flexDirection: 'row', columnGap: 80, marginTop: 40 }}>
        {stats.map((s, i) => (
          <Slot key={s.label} name={`stat${i + 1}` as 'stat1'} show={showSlots}>
            <Stat theme={theme} value={String(s.value)} label={s.label} size={num} />
          </Slot>
        ))}
      </View>
    </MapShell>
  );
}
