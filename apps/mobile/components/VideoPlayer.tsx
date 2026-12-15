import { VideoView, useVideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { api, apiUrl } from '@/lib/api';

type Props = { token: string; photoId: string };

/** Plays a trip video. Give it a `key` of the photo id so a new video starts fresh. Fetches a short-lived direct link first (no server bandwidth); falls back to the API's own file route. */
export function TripVideo({ token, photoId }: Props) {
  const [source, setSource] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ url: string }>(`/memories/photos/${photoId}/url`, { token })
      .then((r) => live && setSource({ uri: r.url }))
      .catch(() => live && setSource({ uri: apiUrl(`/memories/photos/${photoId}/file`), headers: { Authorization: `Bearer ${token}` } }));
    return () => {
      live = false;
    };
  }, [photoId, token]);

  if (failed) {
    return (
      <View style={styles.box}>
        <Text style={styles.note}>This video could not be played. Try Save to my phone instead.</Text>
      </View>
    );
  }
  if (!source) {
    return (
      <View style={styles.box}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }
  return <Player source={source} onError={() => setFailed(true)} />;
}

function Player({ source, onError }: { source: { uri: string; headers?: Record<string, string> }; onError: () => void }) {
  const player = useVideoPlayer(source, (p) => {
    p.play();
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    return () => sub.remove();
  }, [player, onError]);
  return <VideoView player={player} style={styles.box} nativeControls fullscreenOptions={{ enable: true }} contentFit="contain" />;
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  note: { color: '#bbb', textAlign: 'center', paddingHorizontal: 32 },
});
