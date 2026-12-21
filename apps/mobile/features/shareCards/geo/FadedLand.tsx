/** Land that fades out on all four sides (spec 6.3.1): two gradient masks, horizontal and vertical. */
import { useId } from 'react';
import { Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';

const H_STOPS: [number, number][] = [[0, 0], [0.14, 1], [0.86, 1], [1, 0]];
const V_STOPS: [number, number][] = [[0, 0], [0.34, 1], [0.8, 1], [1, 0]];

/** Ids must be unique per card: on web every SVG on the page shares one id space. */
export function useSvgId(prefix: string): string {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

export function FadedLand({ d, width, height, fill, outline }: { d: string; width: number; height: number; fill: string; outline?: string }) {
  const id = useSvgId('land');
  if (!d) return null;
  return (
    <>
      <Defs>
        <LinearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="0">
          {H_STOPS.map(([o, a]) => <Stop key={o} offset={o} stopColor="#FFFFFF" stopOpacity={a} />)}
        </LinearGradient>
        <LinearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">
          {V_STOPS.map(([o, a]) => <Stop key={o} offset={o} stopColor="#FFFFFF" stopOpacity={a} />)}
        </LinearGradient>
        <Mask id={`${id}mh`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <Rect x={0} y={0} width={width} height={height} fill={`url(#${id}h)`} />
        </Mask>
        <Mask id={`${id}mv`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <Rect x={0} y={0} width={width} height={height} fill={`url(#${id}v)`} />
        </Mask>
      </Defs>
      <G mask={`url(#${id}mh)`}>
        <G mask={`url(#${id}mv)`}>
          <Path d={d} fill={fill} stroke={outline} strokeWidth={outline ? 1.5 : 0} />
        </G>
      </G>
    </>
  );
}
