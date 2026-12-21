import { Redirect, useLocalSearchParams } from 'expo-router';

import { ShareScreen } from '@/features/shareCards/screen/ShareScreen';
import { wrappedAvailable } from '@/features/shareCards/wrapped';
import { SHARE_CARDS } from '@/lib/flags';

/** Travel Wrapped share cards for one year. Hidden behind the share-cards flag, like the trip share route. */
export default function WrappedShareRoute() {
  const { year, entry } = useLocalSearchParams<{ year: string; entry?: string }>();
  const y = Number(year);
  if (!SHARE_CARDS || !Number.isInteger(y) || y < 2000 || y > 2100) return <Redirect href="/" />;
  const open = wrappedAvailable(new Date());
  if (!open.available || open.year !== y) return <Redirect href="/" />;
  return <ShareScreen wrappedYear={y} entry={entry ?? 'profile_wrapped'} />;
}
