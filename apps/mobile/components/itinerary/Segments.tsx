/** The two- or three-way switch used by the trip's map and itinerary. */
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { tap } from '@/lib/haptics';

export function Segments<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  useScheme();
  return (
    <View accessibilityRole="tablist" style={[styles.track, style]}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <PressableScale
            key={option.value}
            onPress={() => {
              tap();
              onChange(option.value);
            }}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: on }}
            style={[styles.item, on && styles.on]}>
            <Text style={[styles.label, on && { color: theme.mintInk }]} numberOfLines={1}>
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = createStyles(() => ({
  track: { flexDirection: 'row', backgroundColor: theme.segmentTrack, borderRadius: 22, padding: 4 },
  item: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, paddingHorizontal: 6 },
  on: { backgroundColor: theme.mint },
  label: { ...text.label, fontSize: 13, color: theme.muted },
}));
