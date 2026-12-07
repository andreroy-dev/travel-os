import { SymbolView } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { Linking, Text, View } from 'react-native';

import { createStyles, useScheme } from '@/components/theme';
import { Badge, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { putStash, type Listing } from '@/lib/discover';
import type { Slot } from '@/lib/types';

type Router = ReturnType<typeof useRouter>;

/** "Maya suggested we do this on Fri 12 Jun" (or "Vyago drafted this for …"). */
export function suggestedLine(slot: Slot): string {
  const who = slot.suggested_by ?? 'Someone';
  const when = slot.day ? ` on ${prettyDay(slot.day)}` : '';
  return slot.source === 'assistant' ? `Vyago drafted this${when ? ` for${when.slice(3)}` : ''}` : `${who} suggested we do this${when}`;
}

/** Where a decision is: Proposed, Voted (everyone has voted), Confirmed (not booked), Booked, or a no. */
export function decisionState(slot: Slot): { label: string; tone: 'moss' | 'danger' | 'clay' | 'muted' } {
  if (slot.status === 'booked') return { label: 'Booked', tone: 'moss' };
  if (slot.status === 'decided') return { label: 'Confirmed', tone: 'moss' };
  if (slot.status === 'declined') return { label: 'Not going', tone: 'muted' };
  if (slot.voters > 0 && slot.voted >= slot.voters) return { label: 'Voted', tone: 'moss' };
  return { label: 'Proposed', tone: 'muted' };
}

/** Open the tile's full detail exactly as Discover shows it. Returns false when the tile kept no listing. */
export function openTile(router: Router, slot: Slot): boolean {
  const listing = slot.listing as Listing | null | undefined;
  if (!listing?.name) return false;
  const id = putStash({ listing, listings: [listing], query: null });
  const flight = listing.kind === 'flight' || (listing as { tab?: string }).tab === 'flight';
  router.push({ pathname: flight ? '/discover/flight' : '/discover/listing', params: { id } });
  return true;
}

/** On an itinerary row: Confirmed + Not booked, or Booked + its reference (wireframe 7). */
export function TileState({ slot, booked }: { slot: Slot | undefined; booked: boolean }) {
  useScheme();
  const isBooked = booked || slot?.status === 'booked';
  const ref = slot?.booking?.confirmation_reference;
  return (
    <View style={{ gap: 4 }}>
      {slot ? <Text style={styles.rowBy}>{suggestedLine(slot)}</Text> : null}
      <View style={styles.stateRow}>
        {isBooked ? <SymbolView name="checkmark" size={11} tintColor={theme.mossDeep} /> : null}
        <Badge label={isBooked ? 'Booked' : 'Confirmed'} tone="moss" />
        {isBooked ? (ref ? <Badge label={`Ref ${ref}`} tone="muted" /> : null) : <Badge label="Not booked" tone="danger" />}
        <Text style={styles.rowHint}>Details ›</Text>
      </View>
    </View>
  );
}

/** Open the provider and remember the click, so the app can ask "Did you book?" later. */
export async function openProvider(token: string | null, slot: Slot) {
  const option = slot.options[0];
  if (!option?.url) return;
  try {
    await api(`/slots/${slot.id}/options/${option.id}/open`, { method: 'POST', token, body: {} });
  } catch {
    // Opening the link matters more than remembering it.
  }
  void Linking.openURL(option.url);
}


const styles = createStyles(() => ({
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rowBy: { color: theme.muted, fontSize: 12 },
  rowHint: { fontSize: 12, color: theme.muted },
}));
