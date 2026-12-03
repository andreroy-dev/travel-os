import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';

/**
 * Leave a trip you were added to. Asks once to confirm, then whether the photos you shared
 * should go with you. Resolves true once you have left (the trip disappears from your app).
 */
export async function leaveTrip(token: string, spaceId: string): Promise<boolean> {
  if (!(await confirmAction('Leave this trip?', 'It will be removed from your app and you will lose access.', 'Leave'))) return false;
  const removePhotos = await confirmAction(
    'Take your photos with you?',
    'Remove the photos you shared from this trip, or leave them for the others to keep.',
    'Remove my photos',
  );
  await api(`/travel-spaces/${spaceId}/leave?remove_my_photos=${removePhotos}`, { method: 'POST', token });
  return true;
}
