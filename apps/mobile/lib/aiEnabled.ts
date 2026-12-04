import { useEffect, useState } from 'react';

import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';

/**
 * Whether AI features are on for this person (the `ai_enabled` preference from GET /preferences).
 * Shared across screens so turning AI off in Privacy hides every AI entry point at once.
 * Until the server answers, AI entry points stay visible (the server default is on).
 */
let current: boolean | null = null;
let loadedFor: string | null = null;
const listeners = new Set<(value: boolean) => void>();

export function setAiEnabled(value: boolean) {
  current = value;
  listeners.forEach((listener) => listener(value));
}

export function useAiEnabled(): boolean {
  const { token } = useSession();
  const [value, setValue] = useState<boolean>(current ?? true);
  useEffect(() => {
    listeners.add(setValue);
    return () => {
      listeners.delete(setValue);
    };
  }, []);
  useEffect(() => {
    if (!token || loadedFor === token) return;
    loadedFor = token;
    api<Preferences>('/preferences', { token })
      .then((p) => setAiEnabled(p.ai_enabled !== false))
      .catch(() => {
        loadedFor = null;
      });
  }, [token]);
  return value;
}
