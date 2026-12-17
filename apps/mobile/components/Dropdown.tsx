import { type ComponentRef, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { light } from '@/lib/haptics';

export type DropdownOption = { value: string; label: string; meta?: string | null };

/**
 * A compact select showing the current choice, which opens a menu anchored right under it.
 * Picking an option closes the menu and calls `onChange`.
 *
 * - `box`: a bordered row with a small caption (form-style).
 * - `title`: the screen heading itself with a down arrow (Home's trip name).
 * - `link`: plain text with a down arrow, for a line under a heading (Discover's trip and city).
 */
export function Dropdown({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choose',
  variant = 'box',
  muted = false,
}: {
  /** Small caption above the value, e.g. "Trip" or "City". */
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  variant?: 'box' | 'title' | 'link';
  /** For `link`: draw the text in the muted colour (a secondary choice). */
  muted?: boolean;
}) {
  useScheme();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const { height, width: screenWidth } = useWindowDimensions();
  const [menu, setMenu] = useState<{ x: number; y: number; width: number; up: boolean } | null>(null);
  const selected = options.find((option) => option.value === value);
  const menuHeight = Math.min(options.length * 52 + 12, 320);
  const shown = selected?.label ?? placeholder;
  const a11y = `${label}: ${shown}. Change`;

  function open() {
    light();
    trigger.current?.measureInWindow((x, y, width, h) => {
      // Open upwards when there is no room below.
      const up = y + h + 6 + menuHeight > height - 40;
      // A text trigger can be narrow, so give the menu a sensible width and keep it on screen.
      const menuWidth = Math.min(Math.max(width, 260), screenWidth - 32);
      const left = Math.max(16, Math.min(x, screenWidth - 16 - menuWidth));
      setMenu({ x: left, width: menuWidth, up, y: up ? y - 6 - menuHeight : y + h + 6 });
    });
  }

  return (
    <>
      <View ref={trigger} collapsable={false} style={variant === 'box' ? undefined : styles.inlineWrap}>
        {variant === 'box' ? (
          <PressableScale onPress={open} style={styles.trigger} accessibilityRole="button" accessibilityLabel={a11y}>
            <View style={{ flex: 1 }}>
              <Text style={styles.caption}>{label}</Text>
              <Text style={styles.value} numberOfLines={1}>
                {shown}
                {selected?.meta ? <Text style={styles.valueMeta}>{`  ·  ${selected.meta}`}</Text> : null}
              </Text>
            </View>
            <SymbolView name="chevron.up.chevron.down" tintColor={theme.muted} size={14} />
          </PressableScale>
        ) : (
          <Pressable
            onPress={open}
            hitSlop={8}
            style={({ pressed }) => [styles.inline, pressed && { opacity: 0.55 }]}
            accessibilityRole="button"
            accessibilityLabel={a11y}>
            <Text
              style={variant === 'title' ? styles.titleText : [styles.linkText, muted && { color: theme.muted }]}
              numberOfLines={1}>
              {shown}
            </Text>
            <SymbolView
              name="chevron.down"
              tintColor={variant === 'title' ? theme.ink : muted ? theme.muted : theme.ink}
              size={variant === 'title' ? 16 : 12}
              weight="bold"
            />
          </Pressable>
        )}
      </View>
      <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={styles.scrim} onPress={() => setMenu(null)} accessibilityLabel="Close menu" />
        {menu ? (
          <View style={[styles.menu, { top: menu.y, left: menu.x, width: menu.width, maxHeight: menuHeight }]}>
            <ScrollView bounces={false} contentContainerStyle={{ padding: 6 }}>
              {options.map((option) => {
                const on = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      setMenu(null);
                      if (!on) onChange(option.value);
                    }}
                    style={({ pressed }) => [styles.option, (on || pressed) && styles.optionOn]}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: on }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionText, on && styles.optionTextOn]} numberOfLines={1}>
                        {option.label}
                      </Text>
                      {option.meta ? <Text style={styles.optionMeta}>{option.meta}</Text> : null}
                    </View>
                    {on ? <SymbolView name="checkmark" tintColor={theme.moss} size={14} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = createStyles(() => ({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  caption: { color: theme.muted, fontSize: 11, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' },
  value: { color: theme.ink, fontSize: 16, fontWeight: '700', marginTop: 1 },
  valueMeta: { color: theme.muted, fontSize: 13, fontWeight: '500' },
  inlineWrap: { alignSelf: 'flex-start', maxWidth: '100%' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { ...text.largeTitle, color: theme.ink, flexShrink: 1 },
  linkText: { fontSize: 16, fontWeight: '700', color: theme.ink, flexShrink: 1 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  menu: {
    position: 'absolute',
    backgroundColor: theme.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.line,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    overflow: 'hidden',
  },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, minHeight: 40 },
  optionOn: { backgroundColor: theme.paper },
  optionText: { color: theme.ink, fontSize: 15, fontWeight: '500' },
  optionTextOn: { fontWeight: '700' },
  optionMeta: { color: theme.muted, fontSize: 12, marginTop: 1 },
}));
