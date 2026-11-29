import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Button, Card, Chip, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { Invite, Member, MemberRole } from '@/lib/types';

const ASSIGNABLE: MemberRole[] = ['editor', 'contributor', 'viewer'];
const BLURB: Record<MemberRole, string> = {
  owner: 'Full control',
  editor: 'Edits bookings and the plan',
  contributor: 'Suggests and votes',
  viewer: 'View only',
};

export default function PeopleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [role, setRole] = useState<MemberRole>('contributor');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const me = members.find((m) => m.is_you);
  const isOwner = me?.role === 'owner';

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const m = await api<Member[]>(`/travel-spaces/${id}/members`, { token });
      setMembers(m);
      if (m.find((x) => x.is_you)?.role === 'owner') {
        setInvites(await api<Invite[]>(`/travel-spaces/${id}/invites`, { token }));
      } else {
        setInvites([]);
      }
      setError(null);
    } catch {
      setError('Could not load people.');
    }
  }, [id, token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function run(key: string, fn: () => Promise<unknown>, fail: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await load();
    } catch {
      setError(fail);
    } finally {
      setBusy(null);
    }
  }

  async function createAndShare() {
    if (!token) return;
    setBusy('invite');
    setError(null);
    try {
      const invite = await api<Invite>(`/travel-spaces/${id}/invites`, {
        method: 'POST',
        token,
        body: { role, days: 7 },
      });
      await load();
      await Share.share({ message: `Join my trip on Travel OS: travelos://invite/${invite.token}` });
    } catch {
      setError('Could not create the invite link.');
    } finally {
      setBusy(null);
    }
  }

  async function removeMember(m: Member) {
    if (!(await confirmAction('Remove member', `Remove ${m.display_name ?? m.email ?? 'this person'} from the trip?`, 'Remove'))) return;
    void run(m.user_id, () => api(`/travel-spaces/${id}/members/${m.user_id}`, { method: 'DELETE', token }), 'Could not remove that person.');
  }

  async function leave() {
    if (!(await confirmAction('Leave trip', 'You will lose access to this trip.', 'Leave'))) return;
    setBusy('leave');
    try {
      await api(`/travel-spaces/${id}/leave`, { method: 'POST', token });
      router.replace('/(tabs)/trips' as never);
    } catch {
      setError('Could not leave. Owners must hand over the trip first.');
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Title>People</Title>
      <ErrorNote message={error} />
      {me ? <Muted>{`You are ${me.role === 'owner' ? 'the owner' : `a ${me.role}`}. ${BLURB[me.role]}.`}</Muted> : null}

      {members.map((m) => (
        <Card key={m.user_id}>
          <Text style={styles.name}>
            {m.display_name ?? m.email ?? 'Traveller'}
            {m.is_you ? ' (you)' : ''}
          </Text>
          {m.email && m.display_name ? <Muted>{m.email}</Muted> : null}
          <View style={styles.chips}>
            {m.role === 'owner' || !isOwner || m.is_you ? (
              <Chip label={m.role} />
            ) : (
              ASSIGNABLE.map((r) => (
                <PressableScale
                  key={r}
                  onPress={() =>
                    void run(
                      m.user_id,
                      () => api(`/travel-spaces/${id}/members/${m.user_id}`, { method: 'PATCH', token, body: { role: r } }),
                      'Could not change that role.',
                    )
                  }>
                  <View style={[styles.pick, m.role === r && styles.picked]}>
                    <Text style={[styles.pickText, m.role === r && { color: '#fff' }]}>{r}</Text>
                  </View>
                </PressableScale>
              ))
            )}
          </View>
          {isOwner && !m.is_you && m.role !== 'owner' ? (
            <PressableScale onPress={() => void removeMember(m)}>
              <Text style={styles.danger}>{busy === m.user_id ? 'Working…' : 'Remove'}</Text>
            </PressableScale>
          ) : null}
        </Card>
      ))}

      {isOwner ? (
        <Card>
          <Text style={styles.name}>Invite someone</Text>
          <Muted>Links work for 7 days. Pick what they can do.</Muted>
          <View style={styles.chips}>
            {ASSIGNABLE.map((r) => (
              <PressableScale key={r} onPress={() => setRole(r)}>
                <View style={[styles.pick, role === r && styles.picked]}>
                  <Text style={[styles.pickText, role === r && { color: '#fff' }]}>{r}</Text>
                </View>
              </PressableScale>
            ))}
          </View>
          <Muted>{BLURB[role]}</Muted>
          <Button label="Create link and share" busy={busy === 'invite'} onPress={() => void createAndShare()} />
          {invites.map((inv) => (
            <View key={inv.id} style={styles.invite}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickText}>{inv.role} link</Text>
                <Muted>{`Expires ${prettyDay(inv.expires_at)}`}</Muted>
              </View>
              <PressableScale onPress={() => void Share.share({ message: `Join my trip on Travel OS: travelos://invite/${inv.token}` })}>
                <Text style={styles.link}>Share</Text>
              </PressableScale>
              <PressableScale
                onPress={() =>
                  void run(inv.id, () => api(`/travel-spaces/${id}/invites/${inv.id}`, { method: 'DELETE', token }), 'Could not revoke that link.')
                }>
                <Text style={styles.danger}>Revoke</Text>
              </PressableScale>
            </View>
          ))}
        </Card>
      ) : null}

      {me && !isOwner ? <Button label="Leave this trip" tone="quiet" busy={busy === 'leave'} onPress={() => void leave()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  pick: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  picked: { backgroundColor: theme.moss, borderColor: theme.moss },
  pickText: { color: theme.ink, fontWeight: '600', textTransform: 'capitalize' },
  danger: { color: theme.danger, fontWeight: '700' },
  link: { color: theme.moss, fontWeight: '700' },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 8 },
});
