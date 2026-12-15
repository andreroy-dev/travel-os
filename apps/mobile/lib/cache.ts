import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError } from '@/lib/api';

/** Load fresh data, or the last saved copy when the server can't be reached. A refusal (401, 403) is never hidden. */
export async function loadCached<T>(key: string, load: () => Promise<T>): Promise<T> {
  try {
    const fresh = await load();
    await AsyncStorage.setItem(key, JSON.stringify(fresh)).catch(() => undefined);
    return fresh;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
    const saved = await AsyncStorage.getItem(key).catch(() => null);
    if (saved) return JSON.parse(saved) as T;
    throw error;
  }
}
