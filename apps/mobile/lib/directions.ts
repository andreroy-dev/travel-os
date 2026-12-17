import { Linking, Platform } from 'react-native';

type Target = { title: string; latitude?: number | null; longitude?: number | null; address?: string | null };

/** The phone's maps app, with directions to a place. Null when there is nothing to navigate to. */
export function directionsUrl({ title, latitude, longitude, address }: Target): string | null {
  const to = latitude != null && longitude != null ? `${latitude},${longitude}` : address ? encodeURIComponent(address) : null;
  if (!to) return null;
  return Platform.OS === 'ios'
    ? `https://maps.apple.com/?daddr=${to}&q=${encodeURIComponent(title)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${to}`;
}

export async function openDirections(target: Target) {
  const url = directionsUrl(target);
  if (url) await Linking.openURL(url).catch(() => undefined);
}
