import { SymbolView, type SFSymbol } from 'expo-symbols';
import { ReactNode, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { radius, theme } from '@/components/tokens';
import { medium } from '@/lib/haptics';
import { createStyles, useScheme } from '@/components/theme';

type Action = { label: string; icon: SFSymbol; onPress: () => void };

/**
 * A row with swipe actions (plan 3.2): swipe left to delete, swipe right to edit.
 * The actions also sit in the row's own menu or detail sheet, so a swipe is never the only way.
 * On web the row renders without swipe.
 */
export function SwipeRow({
  children,
  onDelete,
  onEdit,
  deleteLabel = 'Delete',
}: {
  children: ReactNode;
  onDelete?: () => void;
  onEdit?: () => void;
  deleteLabel?: string;
}) {
  useScheme();
  const ref = useRef<SwipeableMethods>(null);
  if (Platform.OS === 'web' || (!onDelete && !onEdit)) return <>{children}</>;
  const del: Action | null = onDelete ? { label: deleteLabel, icon: 'trash', onPress: onDelete } : null;
  const edit: Action | null = onEdit ? { label: 'Edit', icon: 'pencil', onPress: onEdit } : null;

  function run(action: Action | null) {
    ref.current?.close();
    action?.onPress();
  }

  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.6}
      overshootFriction={8}
      leftThreshold={72}
      rightThreshold={72}
      onSwipeableWillOpen={() => medium()}
      onSwipeableOpen={(direction) => run(direction === SwipeDirection.LEFT ? del : edit)}
      renderRightActions={del ? () => <Panel action={del} tone="danger" onPress={() => run(del)} /> : undefined}
      renderLeftActions={edit ? () => <Panel action={edit} tone="moss" onPress={() => run(edit)} /> : undefined}>
      <View style={{ backgroundColor: theme.card }}>{children}</View>
    </ReanimatedSwipeable>
  );
}

function Panel({ action, tone, onPress }: { action: Action; tone: 'danger' | 'moss'; onPress: () => void }) {
  useScheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      onPress={onPress}
      style={[styles.panel, { backgroundColor: tone === 'danger' ? theme.danger : theme.moss }]}>
      <SymbolView name={action.icon} size={18} tintColor={theme.onAccent} />
      <Text style={styles.label}>{action.label}</Text>
    </Pressable>
  );
}

const styles = createStyles(() => ({
  panel: { width: 88, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: radius.row },
  label: { color: theme.onAccent, fontSize: 13, fontWeight: '700' },
}));
