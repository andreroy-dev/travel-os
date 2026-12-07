import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';

import { Button, Card, ErrorNote, Muted, Screen, Title } from '@/components/ui';
import { api, apiUrl } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { TravelSpace } from '@/lib/types';
import { useScheme } from '@/components/theme';

export default function ExportCalendarScreen() {
  useScheme();
  const { token } = useSession();
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<TravelSpace[]>('/travel-spaces', { token }).then(setSpaces).catch(() => setError('Could not load your trips.'));
    }, [token]),
  );

  async function exportCalendar(space: TravelSpace) {
    if (!token) return;
    setBusy(space.id);
    setError(null);
    try {
      const response = await fetch(apiUrl(`/travel-spaces/${space.id}/calendar.ics`), { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('export');
      const target = `${FileSystem.cacheDirectory}${space.title.replace(/[^\w-]+/g, '_') || 'trip'}.ics`;
      await FileSystem.writeAsStringAsync(target, await response.text());
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(target, { mimeType: 'text/calendar', UTI: 'public.calendar-event' });
      else setError('Sharing is not available on this device.');
    } catch {
      setError('Could not export that trip.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Title>Export calendar</Title>
      <Muted>Download a trip as an .ics file for Apple Calendar, Google Calendar or Outlook.</Muted>
      <ErrorNote message={error} />
      <Card>
        {spaces.length === 0 ? <Muted>No trips yet.</Muted> : null}
        {spaces.map((space) => (
          <Button key={space.id} label={space.title} tone="quiet" busy={busy === space.id} onPress={() => void exportCalendar(space)} />
        ))}
      </Card>
    </Screen>
  );
}
