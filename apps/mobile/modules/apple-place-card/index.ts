import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type ApplePlace = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  address?: string | null;
  category?: string | null;
  phone?: string | null;
  website?: string | null;
};

type NativeApplePlaceCard = {
  isSupported(): boolean;
  search(query: string, latitude?: number | null, longitude?: number | null, radiusMeters?: number | null): Promise<ApplePlace[]>;
  present(placeId: string): Promise<void>;
  lookAround(placeId: string): Promise<boolean>;
  eta?(fromLat: number, fromLng: number, toLat: number, toLng: number, mode: string): Promise<{ seconds: number; meters: number } | null>;
};

type Point = { latitude: number; longitude: number };

/**
 * Apple's travel time between two points (walking, driving or transit). Free, on the device.
 * Resolves null without the module (older builds, Android, web) or when Apple has no route.
 */
export function appleEta(from: Point, to: Point, mode: 'walking' | 'automobile' | 'transit'): Promise<{ seconds: number; meters: number } | null> {
  if (!native?.eta) return Promise.resolve(null);
  return native.eta(from.latitude, from.longitude, to.latitude, to.longitude, mode).catch(() => null);
}

// Missing in Expo Go, on Android and on the web: callers check `applePlaceCardAvailable()` first.
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeApplePlaceCard>('ApplePlaceCard') : null;

/** True on an iOS 18+ development or store build that includes the module. */
export function applePlaceCardAvailable(): boolean {
  return !!native?.isSupported();
}

/** Apple Maps points of interest for a text query, optionally near a point. Free, no key. */
export function searchApplePlaces(
  query: string,
  near?: { latitude: number; longitude: number; radiusMeters?: number },
): Promise<ApplePlace[]> {
  if (!native) return Promise.resolve([]);
  return native.search(query, near?.latitude ?? null, near?.longitude ?? null, near?.radiusMeters ?? null);
}

/** Opens Apple's street-level imagery (Look Around) at the place. Resolves false where Apple has none. */
export function presentLookAround(placeId: string): Promise<boolean> {
  if (!native) return Promise.resolve(false);
  return native.lookAround(placeId);
}

/** Opens Apple's place card as a sheet: hours, contact details, Apple's own rating where it has one. No photos. */
export function presentApplePlaceCard(placeId: string): Promise<void> {
  if (!native) return Promise.reject(new Error('Apple place card is not available in this build.'));
  return native.present(placeId);
}
