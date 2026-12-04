import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { ApiError, api } from '@/lib/api';

/**
 * Changes made without a connection wait here and are sent when the phone is back online.
 * Every item carries an idempotency key, so a retry after a lost reply never adds it twice.
 */
export type OutboxItem = {
  key: string;
  method: string;
  path: string;
  body: unknown;
  label: string;
  createdAt: string;
  /** Set when the server refused it (not when the phone was offline). */
  error?: string;
};

const STORE = 'outbox:v1';
let items: OutboxItem[] | null = null;
const listeners = new Set<(list: OutboxItem[]) => void>();
let flushing = false;

export function newKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function read(): Promise<OutboxItem[]> {
  if (items) return items;
  const raw = await AsyncStorage.getItem(STORE).catch(() => null);
  items = raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  return items;
}

async function write(next: OutboxItem[]) {
  items = next;
  await AsyncStorage.setItem(STORE, JSON.stringify(next)).catch(() => undefined);
  listeners.forEach((fn) => fn(next));
}

export async function enqueue(item: Omit<OutboxItem, 'createdAt'>) {
  const list = await read();
  if (list.some((existing) => existing.key === item.key)) return;
  await write([...list, { ...item, createdAt: new Date().toISOString() }]);
}

export async function discard(key: string) {
  await write((await read()).filter((item) => item.key !== key));
}

/** Send what is waiting, oldest first. Stops at the first sign the phone is still offline. */
export async function flushOutbox(token: string): Promise<{ sent: number; left: number }> {
  if (flushing) return { sent: 0, left: (await read()).length };
  flushing = true;
  let sent = 0;
  try {
    for (const item of [...(await read())]) {
      if (item.error) continue;
      try {
        await api(item.path, { method: item.method, token, body: item.body, headers: { 'Idempotency-Key': item.key } });
        await discard(item.key);
        sent += 1;
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) break;
        if (e instanceof ApiError && e.status >= 500) break;
        const message = e instanceof ApiError ? e.message : 'Could not send this change.';
        await write((await read()).map((it) => (it.key === item.key ? { ...it, error: message } : it)));
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, left: (await read()).length };
}

/** Clear the refusal on one item so it is tried again. */
export async function retryItem(key: string) {
  await write((await read()).map((it) => (it.key === key ? { ...it, error: undefined } : it)));
}

export function useOutbox(): OutboxItem[] {
  const [list, setList] = useState<OutboxItem[]>([]);
  useEffect(() => {
    let active = true;
    void read().then((value) => active && setList(value));
    listeners.add(setList);
    return () => {
      active = false;
      listeners.delete(setList);
    };
  }, []);
  return list;
}
