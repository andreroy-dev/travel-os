import { useCallback, useState } from 'react';

import { DECISION_KINDS, SuggestSheet, decisionKindFor } from '@/components/discover/sheets';
import { api } from '@/lib/api';
import { useCurrentTrip } from '@/lib/currentTrip';
import { suggestBody, suggestTab, summaryLine, type Listing } from '@/lib/discover';
import type { Slot, TravelSpace, TripCity } from '@/lib/types';

/**
 * The "Suggest to a trip" flow, opened from a listing's detail page (and Compare).
 * `open(listing, query)` shows the sheet; `sheet` renders it. The tile joins an existing decision of
 * the same type, or starts a new one.
 */
export function useSuggest({ token, defaultSpaceId, onDone }: { token: string | null; defaultSpaceId: string | null; onDone: (message: string) => void }) {
  const [target, setTarget] = useState<{ listing: Listing; query: Record<string, unknown> | null; mode: 'decide' | 'itinerary' } | null>(null);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [locked, setLocked] = useState(false);
  // Discover searches one trip: null follows the next trip with a destination, '' means "anywhere".
  const [currentTrip] = useCurrentTrip();

  const open = useCallback(
    (listing: Listing, query: Record<string, unknown> | null, mode: 'decide' | 'itinerary' = 'decide') => {
      setTarget({ listing, query, mode });
      if (token) {
        api<TravelSpace[]>('/travel-spaces', { token })
          .then((all) => {
            const today = new Date().toISOString().slice(0, 10);
            const live = all.filter((s) => s.status !== 'archived' && (!s.end_date || s.end_date >= today));
            live.sort((a, b) => Number(b.id === defaultSpaceId) - Number(a.id === defaultSpaceId) || (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
            const withPlace = live.filter((s) => s.destination_name);
            const pinned = currentTrip === '' ? null : ((currentTrip ? withPlace.find((s) => s.id === currentTrip) : null) ?? withPlace[0] ?? null);
            setLocked(pinned !== null);
            setSpaces(pinned ? [pinned] : live);
          })
          .catch(() => {});
      }
    },
    [token, defaultSpaceId, currentTrip],
  );

  const loadDecisions = useCallback((spaceId: string) => api<Slot[]>(`/travel-spaces/${spaceId}/slots`, { token }), [token]);
  const loadCities = useCallback((spaceId: string) => api<TripCity[]>(`/travel-spaces/${spaceId}/cities`, { token }), [token]);
  const kind = target ? decisionKindFor(suggestTab(target.listing, target.query)) : 'stay';

  const sheet = (
    <SuggestSheet
      visible={target !== null}
      listing={target?.listing ?? null}
      line={target ? summaryLine(target.listing) : ''}
      kind={kind}
      spaces={spaces}
      defaultSpaceId={defaultSpaceId}
      locked={locked}
      mode={target?.mode ?? 'decide'}
      loadDecisions={loadDecisions}
      loadCities={loadCities}
      onClose={() => setTarget(null)}
      onSend={async ({ space, slotId, newTitle, city, note, day }) => {
        if (!token || !target) return;
        if (target.mode === 'itinerary') {
          await api(`/travel-spaces/${space.id}/itinerary/items`, {
            token,
            body: { title: target.listing.name.slice(0, 200), tab: suggestTab(target.listing, target.query), listing: target.listing, day },
          });
          setTarget(null);
          onDone(`Added to the itinerary in ${space.title}.`);
          return;
        }
        let id = slotId;
        if (!id && newTitle) {
          const made = await api<Slot>(`/travel-spaces/${space.id}/slots`, { token, body: { title: newTitle, kind, ...(kind !== 'transport' && city ? { city } : {}) } });
          id = made.id;
        }
        const label = DECISION_KINDS.find((k) => k.kind === kind)?.label.toLowerCase() ?? 'decision';
        await api(`/travel-spaces/${space.id}/suggest`, { token, body: suggestBody(target.listing, target.query, { slotId: id, note }) });
        setTarget(null);
        onDone(`Added to the ${label} decision in ${space.title}. The group can vote on it now.`);
      }}
    />
  );

  return { open, sheet };
}
