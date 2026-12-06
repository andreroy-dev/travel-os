import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';

import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/tokens';

export type PickItem = { key: string; label: string; sub?: string };

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** A full-screen searchable list. `allowTyped` adds a "Use “…”" row so nothing missing from the list blocks anyone. */
export function SearchPicker({
  visible,
  title,
  items,
  onPick,
  onClose,
  allowTyped = false,
}: {
  visible: boolean;
  title: string;
  items: PickItem[];
  onPick: (item: PickItem) => void;
  onClose: () => void;
  allowTyped?: boolean;
}) {
  useScheme();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? items.filter((i) => fold(i.label).includes(q)) : items;
  }, [items, query]);

  const close = () => {
    setQuery('');
    onClose();
  };
  const pick = (item: PickItem) => {
    setQuery('');
    onPick(item);
  };
  const typed = query.trim();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={styles.modal}>
        <Text style={styles.title}>{title}</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={theme.muted}
          style={styles.search}
          autoCapitalize="words"
          autoCorrect={false}
        />
        <FlatList
          data={shown}
          keyExtractor={(item) => item.key}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            allowTyped && typed && !shown.some((i) => fold(i.label) === fold(typed)) ? (
              <Pressable style={styles.row} onPress={() => pick({ key: `typed:${typed}`, label: typed })}>
                <Text style={styles.label}>Use “{typed}”</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={allowTyped ? undefined : <Text style={styles.sub}>No match.</Text>}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => pick(item)}>
              <Text style={styles.label}>{item.label}</Text>
              {item.sub ? <Text style={styles.sub}>{item.sub}</Text> : null}
            </Pressable>
          )}
        />
        <Pressable onPress={close} style={{ padding: 14, alignItems: 'center' }}>
          <Text style={styles.label}>Close</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

/** A field-shaped button that opens a picker. */
export function PickerField({ label, value, placeholder, onPress, disabled }: { label: string; value: string; placeholder: string; onPress: () => void; disabled?: boolean }) {
  useScheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.field, disabled && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.fieldRow}>
        <Text style={[styles.fieldValue, !value && { color: theme.muted }]}>{value || placeholder}</Text>
        <Text style={styles.chevron}>⌄</Text>
      </View>
    </Pressable>
  );
}

const styles = createStyles(() => ({
  modal: { flex: 1, backgroundColor: theme.paper, paddingTop: 60, paddingHorizontal: 18, gap: 12 },
  title: { color: theme.ink, fontSize: 24, fontWeight: '800' },
  search: { backgroundColor: theme.card, borderRadius: 14, borderWidth: 1, borderColor: theme.line, padding: 14, fontSize: 16, color: theme.ink },
  row: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.line, gap: 2 },
  label: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  sub: { color: theme.muted, fontSize: 13 },
  field: { backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  fieldLabel: { color: theme.muted, fontSize: 12, fontWeight: '600' },
  fieldRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldValue: { color: theme.ink, fontSize: 16, flex: 1 },
  chevron: { color: theme.muted, fontSize: 18 },
}));
