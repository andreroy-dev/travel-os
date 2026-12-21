import { Alert } from 'react-native';

import { ApiError, api } from '@/lib/api';

/** Shown when new dates would throw away a plan laid out for the old days. */
export const DATE_CHANGE_WARNING =
  'Hey, you already have an itinerary in place for this. Are you sure you want to change your dates?';

function confirmDateChange(): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert('Change your dates?', `${DATE_CHANGE_WARNING}\n\nYour current itinerary and what Vyago knows about it will be cleared. Bookings stay.`, [
      { text: 'Keep dates', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Change dates', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

/**
 * PATCH a trip. If the API says the new dates would replace an existing itinerary, ask first and
 * send it again with clear_itinerary. Resolves false when the traveller kept the old dates.
 */
export async function patchTrip(spaceId: string, token: string, body: Record<string, unknown>): Promise<boolean> {
  try {
    await api(`/travel-spaces/${spaceId}`, { method: 'PATCH', token, body });
    return true;
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 409 && err.code === 'itinerary_exists')) throw err;
    if (!(await confirmDateChange())) return false;
    await api(`/travel-spaces/${spaceId}`, { method: 'PATCH', token, body: { ...body, clear_itinerary: true } });
    return true;
  }
}
