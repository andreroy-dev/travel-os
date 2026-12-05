import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';

/**
 * Light and dark mode choice (dark mode wireframe L3).
 *
 * The app follows the phone by default. Only Android offers an in-app override (the Appearance
 * screen); on iPhone the app always follows Settings › Display & Brightness, as Apple recommends, so
 * any saved choice is ignored there. The choice is saved with the account preferences and cached on
 * this device so the right scheme shows from the first frame on the next launch.
 */
export type AppearanceChoice = 'auto' | 'light' | 'dark';

const KEY = 'travelos.appearance';

/** Whether this platform offers the in-app choice. */
export const appearanceChoiceAvailable = Platform.OS === 'android';

export function applyAppearance(choice: AppearanceChoice | null | undefined) {
  if (!appearanceChoiceAvailable) {
    Appearance.setColorScheme('unspecified');
    return;
  }
  const value: AppearanceChoice = choice === 'light' || choice === 'dark' ? choice : 'auto';
  Appearance.setColorScheme(value === 'auto' ? 'unspecified' : value);
  void AsyncStorage.setItem(KEY, value).catch(() => undefined);
}

export async function cachedAppearance(): Promise<AppearanceChoice> {
  const value = await AsyncStorage.getItem(KEY).catch(() => null);
  return value === 'light' || value === 'dark' ? value : 'auto';
}

// Apply the cached choice at start-up, before the account preferences arrive.
if (appearanceChoiceAvailable) {
  void cachedAppearance().then((choice) => {
    if (choice !== 'auto') Appearance.setColorScheme(choice);
  });
}
