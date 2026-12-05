import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Button, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import type { Booking, BookingReview } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const fieldNames: Record<string, string> = {
  starts_at: 'Starts',
  ends_at: 'Ends',
  location_label: 'Place',
  price_amount: 'Price',
  confirmation_reference: 'Reference',
};

type Props = {
  token: string | null;
  /** Only reviews for this trip. */
  travelSpaceId?: string;
  /** Only reviews for this booking. */
  bookingId?: string;
  onChanged?: () => void;
};

/**
 * Cancellations and changes found in email. Nothing changes until someone who can
 * decide says so; other trip members see the card read-only.
 */
export function BookingReviews({ token, travelSpaceId, bookingId, onChanged }: Props) {
  useScheme();
  const [rows, setRows] = useState<BookingReview[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Review waiting for an answer about its linked costs.
  const [askCosts, setAskCosts] = useState<string | null>(null);
  // Review whose booking is being picked, with the bookings to pick from.
  const [picking, setPicking] = useState<{ id: string; bookings: Booking[] } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const all = await api<BookingReview[]>(
        travelSpaceId ? `/reviews?travel_space_id=${travelSpaceId}` : '/reviews',
        { token },
      );
      setRows(bookingId ? all.filter((row) => row.booking_id === bookingId) : all);
    } catch {
      setRows([]);
    }
  }, [token, travelSpaceId, bookingId]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function post(key: string, path: string, body?: object) {
    if (!token) return;
    setBusy(key);
    setError(null);
    try {
      await api(path, { method: 'POST', token, body: body ?? {} });
      setAskCosts(null);
      setPicking(null);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function startPicking(review: BookingReview) {
    if (!token) return;
    try {
      const bookings = await api<Booking[]>('/bookings', { token });
      setPicking({ id: review.id, bookings: bookings.filter((b) => b.status !== 'cancelled') });
    } catch {
      setError('Could not load your bookings.');
    }
  }

  function apply(review: BookingReview) {
    if (review.linked_expenses > 0 && askCosts !== review.id) {
      setAskCosts(review.id);
      return;
    }
    void post(`a${review.id}`, `/reviews/${review.id}/apply`);
  }

  if (rows.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {rows.length === 1 ? 'An email needs your decision' : `${rows.length} emails need a decision`}
      </Text>
      {rows.map((row) => {
        const cancelled = row.kind === 'cancellation';
        const unmatched = row.booking_id === null;
        return (
          <View key={row.id} style={styles.row}>
            <Text style={styles.kicker}>{cancelled ? 'Cancelled?' : 'Changed?'}</Text>
            <Text style={styles.name}>{row.label}</Text>
            <Text style={styles.meta}>
              {cancelled
                ? `An email from ${row.provider ?? 'the provider'} says this was cancelled.`
                : `An email from ${row.provider ?? 'the provider'} has new details.`}
              {` Found in ${row.found_in}.`}
            </Text>
            {row.email_subject ? <Text style={styles.meta}>“{row.email_subject}”</Text> : null}
            {row.changes.map((change) => (
              <View key={change.field} style={styles.change}>
                <Text style={styles.changeLabel}>{fieldNames[change.field] ?? change.field}</Text>
                {change.old ? <Text style={styles.old}>{change.old}</Text> : null}
                <Text style={styles.new}>→ {change.new}</Text>
              </View>
            ))}

            {!row.can_decide ? (
              <Text style={styles.meta}>Waiting for {row.found_in} or the trip owner to decide.</Text>
            ) : unmatched ? (
              picking?.id === row.id ? (
                <View style={{ gap: 6 }}>
                  <Text style={styles.meta}>Which booking is this about?</Text>
                  {picking.bookings.length === 0 ? <Text style={styles.meta}>No bookings to choose from.</Text> : null}
                  {picking.bookings.map((b) => (
                    <PressableScale
                      key={b.id}
                      style={styles.choice}
                      onPress={() => void post(`m${row.id}`, `/reviews/${row.id}/match`, { booking_id: b.id })}
                    >
                      <Text style={styles.name}>{b.location_label || b.provider}</Text>
                      <Text style={styles.meta}>
                        {b.provider}
                        {b.starts_at ? ` · ${prettyDay(b.starts_at, b.timezone)}` : ''}
                      </Text>
                    </PressableScale>
                  ))}
                  <Button label="Never mind" tone="quiet" onPress={() => setPicking(null)} />
                </View>
              ) : (
                <>
                  <Text style={styles.meta}>We could not tell which booking this is about.</Text>
                  <Button label="Choose the booking" onPress={() => void startPicking(row)} />
                  <Button
                    label="Ignore this email"
                    tone="quiet"
                    busy={busy === `k${row.id}`}
                    onPress={() => void post(`k${row.id}`, `/reviews/${row.id}/keep`)}
                  />
                </>
              )
            ) : askCosts === row.id ? (
              <View style={{ gap: 6 }}>
                <Text style={styles.meta}>
                  {row.linked_expenses === 1 ? 'A cost is' : `${row.linked_expenses} costs are`} logged for this booking.
                  What should happen to {row.linked_expenses === 1 ? 'it' : 'them'}?
                </Text>
                <Button
                  label="Mark refund pending"
                  busy={busy === `r${row.id}`}
                  onPress={() => void post(`r${row.id}`, `/reviews/${row.id}/apply`, { expense: 'refund_pending' })}
                />
                <Button
                  label="Remove the cost"
                  tone="quiet"
                  busy={busy === `x${row.id}`}
                  onPress={() => void post(`x${row.id}`, `/reviews/${row.id}/apply`, { expense: 'remove' })}
                />
                <Button
                  label="Leave costs as they are"
                  tone="quiet"
                  busy={busy === `a${row.id}`}
                  onPress={() => void post(`a${row.id}`, `/reviews/${row.id}/apply`)}
                />
              </View>
            ) : (
              <>
                <Button
                  label={cancelled ? 'Mark as cancelled' : 'Update the booking'}
                  busy={busy === `a${row.id}`}
                  onPress={() => apply(row)}
                />
                <Button
                  label="Keep it as it is"
                  tone="quiet"
                  busy={busy === `k${row.id}`}
                  onPress={() => void post(`k${row.id}`, `/reviews/${row.id}/keep`)}
                />
              </>
            )}
          </View>
        );
      })}
      {error ? <Text style={styles.meta}>{error}</Text> : null}
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 10 },
  title: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  row: { backgroundColor: theme.card, borderRadius: 14, padding: 12, gap: 8 },
  kicker: { color: theme.danger, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, fontSize: 12 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  meta: { color: theme.muted },
  change: { borderLeftWidth: 3, borderLeftColor: theme.line, paddingLeft: 10, gap: 2 },
  changeLabel: { color: theme.muted, fontSize: 12, fontWeight: '600' },
  old: { color: theme.muted, textDecorationLine: 'line-through' },
  new: { color: theme.ink, fontWeight: '600' },
  choice: { borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 10, gap: 2 },
}));
