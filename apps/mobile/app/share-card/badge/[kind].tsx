import { Redirect, useLocalSearchParams } from 'expo-router';

import { ShareScreen } from '@/features/shareCards/screen/ShareScreen';
import type { BadgeKind } from '@/features/shareCards/types';
import { SHARE_CARDS } from '@/lib/flags';

const KINDS: readonly BadgeKind[] = ['countries', 'daysAbroad', 'continents'];

/** One badge's cards, opened from Profile › Share. The API answers 404 until the first tier is earned. */
export default function BadgeShareRoute() {
  const { kind, entry } = useLocalSearchParams<{ kind: string; entry?: string }>();
  const k = KINDS.find((x) => x === kind);
  if (!SHARE_CARDS || !k) return <Redirect href="/" />;
  return <ShareScreen badgeKind={k} entry={entry ?? 'profile'} />;
}
