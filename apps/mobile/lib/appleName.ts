import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'travelos.apple-name';

export type AppleName = { first: string; last: string };

/** Apple shares the name only the first time someone signs in, so keep it until it is saved to their account. */
export async function keepAppleName(name: AppleName): Promise<void> {
  if (Platform.OS === 'web' || (!name.first && !name.last)) return;
  await SecureStore.setItemAsync(KEY, JSON.stringify(name)).catch(() => undefined);
}

export async function readAppleName(): Promise<AppleName | null> {
  if (Platform.OS === 'web') return null;
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    return stored ? (JSON.parse(stored) as AppleName) : null;
  } catch {
    return null;
  }
}

export async function clearAppleName(): Promise<void> {
  if (Platform.OS === 'web') return;
  await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
