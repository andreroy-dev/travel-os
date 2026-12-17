import { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { theme } from '@/components/ui';
import { useScheme } from '@/components/theme';

export type MapPoint = {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  latitude: number;
  longitude: number;
  order?: number;
  address?: string | null;
  starts_on?: string | null;
  state?: 'done' | 'now' | 'later';
};
export type TripMapHandle = { focus: (point: MapPoint) => void };
export const pinColor: Record<string, string> = { booking: '#0f6e56', place: '#f07b4a', photo: '#5b6ee1', item: '#0f6e56' };

/** Native maps don't run in the browser; the list below the map still works. */
export const TripMap = forwardRef<TripMapHandle, { points: MapPoint[]; selected: string | null; onSelect: (id: string) => void; centre?: { latitude: number; longitude: number } | null; compact?: boolean; bottomInset?: number }>(
  function TripMap() {
    useScheme();
    return (
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: theme.mossSoft }]}>
        <Text style={{ color: theme.muted }}>The map opens in the iPhone and Android app.</Text>
      </View>
    );
  },
);
