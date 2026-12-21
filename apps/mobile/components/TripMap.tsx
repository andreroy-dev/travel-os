import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';

import { type Leg, routeLegs } from '@/lib/route';

import { useScheme } from '@/components/theme';
import { DARK, googleMapsEnabled, LIGHT } from '@/components/discover/StyledMap';

export type MapPoint = {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  latitude: number;
  longitude: number;
  /** Position in the itinerary (1 = first stop). Only itinerary stops have one and get a route. */
  order?: number;
  /** Day of the trip (1 = first day) for itinerary stops. */
  day?: number | null;
  address?: string | null;
  starts_on?: string | null;
  /** Where the traveller is in today's plan. Colours the pin and turns the route into the dotted day route. */
  state?: 'done' | 'now' | 'later';
};
export type TripMapHandle = { focus: (point: MapPoint) => void };

export const pinColor: Record<string, string> = {
  booking: '#0f6e56',
  place: '#f07b4a',
  photo: '#5b6ee1',
  item: '#0f6e56',
};

type Centre = { latitude: number; longitude: number };

/** Far-off points (a day trip to another country) do not pull the opening view away from the trip's city. */
const NEAR = 1.5;

/** The trip's map. Same palette as Discover (Google's map with the app's style when the build has a key, Apple Maps otherwise),
 *  opening on the trip's main city, then fitting what is booked or saved nearby.
 *  `compact` is the still card in the trip space; `bottomInset` keeps pins clear of a panel over the map. */
export const TripMap = forwardRef<TripMapHandle, { points: MapPoint[]; selected: string | null; onSelect: (id: string) => void; centre?: Centre | null; compact?: boolean; bottomInset?: number }>(
  function TripMap({ points, selected, onSelect, centre, compact, bottomInset = 0 }, ref) {
    const scheme = useScheme();
    const map = useRef<MapView>(null);

    useImperativeHandle(ref, () => ({
      focus: (point) =>
        map.current?.animateToRegion(
          { latitude: point.latitude, longitude: point.longitude, latitudeDelta: 0.03, longitudeDelta: 0.03 },
          350,
        ),
    }));

    // Itinerary stops, in visiting order, joined by road routes (straight dashed lines where none can be drawn).
    const stops = points.filter((p) => p.order != null).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const stopKey = stops.map((p) => `${p.id}:${p.latitude},${p.longitude}`).join('|');
    const byDay = stops.some((p) => p.state);
    const [legs, setLegs] = useState<Leg[]>([]);
    useEffect(() => {
      let live = true;
      setLegs([]);
      if (stops.length > 1) {
        routeLegs(stops).then((found) => live && setLegs(found));
      }
      return () => {
        live = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stopKey]);

    const key = points.map((p) => p.id).join(',') + (centre ? `@${centre.latitude},${centre.longitude}` : '');
    useEffect(() => {
      const near = centre
        ? points.filter((p) => Math.abs(p.latitude - centre.latitude) < NEAR && Math.abs(p.longitude - centre.longitude) < NEAR)
        : points;
      const timer = setTimeout(() => {
        if (near.length > 0) {
          map.current?.fitToCoordinates(
            [...near.map((p) => ({ latitude: p.latitude, longitude: p.longitude })), ...(centre ? [centre] : [])],
            { edgePadding: compact ? { top: 36, right: 36, bottom: 24, left: 36 } : { top: 90, right: 50, bottom: 60 + bottomInset, left: 50 }, animated: !compact },
          );
        } else if (centre) {
          map.current?.animateToRegion({ ...centre, latitudeDelta: 0.12, longitudeDelta: 0.12 }, 350);
        }
      }, 250);
      return () => clearTimeout(timer);
      // Refit only when the set of points or the city changes.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    return (
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        provider={googleMapsEnabled ? PROVIDER_GOOGLE : undefined}
        customMapStyle={googleMapsEnabled ? (scheme === 'dark' ? DARK : LIGHT) : undefined}
        initialRegion={centre ? { ...centre, latitudeDelta: 0.12, longitudeDelta: 0.12 } : undefined}
        showsPointsOfInterests={false}
        showsCompass={false}
        scrollEnabled={!compact}
        zoomEnabled={!compact}
        rotateEnabled={!compact}
        pitchEnabled={!compact}
        toolbarEnabled={!compact}>
        {legs.map((leg, i) => (
          <Polyline
            key={`leg-${i}-${stopKey}`}
            coordinates={leg.path}
            strokeColor={byDay ? '#f07b4a' : '#0f6e56'}
            strokeWidth={4}
            lineDashPattern={byDay ? [2, 8] : leg.routed ? undefined : [8, 8]}
          />
        ))}
        {points.map((point) => (
          <Marker
            key={`${point.id}-${selected === point.id}-${point.state ?? ''}`}
            coordinate={{ latitude: point.latitude, longitude: point.longitude }}
            title={point.title}
            description={point.subtitle}
            pinColor={point.order == null ? pinColor[point.kind] ?? '#0f6e56' : undefined}
            opacity={selected && selected !== point.id ? 0.7 : 1}
            tracksViewChanges={false}
            onPress={() => onSelect(point.id)}>
            {point.order != null ? (
              <View style={[numbered.pin, selected === point.id && !point.state && numbered.pinOn, point.state === 'done' && numbered.done, point.state === 'now' && numbered.now]}>
                <Text style={[numbered.label, point.state === 'now' && { color: '#2a1408' }]}>{point.order}</Text>
              </View>
            ) : null}
          </Marker>
        ))}
      </MapView>
    );
  },
);

const numbered = StyleSheet.create({
  pin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0f6e56',
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinOn: { backgroundColor: '#f07b4a' },
  done: { backgroundColor: '#7d8986' },
  now: { width: 38, height: 38, borderRadius: 19, borderWidth: 4, backgroundColor: '#f07b4a', borderColor: 'rgba(255,255,255,0.9)' },
  label: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
});
