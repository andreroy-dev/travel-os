import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { TravelProfile } from '@/components/TravelProfile';
import { Button, Card, ErrorNote, Field, Muted, Screen, Title } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';
import { useScheme } from '@/components/theme';

/** Language, time zone and the travel details. The onboarding questions will join this page later. */
export default function DetailsScreen() {
  useScheme();
  const { token } = useSession();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [airport, setAirport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<Preferences>('/preferences', { token })
        .then(setPrefs)
        .catch(() => setError('Could not load your details.'));
    }, [token]),
  );

  async function saveAirport() {
    if (!token) return;
    setBusy(true);
    try {
      setPrefs(await api<Preferences>('/preferences', { method: 'PUT', token, body: { nearest_airport: (airport ?? '').trim().toUpperCase().slice(0, 3) || null } }));
      setAirport(null);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that.');
    } finally {
      setBusy(false);
    }
  }

  if (!token || !prefs) return <Screen>{error ? <ErrorNote message={error} /> : <Muted>Loading…</Muted>}</Screen>;
  return (
    <Screen>
      <Title>Language, time zone and details</Title>
      <ErrorNote message={error} />
      <TravelProfile token={token} prefs={prefs} onSaved={setPrefs} onError={setError} />
      <Card>
        <Field label="Home airport" value={airport ?? prefs.nearest_airport ?? ''} onChangeText={(v) => setAirport(v.toUpperCase())} placeholder="Three letters, e.g. DEL" />
        <Muted>Flight searches start from here.</Muted>
        {airport !== null ? <Button label="Save airport" busy={busy} onPress={saveAirport} /> : null}
      </Card>
    </Screen>
  );
}
