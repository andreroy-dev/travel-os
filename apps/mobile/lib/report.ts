import Constants from 'expo-constants';

import { api } from '@/lib/api';

let currentToken: string | null = null;
let installed = false;
let sent = 0;

/** Send an uncaught error to the API (which logs it and forwards it to the tracker). Never throws. */
export function reportError(error: unknown) {
  if (!currentToken || sent >= 5) return; // signed out, or a crash loop
  sent += 1;
  const e = error instanceof Error ? error : new Error(String(error));
  api('/client-errors', {
    method: 'POST',
    token: currentToken,
    body: {
      message: e.message.slice(0, 500) || 'Unknown error',
      stack: e.stack?.slice(0, 8000) ?? null,
      app_version: Constants.expoConfig?.version ?? null,
    },
  }).catch(() => {});
}

/** Call once when signed in (and with null when signed out). */
export function setReportingToken(token: string | null) {
  currentToken = token;
  if (installed) return;
  installed = true;
  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: Error, fatal?: boolean) => void; setGlobalHandler(h: (e: Error, fatal?: boolean) => void): void } }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => {
    reportError(e);
    previous(e, fatal);
  });
}
