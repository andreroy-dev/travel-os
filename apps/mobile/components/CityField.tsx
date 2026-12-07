import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/tokens';
import { Field } from '@/components/ui';
import { api } from '@/lib/api';

type City = { name: string; country: string };

/**
 * A city picker: nothing is listed until two letters are typed, then the cities that start with them.
 * The value only becomes a city when one is tapped, so a stay never carries a half-typed name.
 */
export function CityField({
  label,
  value,
  onChange,
  token,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (city: string) => void;
  token: string | null;
  placeholder?: string;
}) {
  useScheme();
  const [text, setText] = useState(value);
  const [options, setOptions] = useState<City[]>([]);

  useEffect(() => setText(value), [value]);

  useEffect(() => {
    const typed = text.trim();
    if (!token || typed.length < 2 || typed === value) {
      setOptions([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      api<City[]>(`/places/cities?q=${encodeURIComponent(typed)}`, { token })
        .then((rows) => live && setOptions(rows))
        .catch(() => live && setOptions([]));
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, token, value]);

  return (
    <View>
      <Field
        label={label}
        value={text}
        placeholder={placeholder}
        onChangeText={(next) => {
          setText(next);
          if (value) onChange('');
        }}
      />
      {options.length ? (
        <View style={styles.list}>
          {options.map((city) => (
            <Pressable
              key={`${city.name}-${city.country}`}
              style={styles.row}
              onPress={() => {
                setOptions([]);
                setText(city.name);
                onChange(city.name);
              }}>
              <Text style={styles.name}>{city.name}</Text>
              {city.country ? <Text style={styles.country}>{city.country}</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  list: { backgroundColor: theme.card, borderRadius: 14, borderWidth: 1, borderColor: theme.line, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 },
  name: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  country: { color: theme.muted, fontSize: 13 },
}));
