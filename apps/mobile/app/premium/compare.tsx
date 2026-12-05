import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Screen, Title, theme } from '@/components/ui';
import { gb, loadPlan, type PlanInfo } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

/** Free against Premium, with the real limits from the server. */
export default function CompareScreen() {
  useScheme();
  const router = useRouter();
  const { token } = useSession();
  const [info, setInfo] = useState<PlanInfo | null>(null);
  useEffect(() => {
    if (token) loadPlan(token).then(setInfo).catch(() => undefined);
  }, [token]);

  const f = info?.limits;
  const p = info?.premium_limits;
  const rows: [string, string, string][] = [
    ['Spaces, itinerary, decisions', 'Yes', 'Yes'],
    ['Expense ledger and wallet', 'Yes', 'Yes'],
    ['AI requests a month', f ? String(f.ai_monthly_requests) : '…', p ? String(p.ai_monthly_requests) : '…'],
    ['AI requests a day', f ? String(f.ai_daily_requests) : '…', p ? String(p.ai_daily_requests) : '…'],
    ['Active Travel Spaces', f ? (f.max_spaces ? String(f.max_spaces) : 'No limit') : '…', p ? (p.max_spaces ? String(p.max_spaces) : 'No limit') : '…'],
    ['Shared photo storage', f ? gb(f.photo_quota_bytes) : '…', p ? gb(p.photo_quota_bytes) : '…'],
  ];
  return (
    <Screen>
      <Title>Free or Premium</Title>
      <Text style={styles.sub}>Core organisation is always free</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={[styles.label, styles.head]} />
          <Text style={[styles.cell, styles.head]}>Free</Text>
          <Text style={[styles.cell, styles.head, styles.prem]}>Premium</Text>
        </View>
        {rows.map(([label, free, premium]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.cell}>{free}</Text>
            <Text style={[styles.cell, styles.prem]}>{premium}</Text>
          </View>
        ))}
      </View>
      <Button label="See Premium" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = createStyles(() => ({
  sub: { color: theme.muted },
  card: { backgroundColor: theme.card, borderRadius: 24, padding: 14, gap: 4, borderWidth: 1, borderColor: theme.line },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line },
  label: { flex: 2, color: theme.ink, fontWeight: '700' },
  cell: { flex: 1, textAlign: 'center', color: theme.muted },
  prem: { color: theme.moss, fontWeight: '800' },
  head: { fontWeight: '700' },
}));
