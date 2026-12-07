import { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useScheme } from '@/components/theme';
import { theme } from '@/components/ui';

export type Pin = { id: string; label: string; latitude: number; longitude: number };
export type StyledMapHandle = { focus: (pin: Pin) => void };
export const googleMapsEnabled = false;

/** Native maps don't run in the browser; the cards below the map still work. */
export const StyledMap = forwardRef<StyledMapHandle, { pins: Pin[]; selected: string | null; onSelect: (id: string) => void; bottomInset?: number }>(
  function StyledMap() {
    useScheme();
    return (
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: theme.mossSoft }]}>
        <Text style={{ color: theme.muted }}>The map opens in the iPhone and Android app.</Text>
      </View>
    );
  },
);
