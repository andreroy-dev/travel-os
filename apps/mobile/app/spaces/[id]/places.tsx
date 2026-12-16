/** Saved places for one trip (Vyago redesign v1): opened from the trip space's More menu. */
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TripPageHeader } from '@/components/itinerary/parts';
import { useTrip } from '@/components/itinerary/useTrip';
import { SpacePlaces } from '@/components/SpacePlaces';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { goBack } from '@/lib/nav';
import { useSession } from '@/lib/session';

export default function TripPlacesScreen() {
  useScheme();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = String(rawId);
  const { token } = useSession();
  const insets = useSafeAreaInsets();
  const { space } = useTrip(id, token);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TripPageHeader title="Saved places" sub={space?.title} onBack={goBack} />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        {token ? <SpacePlaces spaceId={id} token={token} start={space?.start_date} end={space?.end_date} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.paper },
  body: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
}));
