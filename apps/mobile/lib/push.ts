import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from '@/lib/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Send this phone's push token to the server. Never throws.
 * The system permission prompt only shows when `ask` is true, which is the priming screen after the
 * first trip (UI/UX plan 7). At launch the app registers only if permission was already given.
 */
export async function registerForPush(token: string, enabled: boolean, ask = false): Promise<boolean> {
  if (!enabled || Platform.OS === 'web') return false;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const permission =
      current.status === 'granted' || !ask ? current : await Notifications.requestPermissionsAsync();
    if (permission.status !== 'granted') return false;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return true;
    const pushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api('/push-tokens', { method: 'POST', token, body: { token: pushToken, platform: Platform.OS } });
    return true;
  } catch {
    // Simulators and Expo Go without credentials cannot get a token; that is fine.
    return false;
  }
}

/** True when the system has not asked about notifications yet, so the priming screen is worth showing. */
export async function pushNotAskedYet(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    return current.status === 'undetermined' && current.canAskAgain !== false;
  } catch {
    return false;
  }
}
