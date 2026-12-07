import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';

import { useScheme } from '@/components/theme';
import { DARK, googleMapsEnabled, LIGHT } from '@/components/discover/StyledMap';

export type MapPoint = { id: string; kind: string; title: string; subtitle: string; latitude: number; longitude: number };
export type TripMapHandle = { focus: (point: MapPoint) => void };

export const pinColor: Record<string, string> = {
  booking: '#0f6e56',
  place: '#f07b4a',
  photo: '#5b6ee1',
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
        {points.map((point) => (
          <Marker
            key={`${point.id}-${selected === point.id}`}
            coordinate={{ latitude: point.latitude, longitude: point.longitude }}
            title={point.title}
            description={point.subtitle}
            pinColor={pinColor[point.kind] ?? '#0f6e56'}
            opacity={selected && selected !== point.id ? 0.7 : 1}
            onPress={() => onSelect(point.id)}
          />
        ))}
      </MapView>
    );
  },
);
