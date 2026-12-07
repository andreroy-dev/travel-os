import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * The trip (travel space) picked on Home or Discover. Both screens read and write this one
 * value, so changing the trip on one changes it on the other. It survives restarts.
 * null follows the current or next trip; '' is Discover's "anywhere" (Home treats it as null).
 */
const KEY = 'currentTrip';
let value: string | null = null;
const listeners = new Set<() => void>();

AsyncStorage.getItem(KEY)
  .then((saved) => {
    if (saved !== null && value === null) set(saved === 'null' ? null : saved);
  })
  .catch(() => undefined);

function set(next: string | null) {
  if (next === value) return;
  value = next;
  listeners.forEach((fn) => fn());
}

export function setCurrentTrip(next: string | null) {
  set(next);
  AsyncStorage.setItem(KEY, next === null ? 'null' : next).catch(() => undefined);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useCurrentTrip(): [string | null, (next: string | null) => void] {
  const current = useSyncExternalStore(subscribe, () => value);
  return [current, setCurrentTrip];
}
