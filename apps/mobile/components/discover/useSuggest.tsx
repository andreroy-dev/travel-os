import { useCallback, useState } from 'react';

import { SuggestSheet } from '@/components/discover/sheets';
import { api } from '@/lib/api';
import { suggestBody, summaryLine, type Listing } from '@/lib/discover';
import { prettyDay } from '@/lib/dates';
import type { TravelSpace } from '@/lib/types';

/** The day this result is for: a flight's or event's own date, else the search's start date. */
function searchDay(listing: Listing | null, query: Record<string, unknown> | null): string | null {
  const own = typeof listing?.start_at === 'string' ? listing.start_at.slice(0, 10) : null;
  const asked = typeof query?.start_date === 'string' ? query.start_date.slice(0, 10) : null;
  return own || asked || null;
}

/**
 * The C1 "Suggest to a trip" flow, shared by the results, the detail screen and Compare.
 * `open(listing, query)` shows the sheet; `sheet` renders it.
 */
export function useSuggest({ token, defaultSpaceId, onDone }: { token: string | null; defaultSpaceId: string | null; onDone: (message: string) => void }) {
  const [target, setTarget] = useState<{ listing: Listing; query: Record<string, unknown> | null } | null>(null);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);

  const open = useCallback(
    (listing: Listing, query: Record<string, unknown> | null) => {
      setTarget({ listing, query });
      if (token) {
        api<TravelSpace[]>('/travel-spaces', { token })
          .then((all) => {
            const today = new Date().toISOString().slice(0, 10);
            const live = all.filter((s) => s.status !== 'archived' && (!s.end_date || s.end_date >= today));
            // The trip being browsed first, then by start date.
            live.sort((a, b) => Number(b.id === defaultSpaceId) - Number(a.id === defaultSpaceId) || (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
            setSpaces(live);
          })
          .catch(() => {});
      }
    },
    [token, defaultSpaceId],
  );

  const sheet = (
    <SuggestSheet
      visible={target !== null}
      listing={target?.listing ?? null}
      line={target ? summaryLine(target.listing) : ''}
      spaces={spaces}
      defaultSpaceId={defaultSpaceId}
      defaultDay={searchDay(target?.listing ?? null, target?.query ?? null)}
      onClose={() => setTarget(null)}
      onSend={async ({ space, day, note }) => {
        if (!token || !target) return;
        await api(`/travel-spaces/${space.id}/suggest`, { token, body: suggestBody(target.listing, target.query, { day, note }) });
        setTarget(null);
        onDone(`Suggested ${day ? `for ${prettyDay(day)} ` : ''}in ${space.title}. It's on the Decisions tab for the group.`);
      }}
    />
  );

  return { open, sheet };
}
