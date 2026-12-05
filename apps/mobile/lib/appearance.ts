import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

/**
 * Light and dark mode choice (dark mode wireframe L3).
 *
 * The app follows the phone by default ("System"). Settings › Appearance lets the user force Light or
 * Dark on iPhone and Android alike. The choice is saved with the account preferences and cached on
 * this device so the right scheme shows from the first frame on the next launch.
 */
export type AppearanceChoice = 'auto' | 'light' | 'dark';

const KEY = 'travelos.appearance';

function setScheme(value: 'light' | 'dark' | 'unspecified') {
  // react-native-web has no override; the web build always follows the browser.
  if (typeof Appearance.setColorScheme === 'function') Appearance.setColorScheme(value);
}

export function applyAppearance(choice: AppearanceChoice | null | undefined) {
  const value: AppearanceChoice = choice === 'light' || choice === 'dark' ? choice : 'auto';
  setScheme(value === 'auto' ? 'unspecified' : value);
  void AsyncStorage.setItem(KEY, value).catch(() => undefined);
}

export async function cachedAppearance(): Promise<AppearanceChoice> {
  const value = await AsyncStorage.getItem(KEY).catch(() => null);
  return value === 'light' || value === 'dark' ? value : 'auto';
}

// Apply the cached choice at start-up, before the account preferences arrive.
void cachedAppearance().then((choice) => {
  if (choice !== 'auto') setScheme(choice);
});
