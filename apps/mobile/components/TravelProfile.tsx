import { useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';

import { ChoicePicker } from '@/components/Pickers';
import { theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type { Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

// Phase 2 profile fields (PRD C1). Each change saves on its own, so nothing else is overwritten.

export const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'nl', label: 'Nederlands' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'zh-Hans', label: '简体中文' },
  { value: 'zh-Hant', label: '繁體中文' },
  { value: 'ar', label: 'العربية' },
];

const BUDGETS = [
  { value: 'shoestring', label: 'Shoestring' },
  { value: 'mid', label: 'Mid-range' },
  { value: 'comfort', label: 'Comfort' },
  { value: 'luxury', label: 'Luxury' },
] as const;

const SUGGESTIONS = {
  interests: ['Food', 'Museums', 'Hiking', 'Beaches', 'Nightlife', 'History', 'Shopping', 'Art', 'Nature', 'Photography'],
  food_preferences: ['Vegetarian', 'Vegan', 'Halal', 'Kosher', 'Gluten-free', 'Dairy-free', 'Nut allergy', 'Seafood allergy'],
  accommodation_preferences: ['Hotel', 'Apartment', 'Hostel', 'Kitchen', 'Workspace', 'Quiet room', 'Pool', 'Pet-friendly'],
} as const;

type TagField = keyof typeof SUGGESTIONS;

const TAG_LABELS: Record<TagField, string> = {
  interests: 'Interests',
  food_preferences: 'Food and dietary needs',
  accommodation_preferences: 'Places to stay',
};

export function TravelProfile({
  token,
  prefs,
  onSaved,
  onError,
}: {
  token: string;
  prefs: Preferences;
  onSaved: (prefs: Preferences) => void;
  onError: (message: string | null) => void;
}) {
  useScheme();
  // A draft only while typing; otherwise show what the server has.
  const [draft, setDraft] = useState<string | null>(null);
  const notes = draft ?? prefs.accessibility_notes ?? '';

  async function save(change: Partial<Preferences>) {
    onSaved({ ...prefs, ...change });
    try {
      onSaved(await api<Preferences>('/preferences', { method: 'PUT', token, body: change }));
      onError(null);
    } catch (err) {
      onSaved(prefs);
      onError(err instanceof ApiError ? err.message : 'Could not save your profile.');
    }
  }

  const languageKnown = LANGUAGES.some((item) => item.value === prefs.locale);

  return (
    <View style={styles.wrap}>
      <ChoicePicker
        label="Language"
        value={prefs.locale}
        options={languageKnown ? LANGUAGES : [{ value: prefs.locale, label: prefs.locale }, ...LANGUAGES]}
        onChange={(locale) => void save({ locale })}
      />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.value}>Follow my phone&apos;s time zone</Text>
          <Text style={styles.hint}>
            {prefs.timezone_auto === false
              ? `Fixed to ${prefs.timezone}. Nightly email sync runs at midnight there.`
              : `Now ${prefs.timezone}. Changes when you travel.`}
          </Text>
        </View>
        <Switch
          value={prefs.timezone_auto !== false}
          onValueChange={(on) => void save({ timezone_auto: on })}
          trackColor={{ true: theme.moss, false: theme.line }}
          accessibilityLabel="Follow my phone's time zone"
        />
      </View>

      <Text style={styles.label}>Budget</Text>
      <View style={styles.chips}>
        {BUDGETS.map((item) => {
          const on = prefs.budget_level === item.value;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => void save({ budget_level: on ? null : item.value })}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {(Object.keys(SUGGESTIONS) as TagField[]).map((field) => (
        <TagEditor key={field} field={field} values={prefs[field] ?? []} onChange={(next) => void save({ [field]: next })} />
      ))}

      <Text style={styles.label}>Accessibility needs</Text>
      <TextInput
        value={notes}
        onChangeText={setDraft}
        onBlur={() => {
          setDraft(null);
          if (notes.trim() !== (prefs.accessibility_notes ?? '')) void save({ accessibility_notes: notes.trim() || null });
        }}
        placeholder="e.g. step-free access, ground-floor room, extra time at connections"
        placeholderTextColor={theme.muted}
        multiline
        maxLength={1000}
        style={[styles.input, styles.notes]}
      />
    </View>
  );
}

function TagEditor({ field, values, onChange }: { field: TagField; values: string[]; onChange: (next: string[]) => void }) {
  useScheme();
  const [draft, setDraft] = useState('');
  const lower = values.map((item) => item.toLowerCase());
  const extras = values.filter((item) => !SUGGESTIONS[field].some((s) => s.toLowerCase() === item.toLowerCase()));
  const options = [...SUGGESTIONS[field], ...extras];

  function toggle(tag: string) {
    const index = lower.indexOf(tag.toLowerCase());
    onChange(index >= 0 ? values.filter((_, i) => i !== index) : [...values, tag]);
  }

  function add() {
    const tag = draft.trim().replace(/\s+/g, ' ');
    setDraft('');
    if (!tag || lower.includes(tag.toLowerCase())) return;
    onChange([...values, tag.slice(0, 40)]);
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{TAG_LABELS[field]}</Text>
      <View style={styles.chips}>
        {options.map((tag) => {
          const on = lower.includes(tag.toLowerCase());
          return (
            <Pressable
              key={tag}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => toggle(tag)}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{tag}</Text>
            </Pressable>
          );
        })}
      </View>
      {values.length < 20 ? (
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          onBlur={add}
          placeholder="Add your own"
          placeholderTextColor={theme.muted}
          returnKeyType="done"
          maxLength={40}
          style={styles.input}
        />
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  wrap: { gap: 10 },
  row: {
    backgroundColor: theme.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  label: { color: theme.muted, fontSize: 12, fontWeight: '600', marginTop: 4 },
  value: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  hint: { color: theme.muted, fontSize: 12, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.card,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOn: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  chipText: { color: theme.ink, fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: theme.moss },
  input: {
    backgroundColor: theme.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.ink,
    fontSize: 15,
  },
  notes: { minHeight: 80, textAlignVertical: 'top' },
}));
