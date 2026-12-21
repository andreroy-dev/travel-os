import { Redirect, useLocalSearchParams } from 'expo-router';

import { ShareScreen } from '@/features/shareCards/screen/ShareScreen';
import { SHARE_CARDS } from '@/lib/flags';

/** A New Country card on its own, opened from Profile › Share. */
export default function CountryShareRoute() {
  const { code, entry } = useLocalSearchParams<{ code: string; entry?: string }>();
  if (!SHARE_CARDS || !code || !/^[A-Za-z]{2}$/.test(code)) return <Redirect href="/" />;
  return <ShareScreen countryCode={code.toUpperCase()} entry={entry ?? 'profile'} />;
}
