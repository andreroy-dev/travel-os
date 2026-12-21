import { Image } from 'expo-image';
import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { FloatingToast } from '@/components/motion';
import { Card, DangerButton, Muted, Screen, ScreenState, Title, theme } from '@/components/ui';
import { createStyles, useScheme } from '@/components/theme';
import {
  linkObjectLabel, SHARED_LINKS_EMPTY, sharedOn, STOP_SHARING_BODY, STOP_SHARING_TITLE, stopSharingLabel, TOAST_LINK_STOPPED,
} from '@/features/shareCards/linkLogic';
import { listShareLinks, revokeShareLink, type SharedLink } from '@/features/shareCards/links';
import { ApiError, apiUrl } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { SHARE_CARDS } from '@/lib/flags';
import { useSession } from '@/lib/session';

/** The public image route needs no sign-in; thumbnailPath already starts with /api/v1. */
function thumbnailUri(link: SharedLink): string {
  return apiUrl(link.thumbnailPath.replace(/^\/api\/v1/, ''));
}

/** Settings › Privacy › Shared links (share cards spec 11.6): every public card link, with Stop sharing. */
export default function SharedLinksScreen() {
  useScheme();
  const { token } = useSession();
  const [links, setLinks] = useState<SharedLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);

  const load = useCallback(
    async (pull = false) => {
      if (!token) return;
      if (pull) setRefreshing(true);
      try {
        setLinks(await listShareLinks(token));
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not load your shared links.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // A new id each time, so the same message shows again.
  const say = (text: string) => setToast((t) => ({ text, id: (t?.id ?? 0) + 1 }));

  async function stop(link: SharedLink) {
    if (!token || stopping) return;
    if (!(await confirmAction(STOP_SHARING_TITLE, STOP_SHARING_BODY, 'Stop sharing'))) return;
    setStopping(link.shareId);
    try {
      await revokeShareLink(token, link.shareId);
      setLinks((all) => all.filter((l) => l.shareId !== link.shareId));
      say(TOAST_LINK_STOPPED);
    } catch (err) {
      say(err instanceof ApiError ? err.message : 'That did not work. Try again.');
    } finally {
      setStopping(null);
    }
  }

  if (!SHARE_CARDS) return <Redirect href="/privacy" />;

  return (
    <View style={{ flex: 1 }}>
      <Screen onRefresh={() => void load(true)} refreshing={refreshing}>
        <Title>Shared links</Title>
        <Muted>Anyone with one of these links can see that card, without signing in. Stop sharing to turn a link off.</Muted>
        <ScreenState
          loading={loading}
          error={error}
          onRetry={() => {
            setLoading(true);
            void load();
          }}
          empty={links.length === 0 ? { title: 'Nothing shared', body: SHARED_LINKS_EMPTY, icon: 'link' } : null}>
          {links.map((link) => {
            const title = link.title?.trim() || linkObjectLabel(link.object);
            return (
              <Card key={link.shareId}>
                <View style={styles.row}>
                  <Image
                    source={{ uri: thumbnailUri(link) }}
                    style={styles.thumb}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                    accessible={false}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.name} numberOfLines={2}>{title}</Text>
                    <Muted>{linkObjectLabel(link.object)}</Muted>
                    <Muted>{sharedOn(link.createdAt)}</Muted>
                  </View>
                </View>
                <DangerButton
                  label="Stop sharing"
                  compact
                  busy={stopping === link.shareId}
                  accessibilityLabel={stopSharingLabel(title)}
                  onPress={() => void stop(link)}
                />
              </Card>
            );
          })}
        </ScreenState>
      </Screen>
      <FloatingToast message={toast?.text ?? null} id={toast?.id} onHide={() => setToast(null)} bottom={32} />
    </View>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 72, borderRadius: 8, backgroundColor: theme.line },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
}));
