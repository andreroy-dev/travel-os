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

/** Ask for permission (once) and send this phone's push token to the server. Never throws. */
export async function registerForPush(token: string, enabled: boolean): Promise<void> {
  if (!enabled || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const permission = current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
    if (permission.status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    const pushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api('/push-tokens', { method: 'POST', token, body: { token: pushToken, platform: Platform.OS } });
  } catch {
    // Simulators and Expo Go without credentials cannot get a token; that is fine.
  }
}
