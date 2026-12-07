import Constants from 'expo-constants';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type MapStyleElement } from 'react-native-maps';

import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';

export type Pin = { id: string; label: string; latitude: number; longitude: number };
export type StyledMapHandle = { focus: (pin: Pin) => void };

/** True when the build was made with a Google Maps key (see app.config.ts). Otherwise Apple Maps. */
export const googleMapsEnabled = !!Constants.expoConfig?.extra?.googleMaps;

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
export const StyledMap = forwardRef<StyledMapHandle, { pins: Pin[]; selected: string | null; onSelect: (id: string) => void; bottomInset?: number }>(
  function StyledMap({ pins, selected, onSelect, bottomInset = 200 }, ref) {
    const scheme = useScheme();
    const map = useRef<MapView>(null);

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
        showsUserLocation>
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
