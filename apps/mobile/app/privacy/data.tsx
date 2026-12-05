import { useState } from 'react';
import { Platform, Share, Text } from 'react-native';

import { Button, Card, ErrorNote, Field, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { useSession } from '@/lib/session';
import { useScheme } from '@/components/theme';

/** Your data: export a copy, or delete the account after typing DELETE. */
export default function YourDataScreen() {
  useScheme();
  const { token, signOut } = useSession();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportData() {
    if (!token) return;
    setBusy('export');
    try {
      const json = JSON.stringify(await api<unknown>('/users/me/export', { token }), null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'travel-os-export.json';
        link.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: 'Travel OS export', message: json });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export your data.');
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!token || typed !== 'DELETE') return;
    const ok = await confirmAction('Delete your account?', 'Your account and all its data will be deleted now. This cannot be undone.', 'Delete account');
    if (!ok) return;
    setBusy('delete');
    try {
      await api('/users/me', { method: 'DELETE', token });
      await signOut();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete your account.');
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Title>Your data</Title>
      <ErrorNote message={error} />
      <Card>
        <Text style={{ color: theme.ink, fontSize: 17, fontWeight: '800' }}>Export a copy</Text>
        <Muted>Everything we hold about you, as a JSON file, including document numbers in readable form.</Muted>
        <Button label={busy === 'export' ? 'Exporting…' : 'Export as JSON'} onPress={() => void exportData()} busy={busy === 'export'} />
      </Card>
      <Card>
        <Text style={{ color: theme.danger, fontSize: 17, fontWeight: '800' }}>Delete my account</Text>
        <Muted>Deletes your trips, bookings, documents and files, assistant history and photos you shared, and disconnects Gmail. It cannot be undone.</Muted>
        <Field label="Type DELETE to confirm" value={typed} onChangeText={setTyped} />
        <Button label="Delete my account" tone="quiet" onPress={() => void remove()} busy={busy === 'delete'} />
      </Card>
    </Screen>
  );
}
