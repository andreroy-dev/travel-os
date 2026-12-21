/**
 * Redesigned companion (spec 3.8, boards 4.1–4.9), behind REDESIGN_V1.
 * Same rules as before: the AI never books, drafted picks land as planned, and every push can be undone.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ActivityCards, BotMessage, ChangeReceipt, ClosedNote, HistorySheet, ChatHeader, Composer, ContextChip, FollowUpChips, GreetingView, MemorySheet,
  OptionCard, OptionRail, PickBar, PickReviewSheet, TripSwitcherSheet, UserBubble, WorkingSteps, tileKey,
  type ActivityCardData, type ConversationSummary, type DraftTile, type Greeting, type Prefs,
} from '@/components/companion/Chat';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/tokens';
import { ErrorNote } from '@/components/ui';
import { AiLimitCard, AiResting } from '@/components/paywall/moments';
import { ApiError, api } from '@/lib/api';
import { cardTarget, serverChips } from '@/lib/companionCards';
import { putStash, type Listing } from '@/lib/discover';
import { limitFromError, openPaywall } from '@/lib/paywall';
import { loadPlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import type { TravelSpace } from '@/lib/types';

type Proposal = {
  kind: 'add_stay' | 'add_plan' | 'save_place' | 'draft_itinerary';
  title: string;
  travel_space_id: string;
  start_date?: string | null;
  end_date?: string | null;
  starts_on?: string | null;
  tiles?: DraftTile[];
};

type Receipt = { changeId: string | null; label: string; spaceId: string; undone?: boolean };

type Turn =
  | { id: number; role: 'user'; content: string }
  | {
      id: number; role: 'assistant'; content: string; proposal?: Proposal | null; seconds?: number; added?: string[];
      receipt?: Receipt; chips?: string[]; cards?: ActivityCardData[]; animate?: boolean; revealed?: boolean;
    };

type ChatReply = { conversation_id: string; reply: string; proposal: Proposal | null; title?: string | null; cards?: ActivityCardData[]; follow_ups?: string[] };
type ChatDetail = ConversationSummary & {
  messages: { id: string; role: string; content: string; cards: ActivityCardData[]; proposal: Proposal | null }[];
};

// Same words the API listens for: a typed "okay, go ahead" confirms an open draft.
const YES = /^\s*(ok(ay)?|yes|yep|yeah|sure|go ahead|do it|sounds good|push it|looks good)\b/i;


let nextId = 1;

function prettyDay(day: string) {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function CompanionChat() {
  useScheme();
  const insets = useSafeAreaInsets();
  const { token } = useSession();
  const params = useLocalSearchParams<{ space?: string; about?: string; itemId?: string; prompt?: string }>();
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [about, setAbout] = useState<string | null>(null);
  const [greeting, setGreeting] = useState<Greeting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState<number | null>(null);
  // Draft picks switched off, by `${day}|${title}`; everything else is pushed.
  const [off, setOff] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<'trip' | 'memory' | 'review' | 'history' | null>(null);
  const [chats, setChats] = useState<ConversationSummary[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  // Set when an old chat is open that the API closed (for example after the trip dates changed): read-only.
  const [closedReason, setClosedReason] = useState<string | null | undefined>(undefined);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  // A limit reached while chatting: the paywall card (D1) or the calm "resting" note (G) replaces the composer.
  const [limit, setLimit] = useState<'ai_daily' | 'ai_monthly' | 'rest_day' | 'rest_month' | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      loadPlan(token)
        .then((p) => {
          const daily = p.limits.ai_daily_requests;
          const used = p.use.ai.today_requests;
          if (p.use.ai.enabled === false) setLimit((l) => l ?? 'rest_day');
          // "3 left today" only on Free, once 5 of 8 are used.
          setLeft(p.plan !== 'premium' && daily && used >= daily - 3 ? Math.max(0, daily - used) : null);
        })
        .catch(() => undefined);
      api<TravelSpace[]>('/travel-spaces', { token })
        .then((rows) => {
          const open = rows.filter((space) => space.status !== 'archived');
          setSpaces(open);
          setSpaceId((current) => current ?? open.find((space) => space.start_date)?.id ?? open[0]?.id ?? null);
        })
        .catch(() => undefined);
    }, [token]),
  );

  // Arriving from a row, a place or the itinerary: pick that trip, show what we are talking about, send the prompt.
  const paramSpace = one(params.space);
  const paramAbout = one(params.about);
  const paramPrompt = one(params.prompt);
  const paramItem = one(params.itemId);
  const paramKey = [paramSpace, paramAbout, paramPrompt, paramItem].join('|');
  const [handled, setHandled] = useState('|||');
  if (paramKey !== handled) {
    setHandled(paramKey);
    if (paramSpace) {
      setSpaceId(paramSpace);
      setConversationId(null);
    }
    setAbout(paramAbout ?? null);
    if (paramPrompt) setDraft(paramPrompt);
  }

  useEffect(() => {
    if (!token) return;
    let live = true;
    const query = spaceId ? `?travel_space_id=${spaceId}` : '';
    api<Greeting>(`/ai/greeting${query}`, { token })
      .then((g) => live && setGreeting(g))
      .catch(() => live && setGreeting(null));
    return () => { live = false; };
  }, [token, spaceId]);

  useEffect(() => {
    if (turns.length) setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 60);
  }, [turns.length, busy]);

  const add = (turn: Omit<Extract<Turn, { role: 'assistant' }>, 'id' | 'role'>) =>
    setTurns((current) => [...current, { id: nextId++, role: 'assistant', ...turn }]);

  function patch(id: number, change: Partial<Extract<Turn, { role: 'assistant' }>>) {
    setTurns((current) => current.map((t) => (t.id === id && t.role === 'assistant' ? { ...t, ...change } : t)));
  }

  async function confirm(turnId: number, proposal: Proposal) {
    if (!token || busy) return;
    setError(null);
    setSheet(null);
    patch(turnId, { proposal: null });
    try {
      setBusy(true);
      if (proposal.kind === 'draft_itinerary') {
        const picked = (proposal.tiles ?? []).filter((tile) => !off.has(tileKey(tile)));
        const result = await api<{ placed: number; skipped: number; change_id?: string }>(`/travel-spaces/${proposal.travel_space_id}/planner/push`, {
          token,
          body: { tiles: picked },
        });
        patch(turnId, { proposal, added: picked.map(tileKey) });
        const days = [...new Set(picked.map((t) => t.day))];
        const where = days.length === 1 ? `on ${prettyDay(days[0])}` : `across ${days.length} days`;
        const skipped = result.skipped ? ` ${result.skipped} were already there or outside the trip dates.` : '';
        add({
          content: `Done. ${result.placed === 1 ? 'It is' : 'They are'} ${where} as planned. Nothing is booked; open a day to move or swap anything.${skipped}`,
          receipt: { changeId: result.change_id ?? null, label: `Added ${result.placed} ${where} · planned`, spaceId: proposal.travel_space_id },
        });
        return;
      }
      if (proposal.kind === 'add_stay') {
        await api('/stays', { token, body: { travel_space_id: proposal.travel_space_id, title: proposal.title, start_date: proposal.start_date, end_date: proposal.end_date } });
      } else if (proposal.kind === 'add_plan') {
        await api('/itinerary/plans', { token, body: { travel_space_id: proposal.travel_space_id, title: proposal.title, starts_on: proposal.starts_on } });
      } else {
        await api('/saved-places', { token, body: { name: proposal.title, travel_space_id: proposal.travel_space_id } });
      }
      add({ content: `Saved ${proposal.title}.`, receipt: { changeId: null, label: `Saved ${proposal.title}`, spaceId: proposal.travel_space_id } });
    } catch (err) {
      patch(turnId, { proposal });
      setError(err instanceof ApiError ? err.message : 'Could not save that.');
    } finally {
      setBusy(false);
    }
  }

  async function undo(turnId: number, receipt: Receipt) {
    if (!token || !receipt.changeId) return;
    try {
      await api(`/ai/changes/${receipt.changeId}/undo`, { token, method: 'POST' });
      patch(turnId, { receipt: { ...receipt, undone: true }, chips: [] });
      setTurns((current) => current.map((t) => (t.role === 'assistant' && t.added?.length && t.proposal?.travel_space_id === receipt.spaceId ? { ...t, added: [] } : t)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not undo that.');
    }
  }

  async function notForMe(tile: DraftTile, turnId: number, proposal: Proposal) {
    const key = tileKey(tile);
    patch(turnId, { proposal: { ...proposal, tiles: (proposal.tiles ?? []).filter((t) => tileKey(t) !== key) } });
    if (!token) return;
    api('/ai/feedback', { token, body: { card_id: key.slice(0, 200), signal: 'not_for_me', travel_space_id: proposal.travel_space_id } }).catch(() => undefined);
  }

  async function send(text?: string) {
    const message = (text ?? draft).trim();
    if (!message || !token || busy) return;
    setDraft('');
    const last = [...turns].reverse().find((t) => t.role === 'assistant');
    const pending = last?.role === 'assistant' ? last.proposal : null;
    setTurns((current) => [...current, { id: nextId++, role: 'user', content: message }]);
    if (last && pending?.kind === 'draft_itinerary' && YES.test(message)) {
      await confirm(last.id, pending);
      return;
    }
    setBusy(true);
    setStarted(Date.now());
    setError(null);
    const t0 = Date.now();
    try {
      const result = await api<ChatReply>('/ai/chat', {
        token,
        body: { message: about ? `About ${about}: ${message}` : message, conversation_id: conversationId, travel_space_id: spaceId },
      });
      setConversationId(result.conversation_id);
      setOff(new Set());
      setLeft((n) => (n == null ? n : Math.max(0, n - 1)));
      add({
        content: result.reply,
        proposal: result.proposal,
        cards: result.cards ?? [],
        animate: true,
        seconds: (Date.now() - t0) / 1000,
        chips: serverChips(result.follow_ups),
      });
    } catch (err) {
      const hit = limitFromError(err);
      if (hit === 'ai_daily' || hit === 'ai_monthly') {
        setDraft(message);
        setTurns((current) => current.slice(0, -1));
        setLimit(hit);
        return;
      }
      if (hit === 'ai_ceiling_day' || hit === 'ai_ceiling_month') {
        setTurns((current) => current.slice(0, -1));
        setLimit(hit === 'ai_ceiling_month' ? 'rest_month' : 'rest_day');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'The companion could not answer.');
    } finally {
      setBusy(false);
      setStarted(null);
    }
  }

  /** Every card and draft pick opens in Discover; an itinerary card without a listing opens the trip. */
  function openCard(card: { listing?: unknown }) {
    const target = cardTarget(card, !!spaceId);
    if (target.type === 'discover') {
      const listing = target.listing as Listing;
      const id = putStash({ listing, listings: [listing], query: null });
      router.push({ pathname: target.pathname, params: { id } });
    } else if (target.type === 'itinerary') {
      router.push(`/spaces/${spaceId}/itinerary` as never);
    }
  }

  function toggle(tile: DraftTile) {
    const key = tileKey(tile);
    setOff((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function openMemory() {
    setSheet('memory');
    if (!token) return;
    api<Prefs>('/preferences', { token }).then(setPrefs).catch(() => setPrefs(null));
  }

  function newChat() {
    setSheet(null);
    setClosedReason(undefined);
    setTurns([]);
    setConversationId(null);
    setAbout(null);
    setOff(new Set());
    setError(null);
  }

  function openHistory() {
    setSheet('history');
    if (!token) return;
    setChatsLoading(true);
    const query = spaceId ? `?travel_space_id=${spaceId}` : '';
    api<ConversationSummary[]>(`/ai/conversations${query}`, { token })
      .then(setChats)
      .catch(() => setChats([]))
      .finally(() => setChatsLoading(false));
  }

  async function openChat(chat: ConversationSummary) {
    if (!token) return;
    setSheet(null);
    setError(null);
    try {
      const detail = await api<ChatDetail>(`/ai/conversations/${chat.id}`, { token });
      setConversationId(detail.closed ? null : detail.id);
      setClosedReason(detail.closed ? detail.closed_reason : undefined);
      setAbout(null);
      setOff(new Set());
      setTurns(detail.messages.map((m): Turn => (m.role === 'user'
        ? { id: nextId++, role: 'user', content: m.content }
        // Old drafts are shown but not offered again: the trip may have moved on since.
        : { id: nextId++, role: 'assistant', content: m.content, cards: m.cards ?? [], revealed: true })));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open that chat.');
    }
  }

  function deleteChat(chat: ConversationSummary) {
    Alert.alert('Delete this chat?', chat.title ?? undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: () => {
          if (!token) return;
          api(`/ai/conversations/${chat.id}`, { token, method: 'DELETE' })
            .then(() => {
              setChats((rows) => rows.filter((row) => row.id !== chat.id));
              if (chat.id === conversationId) newChat();
            })
            .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not delete that chat.'));
        },
      },
    ]);
  }

  const space = spaces.find((item) => item.id === spaceId) ?? null;
  const lastAssistant = [...turns].reverse().find((t) => t.role === 'assistant');
  const openDraft = lastAssistant?.role === 'assistant' && lastAssistant.proposal?.kind === 'draft_itinerary' && !lastAssistant.added?.length
    ? { id: lastAssistant.id, proposal: lastAssistant.proposal }
    : null;
  const openTiles = openDraft?.proposal.tiles ?? [];
  const pickCount = openTiles.filter((t) => !off.has(tileKey(t))).length;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 8 }}>
        <ChatHeader trip={space?.title ?? null} onTrip={() => setSheet('trip')} onMemory={openMemory} onHistory={openHistory}
          left={limit ? null : left} />
      </View>
      <ScrollView ref={scroller} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {turns.length === 0 && greeting ? (
          <GreetingView greeting={greeting} onCard={(card) => send(card.prompt)} onChip={(chip) => send(chip)} />
        ) : null}
        {turns.map((turn, index) => {
          if (turn.role === 'user') return <UserBubble key={turn.id}>{turn.content}</UserBubble>;
          const tiles = turn.proposal?.kind === 'draft_itinerary' ? turn.proposal.tiles ?? [] : [];
          const isLast = index === turns.length - 1;
          return (
            <View key={turn.id} style={{ gap: 10 }}>
              {turn.seconds != null ? <WorkingSteps busy={false} seconds={turn.seconds} /> : null}
              <BotMessage avatar={turn.seconds == null} animate={turn.animate && !turn.revealed}
                onRevealed={() => !turn.revealed && patch(turn.id, { revealed: true })}>{turn.content}</BotMessage>
              {turn.revealed && turn.cards?.length ? <ActivityCards cards={turn.cards} onOpen={openCard} /> : null}
              {turn.proposal && tiles.length ? (
                <OptionRail>
                  {tiles.map((tile) => (
                    <OptionCard key={tileKey(tile)} tile={tile}
                      added={turn.added?.includes(tileKey(tile))}
                      selected={turn.added?.includes(tileKey(tile)) || !off.has(tileKey(tile))}
                      onToggle={() => toggle(tile)}
                      onDetails={cardTarget(tile, false).type === 'discover' ? () => openCard(tile) : undefined}
                      onAskMore={() => send(`Tell me more about ${tile.title}`)}
                      onNotForMe={() => turn.proposal && notForMe(tile, turn.id, turn.proposal)} />
                  ))}
                </OptionRail>
              ) : null}
              {turn.proposal && turn.proposal.kind !== 'draft_itinerary' ? (
                <PickBar count={1} busy={busy} onAdd={() => turn.proposal && confirm(turn.id, turn.proposal)} onReview={() => patch(turn.id, { proposal: null })} />
              ) : null}
              {turn.receipt ? (
                <ChangeReceipt label={turn.receipt.label} undone={turn.receipt.undone}
                  onUndo={turn.receipt.changeId ? () => turn.receipt && undo(turn.id, turn.receipt) : undefined}
                  onView={() => router.push(`/spaces/${turn.receipt?.spaceId}/itinerary` as never)} />
              ) : null}
              {isLast && !busy && turn.revealed && closedReason === undefined && turn.chips?.length ? (
                <View style={{ marginLeft: 36 }}><FollowUpChips chips={turn.chips} onChip={(chip) => send(chip)} /></View>
              ) : null}
            </View>
          );
        })}
        {busy && started ? <WorkingSteps busy /> : null}
        {closedReason !== undefined ? <ClosedNote reason={closedReason} onNew={newChat} /> : null}
        <ErrorNote message={error} />
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: 10 }]}>
        {openDraft ? (
          <PickBar count={pickCount} busy={busy} onAdd={() => confirm(openDraft.id, openDraft.proposal)} onReview={() => setSheet('review')} />
        ) : null}
        {about ? <ContextChip label={about} onClear={() => setAbout(null)} /> : null}
        {closedReason === undefined && limit === 'rest_day' ? <AiResting /> : null}
        {closedReason === undefined && limit === 'rest_month' ? <AiResting month /> : null}
        {closedReason === undefined && (limit === 'ai_daily' || limit === 'ai_monthly') ? (
          <AiLimitCard kind={limit} onUpgrade={() => openPaywall({ trigger: limit, trip: spaceId ?? undefined, tripName: space?.title })} />
        ) : null}
        {closedReason === undefined && !limit ? <Composer value={draft} onChange={setDraft} onSend={() => send()} busy={busy} /> : null}
      </View>
      <TripSwitcherSheet visible={sheet === 'trip'} current={spaceId} onClose={() => setSheet(null)}
        trips={spaces.map((s) => ({ id: s.id, title: s.title, sub: s.start_date ? `${prettyDay(s.start_date)}${s.end_date ? ` – ${prettyDay(s.end_date)}` : ''}` : null }))}
        onPick={(id) => { setSpaceId(id); setConversationId(null); setClosedReason(undefined); setTurns([]); setAbout(null); setSheet(null); }} />
      <HistorySheet visible={sheet === 'history'} trip={space?.title ?? null} chats={chats} loading={chatsLoading}
        current={conversationId} onPick={openChat} onNew={newChat} onDelete={deleteChat} onClose={() => setSheet(null)} />

      <MemorySheet visible={sheet === 'memory'} prefs={prefs} onClose={() => setSheet(null)}
        onEdit={() => { setSheet(null); router.push('/details' as never); }} />
      {openDraft ? (
        <PickReviewSheet visible={sheet === 'review'} tiles={openTiles} off={off} onToggle={toggle}
          onClose={() => setSheet(null)} onAdd={() => confirm(openDraft.id, openDraft.proposal)} />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = createStyles(() => ({
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 },
  footer: { paddingHorizontal: 16, paddingTop: 8, gap: 8, backgroundColor: theme.bg },
}));
