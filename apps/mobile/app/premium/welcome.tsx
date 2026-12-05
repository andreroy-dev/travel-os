import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { Button, Muted, Screen, theme } from '@/components/ui';

const items = ['Higher AI allowance', 'More trips and members', 'More shared photo storage'];

/** Shown once Premium is active. */
export default function WelcomeScreen() {
  const router = useRouter();
  return (
    <Screen>
      <View style={styles.hero}>
        <View style={styles.crown}>
          <SymbolView name="crown" tintColor="#fff" size={40} />
        </View>
        <Text style={styles.title}>Welcome to Premium</Text>
        <Muted>Your limits are lifted. Nothing changes in how your data is handled.</Muted>
      </View>
      <View style={styles.card}>
        {items.map((item) => (
          <View key={item} style={styles.row}>
            <SymbolView name="checkmark.circle" tintColor={theme.moss} size={22} />
            <View>
              <Text style={styles.name}>{item}</Text>
              <Muted>Active now</Muted>
            </View>
          </View>
        ))}
      </View>
      <Button label="Plan a trip" onPress={() => router.replace('/(tabs)/trips' as never)} />
      <Button label="Done" tone="quiet" onPress={() => router.dismissAll()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  crown: { width: 96, height: 96, borderRadius: 28, backgroundColor: theme.coral, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '800', color: theme.ink, textAlign: 'center' },
  card: { backgroundColor: theme.card, borderRadius: 24, padding: 14, gap: 14, borderWidth: 1, borderColor: theme.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '800' },
});
