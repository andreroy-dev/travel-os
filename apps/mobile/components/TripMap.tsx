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
  address?: string | null;
  starts_on?: string | null;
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
 *  opening on the trip's main city, then fitting what is booked or saved nearby. */
export const TripMap = forwardRef<TripMapHandle, { points: MapPoint[]; selected: string | null; onSelect: (id: string) => void; centre?: Centre | null }>(
  function TripMap({ points, selected, onSelect, centre }, ref) {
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
            { edgePadding: { top: 90, right: 50, bottom: 60, left: 50 }, animated: true },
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
        showsCompass={false}>
        {legs.map((leg, i) => (
          <Polyline
            key={`leg-${i}-${stopKey}`}
            coordinates={leg.path}
            strokeColor="#0f6e56"
            strokeWidth={4}
            lineDashPattern={leg.routed ? undefined : [8, 8]}
          />
        ))}
        {points.map((point) => (
          <Marker
            key={`${point.id}-${selected === point.id}`}
            coordinate={{ latitude: point.latitude, longitude: point.longitude }}
            title={point.title}
            description={point.subtitle}
            pinColor={point.order == null ? pinColor[point.kind] ?? '#0f6e56' : undefined}
            opacity={selected && selected !== point.id ? 0.7 : 1}
            tracksViewChanges={false}
            onPress={() => onSelect(point.id)}>
            {point.order != null ? (
              <View style={[numbered.pin, selected === point.id && numbered.pinOn]}>
                <Text style={numbered.label}>{point.order}</Text>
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
  label: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
});
