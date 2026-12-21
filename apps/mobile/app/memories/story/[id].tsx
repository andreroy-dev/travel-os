import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Button, Empty, ErrorNote, Muted, Screen, Segmented, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { tap } from '@/lib/haptics';
import { photoSource } from '@/lib/photoShare';
import { useSession } from '@/lib/session';
import { UnlockFilmBar } from '@/components/paywall/moments';
import { openPaywall } from '@/lib/paywall';
import type { Member } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Moment = {
  id: string;
  date: string;
  day_number: number | null;
  label: string;
  count: number;
  busy: boolean;
  cover_photo_id: string;
  photo_ids: string[];
  contributors: { user_id: string; name: string | null; count: number }[];
};
type Clip = { photo_id: string; moment_id: string; label: string | null; seconds: number };
type Film = { kind: 'teaser' | 'full'; title: string; watermark: boolean; clips: Clip[]; duration_seconds: number; moment_count: number; unlocked: boolean; upgrade?: string };

/** Moments (a dinner, a sunrise hike) and the trip film, optionally from one person's point of view. */
export default function StoryScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [tab, setTab] = useState<'moments' | 'film'>('moments');
  const [people, setPeople] = useState<Member[]>([]);
  const [person, setPerson] = useState<string | null>(null);
  const [moments, setMoments] = useState<Moment[] | null>(null);
  const [film, setFilm] = useState<Film | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setError(null);
    setLocked(null);
    const q = `travel_space_id=${id}${person ? `&person_id=${person}` : ''}`;
    const [m, members] = await Promise.all([
      api<{ moments: Moment[] }>(`/memories/moments?${q}`, { token }),
      api<Member[]>(`/travel-spaces/${id}/members`, { token }).catch(() => [] as Member[]),
    ]);
    setMoments(m.moments);
    setPeople(members);
    try {
      setFilm(await api<Film>(`/memories/film?${q}`, { token }));
    } catch (err) {
      // A person's own cut is a paid feature; the server answers 402 on free.
      if (err instanceof ApiError && err.status === 402) {
        setFilm(null);
        setLocked(err.message);
      } else throw err;
    }
  }, [id, token, person]);

  useFocusEffect(
    useCallback(() => {
      load().catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load the trip story.'));
    }, [load]),
  );

  const who = people.length > 1 ? (
    <View style={styles.people}>
      {[{ user_id: '', display_name: 'Everyone' } as Member, ...people].map((p) => (
        <PressableScale
          key={p.user_id || 'all'}
          onPress={() => {
            tap();
            setPerson(p.user_id || null);
          }}
          style={[styles.pill, (person ?? '') === p.user_id && styles.pillOn]}>
          <Text style={(person ?? '') === p.user_id ? styles.pillTextOn : styles.pillText}>{p.is_you ? 'You' : p.display_name || 'Someone'}</Text>
        </PressableScale>
      ))}
    </View>
  ) : null;

  return (
    <Screen>
      <Text style={styles.heading}>Trip story</Text>
      <Segmented options={[{ value: 'moments', label: 'Moments' }, { value: 'film', label: 'Film' }]} value={tab} onChange={setTab} />
      {who}
      <ErrorNote message={error} />
      {tab === 'moments' ? (
        moments === null ? (
          <Muted>Loading…</Muted>
        ) : moments.length === 0 ? (
          <Empty icon="sparkles" title="No moments yet" body="Share photos from this trip and they are grouped into moments, like a dinner or a sunrise hike." />
        ) : (
          moments.map((m) => (
            <View key={m.id} style={styles.moment}>
              {token ? <Image source={photoSource(token, m.cover_photo_id, 'thumb')} style={styles.cover} contentFit="cover" transition={150} /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.label}>{m.label}</Text>
                <Muted>{`${m.day_number ? `Day ${m.day_number} · ` : ''}${m.count} ${m.count === 1 ? 'photo' : 'photos'}${m.busy ? ' · a busy one' : ''}`}</Muted>
                {m.contributors.length > 0 ? <Muted>{m.contributors.map((c) => `${c.name ?? 'Someone'} ${c.count}`).join(' · ')}</Muted> : null}
              </View>
            </View>
          ))
        )
      ) : locked ? (
        <View style={styles.lock}>
          <Text style={styles.label}>Their own cut is part of the full film</Text>
          <Muted>{locked}</Muted>
          <UnlockFilmBar onUnlock={() => openPaywall({ trigger: 'film', trip: id })} />
        </View>
      ) : film && token ? (
        <FilmPlayer film={film} token={token} onUnlock={() => openPaywall({ trigger: 'film', trip: id })} />
      ) : (
        <Muted>Loading…</Muted>
      )}
    </Screen>
  );
}

