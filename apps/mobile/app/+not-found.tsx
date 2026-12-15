import { Stack, router } from 'expo-router';
import { Text, View } from 'react-native';

import { Appear } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Button, IconTile, theme } from '@/components/ui';

export default function NotFoundScreen() {
  useScheme();
  return (
    <View style={styles.page}>
      <Stack.Screen options={{ title: '' }} />
      <Appear>
        <View style={styles.column}>
          <IconTile icon="map" tint="teal" size={64} />
          <Text style={styles.title}>We could not find that page</Text>
          <Text style={styles.body}>The link may be old, or the trip may no longer be shared with you.</Text>
          <Button label="Go to home" onPress={() => router.replace('/')} />
        </View>
      </Appear>
    </View>
  );
}

const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: theme.paper, justifyContent: 'center', padding: 24 },
  column: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: 14 },
  title: { color: theme.ink, fontSize: 24, lineHeight: 30, fontWeight: '800' },
  body: { color: theme.muted, fontSize: 16, lineHeight: 23, marginBottom: 8 },
}));
