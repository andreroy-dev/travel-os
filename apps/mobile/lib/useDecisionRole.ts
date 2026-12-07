import { useCallback, useState } from 'react';

import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Member } from '@/lib/types';

/** The caller's token, id and role on one trip, for the decision screens. */
export function useDecisionRole(spaceId: string | undefined) {
  const { token, user } = useSession();
  const [role, setRole] = useState<string>('viewer');
  const loadRole = useCallback(async () => {
    if (!token || !spaceId) return;
    const m = await api<Member[]>(`/travel-spaces/${spaceId}/members`, { token });
    setRole(m.find((x) => x.is_you)?.role ?? 'viewer');
  }, [token, spaceId]);
  return { token, meId: user?.id ?? null, role, loadRole };
}
