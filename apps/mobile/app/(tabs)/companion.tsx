import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { Button, Empty, ErrorNote, Muted, Screen, theme } from '@/components/ui';
import { useAiEnabled } from '@/lib/aiEnabled';
import { ApiError, api } from '@/lib/api';
import { serverChips } from '@/lib/companionCards';
import CompanionChat from '@/components/companion/CompanionChat';
import { REDESIGN_V1 } from '@/lib/flags';
import { useSession } from '@/lib/session';
import type { TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type DraftTile = { tab: string; day: string; title: string; city?: string | null; time?: string | null; listing?: unknown };

type Proposal = {
  kind: 'add_stay' | 'add_plan' | 'save_place' | 'draft_itinerary';
  title: string;
  travel_space_id: string;
  start_date?: string | null;
  end_date?: string | null;
  starts_on?: string | null;
  tiles?: DraftTile[];
};

// Same words the API listens for: a typed "okay, go ahead" confirms an open draft.
const YES = /^\s*(ok(ay)?|yes|yep|yeah|sure|go ahead|do it|sounds good|push it|looks good)\b/i;

type Turn = { role: 'user' | 'assistant'; content: string; proposal?: Proposal | null; chips?: string[] };

export default function CompanionTab() {
  const aiOn = useAiEnabled();
  return REDESIGN_V1 && aiOn ? <CompanionChat /> : <CompanionScreen />;
}

/** The previous companion screen; still used when REDESIGN_V1 is off, and for the AI-off state. */
function CompanionScreen() {
  useScheme();
  const { token } = useSession();
  const aiOn = useAiEnabled();
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Draft picks the traveller switched off, by `${day}|${title}`; everything else is pushed.
  const [off, setOff] = useState<Set<string>>(new Set());

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<TravelSpace[]>('/travel-spaces', { token })
        .then((rows) => {
          const open = rows.filter((space) => space.status !== 'archived');
          setSpaces(open);
          setSpaceId((current) => current ?? open.find((space) => space.start_date)?.id ?? open[0]?.id ?? null);
        })
        .catch(() => undefined);
    }, [token]),
  );

  async function confirm(proposal: Proposal) {
    if (!token || busy) return;
    setError(null);
    // The card goes as soon as it is confirmed, so a second tap cannot save it twice.
    setTurns((current) => current.map((item) => (item.proposal === proposal ? { ...item, proposal: null } : item)));
    try {
      if (proposal.kind === 'draft_itinerary') {
        setBusy(true);
        const result = await api<{ placed: number; skipped: number }>(`/travel-spaces/${proposal.travel_space_id}/planner/push`, {
          token,
          body: { tiles: (proposal.tiles ?? []).filter((tile) => !off.has(`${tile.day}|${tile.title}`)) },
        });
        const skipped = result.skipped ? ` ${result.skipped} were already there or outside the trip dates.` : '';
        setTurns((current) => [
          ...current,
          {
            role: 'assistant',
            content: `Done. I put ${result.placed} picks on the itinerary. Nothing is booked yet; open a day to swap anything.${skipped}`,
          },
        ]);
        return;
      }
      if (proposal.kind === 'add_stay') {
        await api('/stays', {
          token,
          body: {
            travel_space_id: proposal.travel_space_id,
            title: proposal.title,
            start_date: proposal.start_date,
            end_date: proposal.end_date,
          },
        });
      } else if (proposal.kind === 'add_plan') {
        await api('/itinerary/plans', {
          token,
          body: {
            travel_space_id: proposal.travel_space_id,
            title: proposal.title,
            starts_on: proposal.starts_on,
          },
        });
      } else {
        await api('/saved-places', {
          token,
          body: { name: proposal.title, travel_space_id: proposal.travel_space_id },
        });
      }
      setTurns((current) => [...current, { role: 'assistant', content: `Saved ${proposal.title}.` }]);
    } catch (err) {
      // Put the card back so it can be tried again.
      setTurns((current) => [...current, { role: 'assistant', content: 'That did not go through.', proposal }]);
      setError(err instanceof ApiError ? err.message : 'Could not save that.');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const message = draft.trim();
    if (!message || !token) return;
    setDraft('');
    const pending = [...turns].reverse().find((turn) => turn.role === 'assistant')?.proposal;
    if (pending?.kind === 'draft_itinerary' && YES.test(message)) {
      setTurns((current) => [...current, { role: 'user', content: message }]);
      await confirm(pending);
      return;
    }
    setTurns((current) => [...current, { role: 'user', content: message }]);
    setBusy(true);
    setError(null);
    try {
      const result = await api<{
        conversation_id: string;
        reply: string;
        used_model: boolean;
        proposal: Proposal | null;
        follow_ups?: string[];
      }>('/ai/chat', {
        token,
        body: {
          message,
          conversation_id: conversationId,
          travel_space_id: spaceId,
        },
      });
      setConversationId(result.conversation_id);
      setTurns((current) => [...current, { role: 'assistant', content: result.reply, proposal: result.proposal, chips: serverChips(result.follow_ups) }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The companion could not answer.');
    } finally {
      setBusy(false);
    }
  }

  const space = spaces.find((item) => item.id === spaceId);

  if (!aiOn) {
    return (
      <Screen safeTop>
        <Text style={styles.heading}>Travel Companion</Text>
        <Empty icon="sparkles" title="AI is turned off" body="AI is turned off in Privacy. Turn it on there to chat with the companion." />
        <Button label="Open Privacy" tone="quiet" onPress={() => router.push('/privacy')} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen safeTop>
        <Text style={styles.heading}>Travel Companion</Text>
        <Muted>
          {space
            ? `Talking about ${space.title}. Nothing is saved until you confirm it.`
            : 'Answers come from your trips, bookings, and notes.'}
        </Muted>
        {spaces.length > 1 ? (
          <View style={styles.chips}>
            {spaces.map((item) => (
              <Pressable key={item.id} onPress={() => { setSpaceId(item.id); setConversationId(null); }} style={[styles.chip, item.id === spaceId && styles.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: item.id === spaceId }}>
                <Text style={[styles.chipText, item.id === spaceId && styles.chipTextOn]}>{item.title}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {turns.length === 0 ? (
          <Empty icon="sparkles" title="Ask me anything about your trip" body="Ask about your plans, or say “Add a museum tomorrow”." />
        ) : (
          turns.map((turn, index) => (
            <View key={`${turn.role}-${index}`} style={turn.role === 'user' ? styles.user : styles.assistant}>
              <Text style={[styles.copy, turn.role === 'user' && styles.userCopy]}>{turn.content}</Text>
              {index === turns.length - 1 && turn.chips?.length ? (
                <View style={styles.chips}>
                  {turn.chips.map((prompt) => (
                    <Pressable key={prompt} onPress={() => setDraft(prompt)} style={styles.chip} accessibilityRole="button">
                      <Text style={styles.chipText}>{prompt}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {turn.proposal ? (
                <View style={styles.confirm}>
                  <Text style={styles.confirmTitle}>Confirm action</Text>
                  <Text style={styles.copy}>
                    {turn.proposal.kind === 'draft_itinerary'
                      ? `Choose what goes on the itinerary (${(turn.proposal.tiles ?? []).filter((t) => !off.has(`${t.day}|${t.title}`)).length} of ${turn.proposal.tiles?.length ?? 0}). Nothing gets booked.`
                      : turn.proposal.kind === 'add_plan'
                      ? `Add “${turn.proposal.title}” to the plan?`
                      : turn.proposal.kind === 'save_place'
                        ? `Save “${turn.proposal.title}” as a place?`
                        : `Add the stay “${turn.proposal.title}”?`}
                  </Text>
                  {turn.proposal.kind === 'draft_itinerary'
                    ? (turn.proposal.tiles ?? []).map((tile) => {
                        const key = `${tile.day}|${tile.title}`;
                        const on = !off.has(key);
                        return (
                          <Pressable
                            key={key}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: on }}
                            accessibilityLabel={`${tile.title} on ${tile.day}`}
                            onPress={() => setOff((current) => { const next = new Set(current); if (on) next.add(key); else next.delete(key); return next; })}
                            style={[styles.chip, on && styles.chipOn]}>
                            <Text style={[styles.chipText, on && styles.chipTextOn]}>
                              {`${on ? '✓' : '○'} ${tile.day.slice(5)} ${tile.time ?? ''} ${tile.title}`}
                            </Text>
                          </Pressable>
                        );
                      })
                    : null}
                  <View style={styles.confirmRow}>
                    <Pressable onPress={() => setTurns((current) => current.map((item) => (item === turn ? { ...item, proposal: null } : item)))} style={styles.cancel}>
                      <Text style={styles.cancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable onPress={() => turn.proposal && confirm(turn.proposal)} style={styles.confirmButton}>
                      <Text style={styles.confirmText}>{turn.proposal.kind === 'draft_itinerary' ? 'Yes, go ahead' : 'Confirm'}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          ))
        )}
        <ErrorNote message={error} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask about your trip"
          placeholderTextColor={theme.placeholderWarm}
          style={styles.input}
        />
        <Button label={busy ? 'Thinking' : 'Send'} onPress={send} busy={busy} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = createStyles(() => ({
  user: {
    alignSelf: 'flex-end',
    backgroundColor: theme.moss,
    borderRadius: 16,
    padding: 12,
    maxWidth: '88%',
  },
  assistant: {
    alignSelf: 'flex-start',
    backgroundColor: theme.card,
    borderColor: theme.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    maxWidth: '88%',
  },
  copy: { color: theme.ink, fontSize: 16, lineHeight: 22 },
  userCopy: { color: theme.onAccent },
  heading: { fontSize: 32, fontWeight: '800', color: theme.ink, letterSpacing: -0.4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 16, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  chipText: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  chipTextOn: { color: theme.onAccent },
  input: {
    backgroundColor: theme.card,
    borderColor: theme.line,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: theme.ink,
    fontSize: 16,
  },
  confirm: { marginTop: 8, backgroundColor: theme.coralSoft, borderRadius: 16, padding: 12, gap: 8 },
  confirmTitle: { color: theme.clayDeep, fontWeight: '700' },
  confirmRow: { flexDirection: 'row', gap: 8 },
  cancel: { flex: 1, backgroundColor: theme.card, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: theme.ink, fontWeight: '700' },
  confirmButton: { flex: 1, backgroundColor: theme.clay, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  confirmText: { color: theme.onClay, fontWeight: '700' },
}));
