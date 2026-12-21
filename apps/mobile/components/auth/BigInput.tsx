import { SymbolView, type SFSymbol } from 'expo-symbols';
import { forwardRef, useImperativeHandle, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated';

import { duration, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, space, theme } from '@/components/tokens';

/**
 * The large one-question input used in sign-in and the account step: an icon, roomy text, a moss ring
 * while focused and a tick that pops in once the value is good. Autofill hints are passed straight
 * through, so the phone still offers the person's email and name.
 */
export type BigInputHandle = ComponentRef<typeof TextInput>;

export const BigInput = forwardRef<BigInputHandle | null, {
  label: string;
  icon: SFSymbol;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  valid?: boolean;
  autoFocus?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: 'given-name' | 'family-name' | 'email' | 'username-new';
  textContentType?: TextInputProps['textContentType'];
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: () => void;
  autoCorrect?: boolean;
}>(function BigInput(
  { label, icon, value, onChangeText, placeholder, valid, autoFocus, keyboardType, autoCapitalize = 'none', autoComplete, textContentType, returnKeyType = 'next', onSubmitEditing, autoCorrect = false },
  ref,
) {
  useScheme();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const field = useRef<BigInputHandle>(null);
  useImperativeHandle(ref, () => field.current as BigInputHandle, []);
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, focused && styles.labelOn]}>{label}</Text>
      <Pressable onPress={() => field.current?.focus()} style={[styles.box, focused && styles.boxOn]} accessible={false}>
        <SymbolView name={icon} size={20} tintColor={focused ? theme.moss : theme.faint} />
        <TextInput
          ref={field}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.faint}
          autoFocus={autoFocus}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          textContentType={textContentType}
          autoCorrect={autoCorrect}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          submitBehavior={returnKeyType === 'next' ? 'submit' : 'blurAndSubmit'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
          accessibilityLabel={label}
        />
        {valid ? (
          <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(14)} exiting={reduced ? undefined : ZoomOut.duration(duration.instant)}>
            <SymbolView name="checkmark.circle.fill" size={22} tintColor={theme.moss} />
          </Animated.View>
        ) : null}
      </Pressable>
    </View>
  );
});

const styles = createStyles(() => ({
  wrap: { gap: space.xs },
  label: { color: theme.muted, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  labelOn: { color: theme.moss },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 60,
    paddingHorizontal: space.lg,
    borderRadius: radius.row + 2,
    borderWidth: 1.5,
    borderColor: theme.line,
    backgroundColor: theme.surface,
  },
  boxOn: { borderColor: theme.moss, backgroundColor: theme.mossFill },
  input: { flex: 1, color: theme.ink, fontSize: 19, fontWeight: '600', paddingVertical: space.md },
}));
