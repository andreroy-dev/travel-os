import Constants, { ExecutionEnvironment } from 'expo-constants';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type MapStyleElement } from 'react-native-maps';

import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';

export type Pin = { id: string; label: string; latitude: number; longitude: number };
export type StyledMapHandle = { focus: (pin: Pin) => void };
export type MapArea = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

/**
 * True when the build was made with a Google Maps key (see app.config.ts). Otherwise Apple Maps.
 * Expo Go has no Google Maps on iOS, so it always uses Apple Maps (a Google map there is blank).
 */
export const googleMapsEnabled =
  !!Constants.expoConfig?.extra?.googleMaps && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

// The app's palette on Google's map: soft sage land, muted roads, teal water, fewer labels.
const LIGHT: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#EEF1EA' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5B6B66' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F5F5ED' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#DFEAE3' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#F3E3D3' }] },
  { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#BFDCD5' }] },
];
const DARK: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#171E1B' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9AA8A3' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#101513' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#1D3A33' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#243B36' }] },
  { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0F2A26' }] },
];

/** B5 map: price pins in the app's colours. Google's map when the build has a key, Apple Maps otherwise. */
export const StyledMap = forwardRef<StyledMapHandle, {
  pins: Pin[];
  selected: string | null;
  onSelect: (id: string) => void;
  bottomInset?: number;
  /** Called when the visible area settles; `byUser` is true when a finger moved or zoomed the map. */
  onArea?: (area: MapArea, byUser: boolean) => void;
}>(
  function StyledMap({ pins, selected, onSelect, bottomInset = 200, onArea }, ref) {
    const scheme = useScheme();
    const map = useRef<MapView>(null);
    // Apple Maps does not say whether a move was a gesture, so a touch on the map marks the next move as the user's.
    const touched = useRef(false);

    useImperativeHandle(ref, () => ({
      focus: (pin) => map.current?.animateToRegion({ latitude: pin.latitude, longitude: pin.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 350),
    }));

    const key = pins.map((p) => p.id).join(',');
    useEffect(() => {
      if (!pins.length) return;
      const timer = setTimeout(() => {
        map.current?.fitToCoordinates(
          pins.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
          { edgePadding: { top: 120, right: 60, bottom: bottomInset + 40, left: 60 }, animated: true },
        );
      }, 250);
      return () => clearTimeout(timer);
      // Refit only when the set of pins changes.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    return (
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        provider={googleMapsEnabled ? PROVIDER_GOOGLE : undefined}
        customMapStyle={googleMapsEnabled ? (scheme === 'dark' ? DARK : LIGHT) : undefined}
        showsPointsOfInterests={false}
        showsCompass={false}
        showsUserLocation
        onTouchStart={() => {
          touched.current = true;
        }}
        onRegionChangeComplete={(region, details) => {
          const byUser = details?.isGesture ?? touched.current;
          touched.current = false;
          onArea?.(region, byUser);
        }}>
        {pins.map((pin) => {
          const on = pin.id === selected;
          return (
            <Marker
              key={`${pin.id}-${on}`}
              coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
              onPress={() => onSelect(pin.id)}
              tracksViewChanges={false}
              zIndex={on ? 10 : 1}>
              <View style={[styles.pin, on && styles.pinOn]}>
                <Text style={[styles.pinText, on && { color: theme.onAccent }]}>{pin.label}</Text>
              </View>
            </Marker>
          );
        })}
      </MapView>
    );
  },
);

const styles = createStyles(() => ({
  pin: { backgroundColor: theme.card, borderRadius: 999, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 10, paddingVertical: 5 },
  pinOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  pinText: { color: theme.ink, fontWeight: '800', fontSize: 13 },
}));
