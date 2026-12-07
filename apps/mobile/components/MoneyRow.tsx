import { SymbolView } from 'expo-symbols';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Muted, theme } from '@/components/ui';
import { confirmAction } from '@/lib/confirm';
import { createStyles, useScheme } from '@/components/theme';

/** One money line (expense or monthly cost) with a delete control that asks first. */
export function MoneyRow({
  title,
  detail,
  amount,
  onDelete,
  kind = 'expense',
}: {
  title: string;
  detail?: string;
  amount: string;
  onDelete?: () => Promise<void> | void;
  kind?: 'expense' | 'monthly cost';
}) {
  useScheme();
  async function remove() {
    const ok = await confirmAction(
      `Delete this ${kind}?`,
      `"${title}" (${amount}) will be removed from your totals, budgets and splits.`,
      'Delete',
    );
    if (ok) await onDelete?.();
  }
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {detail ? <Muted>{detail}</Muted> : null}
      </View>
      <Text style={styles.amount}>{amount}</Text>
      {onDelete ? (
        <PressableScale onPress={remove} style={styles.delete} accessibilityLabel={`Delete ${kind} ${title}`}>
          <SymbolView name="trash" size={18} tintColor={theme.danger} fallback={<Text style={styles.deleteLabel}>Delete</Text>} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.line },
  title: { color: theme.ink, fontWeight: '600', fontSize: 15 },
  amount: { color: theme.ink, fontWeight: '700' },
  delete: { minWidth: 44, height: 44, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: theme.coralLine, backgroundColor: theme.coralSoft, alignItems: 'center', justifyContent: 'center' },
  deleteLabel: { color: theme.danger, fontWeight: '800', fontSize: 13 },
}));
