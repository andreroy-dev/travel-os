import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { DateField } from '@/components/DateField';
import { Sheet } from '@/components/Sheet';
import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type { Member, TravelWindow } from '@/lib/types';

const toDate = (value: string | null | undefined) => (value ? new Date(`${value}T12:00:00`) : null);
const toDay = (value: Date | null) =>
  value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : null;

/**
 * "I'm there from … to …": the days this person is on the trip when that is only part of it.
 * Alerts about missing flights and stays, and the itinerary, then cover just those days for them.
 */
export function TravelWindowSheet({
  visible,
  token,
  spaceId,
  initial,
  tripStart,
  tripEnd,
  onClose,
  onSaved,
}: {
  visible: boolean;
  token: string | null;
  spaceId: string;
  initial?: TravelWindow | null;
  tripStart?: string | null;
  tripEnd?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  useScheme();
  const [arrives, setArrives] = useState<Date | null>(toDate(initial?.arrives_on));
  const [leaves, setLeaves] = useState<Date | null>(toDate(initial?.leaves_on));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setArrives(toDate(initial?.arrives_on));
      setLeaves(toDate(initial?.leaves_on));
      setError(null);
    }
  }, [visible, initial?.arrives_on, initial?.leaves_on]);

  async function save(clear = false) {
    setBusy(true);
    setError(null);
    try {
      const members = await api<Member[]>(`/travel-spaces/${spaceId}/members`, { token });
      const me = members.find((m) => m.is_you);
      if (!me) throw new Error('not a member');
      await api(`/travel-spaces/${spaceId}/members/${me.user_id}/window`, {
        method: 'PUT',
        token,
        body: { arrives_on: clear ? null : toDay(arrives), leaves_on: clear ? null : toDay(leaves) },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your dates.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title="Your days on this trip"
      onClose={onClose}
      size="medium"
      error={error}
      footer={
        <View style={{ gap: 10 }}>
          <PressableScale disabled={busy} onPress={() => void save()} accessibilityLabel="Save my dates">
            <Text style={styles.primary}>Save my dates</Text>
          </PressableScale>
          <PressableScale disabled={busy} onPress={() => void save(true)} accessibilityLabel="I'm there for the whole trip">
            <Text style={styles.quiet}>I'm there for the whole trip</Text>
          </PressableScale>
        </View>
      }>
      <View style={{ gap: 12 }}>
        <Text style={styles.body}>
          Joining late or leaving early? Tell us which days you are there. You will only see the itinerary for those days, and
          only be reminded about flights and stays for them.
        </Text>
        <DateField label="I arrive on" value={arrives} onChange={setArrives} placeholder={tripStart ? 'Trip start' : 'First day'} minimumDate={toDate(tripStart)} maximumDate={leaves ?? toDate(tripEnd)} />
        <DateField label="I leave on" value={leaves} onChange={setLeaves} placeholder={tripEnd ? 'Trip end' : 'Last day'} minimumDate={arrives ?? toDate(tripStart)} maximumDate={toDate(tripEnd)} />
      </View>
    </Sheet>
  );
}

const styles = createStyles(() => ({
  body: { color: theme.ink, fontSize: 15, lineHeight: 21 },
  primary: { color: theme.moss, fontWeight: '700', fontSize: 16, textAlign: 'center' },
  quiet: { color: theme.muted, fontWeight: '600', textAlign: 'center' },
}));
