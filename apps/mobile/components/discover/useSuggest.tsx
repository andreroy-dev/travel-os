import { useCallback, useState } from 'react';

import { SuggestSheet } from '@/components/discover/sheets';
import { api } from '@/lib/api';
import { suggestBody, summaryLine, type Listing } from '@/lib/discover';
import type { TravelSpace } from '@/lib/types';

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
      token={token}
      onClose={() => setTarget(null)}
      onSend={async ({ space, slotId, decisionTitle, note }) => {
        if (!token || !target) return;
        await api(`/travel-spaces/${space.id}/suggest`, { token, body: suggestBody(target.listing, target.query, { slotId, decisionTitle, note }) });
        setTarget(null);
        onDone(`Suggested to ${space.title}. The group can vote in Decisions.`);
      }}
    />
  );

  return { open, sheet };
}
