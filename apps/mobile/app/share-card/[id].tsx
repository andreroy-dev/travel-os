import { Redirect, useLocalSearchParams } from 'expo-router';

import { ShareScreen } from '@/features/shareCards/screen/ShareScreen';
import { SHARE_CARDS } from '@/lib/flags';

/** Trip share cards. Hidden behind the share-cards flag (on in dev, off in builds unless EXPO_PUBLIC_SHARE_CARDS is set). */
export default function ShareCardRoute() {
  const { id, entry } = useLocalSearchParams<{ id: string; entry?: string }>();
  if (!SHARE_CARDS || !id) return <Redirect href="/" />;
  return <ShareScreen tripId={id} entry={entry} />;
}
