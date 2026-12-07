import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CurrencyPicker } from '@/components/Pickers';
import { Button, Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { currencyByCode } from '@/lib/currencies';
import { success } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

/** Home currency. Picking only changes the draft; nothing is stored until Save is pressed. */
export default function CurrencyScreen() {
  useScheme();
  const { token } = useSession();
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<Preferences>('/preferences', { token })
        .then((p) => {
          setSaved(p.home_currency);
          setDraft((current) => current ?? p.home_currency);
        })
        .catch(() => setError('Could not load your currency.'));
    }, [token]),
  );

  async function save() {
    if (!token || !draft) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api<Preferences>('/preferences', { method: 'PUT', token, body: { home_currency: draft } });
      setSaved(next.home_currency);
      setDraft(next.home_currency);
      setDone(true);
      success();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your currency.');
    } finally {
      setBusy(false);
    }
  }

  const chosen = draft ? currencyByCode(draft) : null;
  const changed = !!draft && draft !== saved;
  return (
    <Screen>
      <Title>Home currency</Title>
      <Muted>Prices and totals show in this currency. It stays exactly as you save it until you change it and save again.</Muted>
      <ErrorNote message={error} />
      <Card>
        <Pressable onPress={() => { setDone(false); setOpen(true); }} style={styles.row} accessibilityRole="button">
          <Text style={styles.label}>Currency</Text>
          <Text style={styles.value}>{`${chosen?.flag ?? ''} ${chosen?.code ?? draft ?? '…'}`.trim()}</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
        <View>
          <Muted>{done && !changed ? `Saved. Your home currency is ${saved}.` : changed ? `Saved currency is still ${saved}. Press Save to switch to ${draft}.` : `Saved: ${saved ?? '…'}`}</Muted>
        </View>
      </Card>
      <Button label="Save" busy={busy} onPress={changed ? save : () => undefined} tone={changed ? undefined : 'quiet'} />
      <CurrencyPicker value={draft ?? 'USD'} opened={open} onClose={() => setOpen(false)} onChange={setDraft} />
    </Screen>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  label: { flex: 1, color: theme.ink, fontWeight: '700', fontSize: 16 },
  value: { color: theme.muted, fontSize: 15 },
  chevron: { color: theme.muted, fontSize: 20 },
}));
