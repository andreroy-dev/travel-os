import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

/**
 * Opens a booking site's link outside Vyago. When the site's app is installed and claims the
 * link (iOS universal links, Android app links), the app opens on that page; otherwise the
 * phone's browser does. An in-app browser would never hand over to the site's app.
 */
export async function openOutside(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    await WebBrowser.openBrowserAsync(url);
  }
}
