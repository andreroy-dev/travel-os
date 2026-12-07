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
  maximumDate,
  clearable = true,
}: {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  placeholder: string;
  minimumDate?: Date | null;
  maximumDate?: Date | null;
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
          maximumDate={maximumDate ?? undefined}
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
            maximumDate={maximumDate ?? undefined}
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

export function timeFromText(value: string | null | undefined): Date {
  const [h, m] = (value || '19:00').split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

export function timeText(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** A time row ("HH:MM") that opens a time wheel in a modal sheet (iOS) or the system dialog (Android). Nothing is typed. */
export function TimeField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  useScheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(timeFromText(value));

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={styles.picker}
        onPress={() => {
          setDraft(timeFromText(value));
          setOpen(true);
        }}
        accessibilityRole="button"
      >
        <Text style={value ? styles.value : styles.placeholder}>{value || placeholder}</Text>
      </Pressable>
      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode="time"
          is24Hour
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === 'set' && date) onChange(timeText(date));
          }}
        />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
          <DateTimePicker value={draft} mode="time" display="spinner" is24Hour onChange={(_, date) => date && setDraft(date)} />
          <Button
            label="Done"
            onPress={() => {
              onChange(timeText(draft));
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
