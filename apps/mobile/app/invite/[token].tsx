import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { ApiError, api } from '@/lib/api';
import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { success } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { InvitePreview } from '@/lib/types';
import { useScheme } from '@/components/theme';

export default function InviteScreen() {
  useScheme();
  const { token: code } = useLocalSearchParams<{ token: string }>();
  const { token } = useSession();
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token || !code) return;
    api<InvitePreview>(`/invites/${code}`, { token })
      .then(setPreview)
      .catch((e) =>
        setError(
          e instanceof ApiError && e.status === 410
            ? e.message || 'This invite has expired or was revoked. Ask for a new link.'
            : e instanceof ApiError && e.status === 404
              ? 'We could not find that invite.'
              : 'Could not load the invite.',
        ),
      );
  }, [code, token]);

  async function accept() {
    setBusy(true);
    try {
      const out = await api<{ travel_space_id: string }>(`/invites/${code}/accept`, { method: 'POST', token });
      success();
      router.replace(`/spaces/${out.travel_space_id}` as never);
    } catch {
      setError('Could not join this trip. Try again.');
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Trip invite</Title>
      <ErrorNote message={error} />
      {preview ? (
        <Card>
          <Text style={{ color: theme.ink, fontSize: 18, fontWeight: '700' }}>{preview.trip_title}</Text>
          <Muted>
            {`${preview.invited_by ?? 'Someone'} invited ${preview.invitee_name ?? 'you'} to this trip. You join as a viewer; the owner can let you edit or vote once you're in.`}
          </Muted>
          {preview.already_member ? (
            <Button label="Open trip" onPress={() => void accept()} busy={busy} />
          ) : (
            <Button label="Join trip" onPress={() => void accept()} busy={busy} />
          )}
        </Card>
      ) : null}
      <Button label="Not now" tone="quiet" onPress={() => router.replace('/(tabs)' as never)} />
    </Screen>
  );
}
