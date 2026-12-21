import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { formatNumber, routeStrip, STAT_LABEL } from '../../logic';
import { Stat } from '../../parts';
import { STICKER_SHADOW, type CardTheme } from '../../theme';
import { fonts } from '../../tokens';
import type { CityStop, StatKey, TripCardData } from '../../types';

/** short: distance shows as "12,610 / KM" (Route Poster, Stopline) instead of "12,610 km / TRAVELLED" (Ledger). */
export function statProps(data: TripCardData, key: StatKey, short = false) {
  switch (key) {
    case 'distance': return short ? { value: formatNumber(data.distanceKm), label: 'km' } : { value: formatNumber(data.distanceKm), unit: 'km', label: STAT_LABEL.distance };
    case 'days': return { value: formatNumber(data.days), label: STAT_LABEL.days };
    case 'nights': return { value: formatNumber(data.nights), label: STAT_LABEL.nights };
    case 'flights': return { value: formatNumber(data.flights), label: STAT_LABEL.flights };
    case 'countries': return { value: formatNumber(data.countries), label: STAT_LABEL.countries };
    case 'cities': return { value: formatNumber(data.cities), label: STAT_LABEL.cities };
  }
}

export function TripStat({ theme, data, k, size, short }: { theme: CardTheme; data: TripCardData; k: StatKey; size: number; short?: boolean }) {
  return <Stat theme={theme} size={size} {...statProps(data, k, short)} />;
}

/** "LIS — IST — TYO …", capped at 6 codes with a dashed "+N". */
export function RouteStrip({ theme, stops, gapTop, gapBottom }: { theme: CardTheme; stops: CityStop[]; gapTop: number; gapBottom: number }) {
  const items = routeStrip(stops);
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const line = (dashed: boolean, i: number) => (
    <View
      key={`l${i}`}
      style={{ flex: 1, minWidth: 14, marginHorizontal: 12, height: 0, borderTopWidth: 3, borderColor: theme.fg, opacity: 0.45, borderStyle: dashed ? 'dashed' : 'solid' }}
    />
  );
  const out: ReactNode[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(line(item.kind === 'more' || items[i - 1].kind === 'more', i));
    out.push(
      <Text key={`c${i}`} style={[{ fontFamily: fonts.bold, fontSize: 27, letterSpacing: 2.7, color: theme.fg }, shadow]}>
        {item.kind === 'code' ? item.code : `+${item.count}`}
      </Text>,
    );
  });
  return <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: gapTop, marginBottom: gapBottom }}>{out}</View>;
}