/** Plays the storyboard as a slideshow. The server returns the order and timing; no video is rendered yet. */
function FilmPlayer({ film, token, onUnlock }: { film: Film; token: string; onUnlock: () => void }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clip = film.clips[index];

  useEffect(() => {
    if (!playing || !clip) return;
    timer.current = setTimeout(() => {
      if (index + 1 >= film.clips.length) {
        setPlaying(false);
        setIndex(0);
      } else setIndex(index + 1);
    }, clip.seconds * 1000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, index, clip, film.clips.length]);

  if (!clip) return <Empty icon="film" title="Nothing to play yet" body="Share some photos from this trip first." />;
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.label}>{film.title}</Text>
      <View style={styles.stage}>
        <Image source={photoSource(token, clip.photo_id, 'original')} placeholder={photoSource(token, clip.photo_id, 'thumb')} style={styles.frame} contentFit="cover" transition={300} />
        {clip.label ? <Text style={[styles.caption, film.watermark && { right: 90 }]}>{clip.label}</Text> : null}
        {film.watermark ? <Text style={styles.mark} accessibilityLabel="Preview watermark">Vyago</Text> : null}
        {!film.unlocked ? <Text style={styles.previewTag}>{`Preview · ${film.clips.length} clips`}</Text> : null}
      </View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${((index + 1) / film.clips.length) * 100}%` }]} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button
            label={playing ? 'Pause' : 'Play'}
            onPress={() => {
              tap();
              setPlaying(!playing);
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Restart" tone="quiet" onPress={() => { setPlaying(false); setIndex(0); }} />
        </View>
      </View>
      <Muted>{`${film.kind === 'teaser' ? 'Teaser' : 'Full film'} · ${film.clips.length} clips · about ${Math.round(film.duration_seconds)} seconds. A rendered video you can save comes later; this is a live preview.`}</Muted>
      {!film.unlocked ? <UnlockFilmBar onUnlock={onUnlock} /> : null}
    </View>
  );
}

const styles = createStyles(() => ({
  heading: { fontSize: 32, fontWeight: '800', color: theme.ink },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.line },
  pillOn: { backgroundColor: theme.heroStrong },
  pillText: { color: theme.ink, fontWeight: '600' },
  pillTextOn: { color: theme.onHero, fontWeight: '800' },
  moment: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: theme.card, borderRadius: 18, padding: 10, borderWidth: 1, borderColor: theme.line },
  cover: { width: 72, height: 72, borderRadius: 12, backgroundColor: theme.mossSoft },
  label: { color: theme.ink, fontSize: 17, fontWeight: '800' },
  lock: { backgroundColor: theme.card, borderRadius: 20, padding: 16, gap: 8, borderWidth: 2, borderColor: theme.teal },
  stage: { aspectRatio: 3 / 4, borderRadius: 20, overflow: 'hidden', backgroundColor: theme.mossSoft },
  frame: { width: '100%', height: '100%' },
  caption: { position: 'absolute', left: 14, bottom: 14, right: 14, color: '#fff', fontSize: 22, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  mark: { position: 'absolute', right: 14, bottom: 16, color: '#fff', opacity: 0.6, fontSize: 16, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  previewTag: { position: 'absolute', left: 12, top: 12, color: '#fff', fontSize: 12, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)', overflow: 'hidden' },
  bar: { height: 4, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: theme.teal },
}));
