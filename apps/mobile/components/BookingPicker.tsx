import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Muted, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { createStyles, useScheme } from '@/components/theme';

export type Bookable = {
  id: string;
  category: string;
  provider: string;
  confirmation_reference: string | null;
  starts_at: string | null;
  ends_at: string | null;
  location_label: string | null;
  price_amount: string | null;
  price_currency: string | null;
  likely: boolean;
};

/** Pick which of the trip's bookings is this decision, instead of pasting an id. Likely matches come first. */
export function BookingPicker({ token, slotId, busy, onPick }: { token: string | null; slotId: string; busy: boolean; onPick: (b: Bookable) => void }) {
  useScheme();
  const [rows, setRows] = useState<Bookable[] | null>(null);

  useEffect(() => {
    if (!token) return;
    api<Bookable[]>(`/slots/${slotId}/bookable`, { token })
      .then((r) => setRows([...r].sort((a, b) => Number(b.likely) - Number(a.likely))))
      .catch(() => setRows([]));
  }, [token, slotId]);

  if (rows === null) return <Muted>Loading bookings…</Muted>;
  if (rows.length === 0) return <Muted>No bookings on this trip to link yet. Add one or import a confirmation, then come back.</Muted>;
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>Which booking is this?</Text>
      {rows.map((b) => (
        <PressableScale key={b.id} onPress={() => !busy && onPick(b)} style={[styles.row, b.likely && styles.likely]}>
          <Text style={styles.name}>{`${b.provider} · ${b.category.replace('_', ' ')}`}</Text>
          <Muted>
            {[
              b.starts_at ? `${prettyDay(b.starts_at)}${b.ends_at ? ` → ${prettyDay(b.ends_at)}` : ''}` : null,
              b.location_label,
              b.price_amount ? `${b.price_amount} ${b.price_currency ?? ''}`.trim() : null,
              b.confirmation_reference ? `Ref ${b.confirmation_reference}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Muted>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = createStyles(() => ({
  label: { fontWeight: '700', color: theme.ink },
  row: { borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 2, backgroundColor: theme.card },
  likely: { borderColor: theme.teal, backgroundColor: theme.mossSoft },
  name: { fontWeight: '700', color: theme.ink, textTransform: 'capitalize' },
}));
