import { useEffect, useState } from 'react';

import { api } from '@/lib/api';

type Answer = { username: string; available: boolean; reason?: string | null };
export type UsernameState = { state: 'idle' | 'checking' | 'available' | 'refused' | 'failed'; username: string; reason?: string | null };

export function cleanUsername(value: string): string {
  return value.trim().replace(/^@/, '').toLowerCase();
}

/** Checks a username as it is typed. `current` is the one they already have, which needs no check. */
export function useUsernameCheck(token: string, value: string, current?: string | null): UsernameState {
  const wanted = cleanUsername(value);
  const skip = !wanted || wanted === current;
  // Kept with the text that was asked about, so an old answer never shows for new text.
  const [result, setResult] = useState<{ asked: string; answer: Answer | null } | null>(null);

  useEffect(() => {
    if (skip) return;
    let active = true;
    const timer = setTimeout(() => {
      setResult(null);
      api<Answer>(`/users/username-check?name=${encodeURIComponent(wanted)}`, { token })
        .then((answer) => active && setResult({ asked: wanted, answer }))
        .catch(() => active && setResult({ asked: wanted, answer: null }));
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [wanted, skip, token]);

  if (skip) return { state: 'idle', username: wanted };
  if (result?.asked !== wanted) return { state: 'checking', username: wanted };
  if (!result.answer) return { state: 'failed', username: wanted };
  return { state: result.answer.available ? 'available' : 'refused', username: wanted, reason: result.answer.reason };
}

/** A free username the server suggests from the name or email we hold. */
export async function suggestUsername(token: string): Promise<string> {
  return api<Answer>('/users/username-check', { token }).then((hint) => hint.username ?? '').catch(() => '');
}
