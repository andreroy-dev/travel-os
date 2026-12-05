import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { Sheet } from '@/components/Sheet';
import { Button, theme } from '@/components/ui';
import { createStyles, useScheme } from '@/components/theme';

export function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dateFromIso(value: string | null | undefined): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function pretty(date: Date) {
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** A date row that opens its calendar in a modal sheet (iOS) or the system dialog (Android). */
export function DateField({
  label,
  value,
  onChange,
  placeholder,
  minimumDate,
  clearable = true,
}: {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  placeholder: string;
  minimumDate?: Date | null;
  clearable?: boolean;
}) {
  useScheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(value ?? minimumDate ?? new Date());

  function show() {
    setDraft(value ?? minimumDate ?? new Date());
    setOpen(true);
  }

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <Pressable style={[styles.picker, { flex: 1 }]} onPress={show}>
          <Text style={value ? styles.value : styles.placeholder}>{value ? pretty(value) : placeholder}</Text>
        </Pressable>
        {clearable && value ? (
          <Pressable onPress={() => onChange(null)} hitSlop={10} accessibilityLabel={`Clear ${label}`}>
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode="date"
          minimumDate={minimumDate ?? undefined}
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === 'set' && date) onChange(date);
          }}
        />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            minimumDate={minimumDate ?? undefined}
            onChange={(_, date) => date && setDraft(date)}
          />
          <Button
            label="Done"
            onPress={() => {
              onChange(draft);
              setOpen(false);
            }}
          />
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  picker: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 14,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  value: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  placeholder: { color: theme.faint, fontSize: 16 },
  clear: { color: theme.moss, fontWeight: '700' },
}));
