/**
 * Share card analytics (spec 16). No third-party SDK: events go to the Vyago API
 * (POST /share-cards/events), which checks them against the same allowlist and logs them.
 * Fire and forget: events are queued for a moment and sent in one request; failures are dropped.
 */
import { api } from '@/lib/api';
import { SHARE_CARDS } from '@/lib/flags';

import { batches, cleanProps, type EventProps, type ShareEvent } from './analyticsLogic';

const FLUSH_MS = 1500;

let currentToken: string | null = null;
let queue: { event: ShareEvent; props: EventProps }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** The share screen calls this with the signed-in token (null when signed out). */
export function setAnalyticsToken(token: string | null) {
  currentToken = token;
}

/** Queue one event. Never throws; drops events off the allowlist and anything when signed out. */
export function track(event: ShareEvent, props: Record<string, unknown> = {}) {
  try {
    if (!SHARE_CARDS || !currentToken) return;
    const clean = cleanProps(event, props);
    if (!clean) return;
    queue.push({ event, props: clean });
    if (!timer) timer = setTimeout(flush, FLUSH_MS);
  } catch {
    // analytics never breaks the screen
  }
}

/** Send what is queued now (also called when the share screen closes). */
export function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  const token = currentToken;
  const pending = queue;
  queue = [];
  if (!token || !pending.length) return;
  for (const events of batches(pending)) {
    api('/share-cards/events', { method: 'POST', token, body: { events } }).catch(() => undefined);
  }
}
