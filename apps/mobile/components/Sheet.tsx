import { ReactNode, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';

import { spring, useReducedMotion } from '@/components/motion';
import { radius, theme, type } from '@/components/tokens';
import { light } from '@/lib/haptics';
import { createStyles, useScheme } from '@/components/theme';

/**
 * Bottom sheet (plan 3.2). Drag the grabber or header down to dismiss, tap the scrim, or the close button.
 * `size="medium"` opens at about half height; `"large"` (default) grows to 88%.
 * `footer` stays pinned under the scrolling body (the sheet's primary action).
 * `error` shows inside the sheet, above the footer, so it is never hidden behind it.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  error,
  size = 'large',
  dismissKey,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  error?: string | null;
  size?: 'medium' | 'large';
  /** Change this to animate the sheet out (then onClose runs), e.g. to hand off to the paywall. */
  dismissKey?: number;
}) {
  useScheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(visible);
  const off = height;
  const y = useSharedValue(reduced ? 0 : off);
  const dim = useSharedValue(0);
  const keyboard = useAnimatedKeyboard();
  const bottomInset = insets.bottom + 12;
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, y.value) }],
    bottom: keyboard.height.value,
    paddingBottom: keyboard.height.value > 0 ? 12 : bottomInset,
  }));
  const scrim = useAnimatedStyle(() => ({ opacity: dim.value }));

  useEffect(() => {
    if (!visible) {
      setShown(false);
      return;
    }
    setShown(true);
    y.value = reduced ? 0 : off;
    y.value = reduced ? 0 : withSpring(0, spring.sheet);
    dim.value = withTiming(1, { duration: reduced ? 0 : 220 });
  }, [dim, off, reduced, visible, y]);

  function finish() {
    setShown(false);
    onClose();
  }

  function dismiss() {
    dim.value = withTiming(0, { duration: reduced ? 0 : 180 });
    y.value = withTiming(reduced ? 0 : off, { duration: reduced ? 0 : 240 }, (done) => {
      if (done) runOnJS(finish)();
    });
  }

  useEffect(() => {
    if (dismissKey) dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dismissKey]);

  const drag = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-20, 20],
    onUpdate: (event) => {
      'worklet';
      y.value = Math.max(0, event.translationY);
      dim.value = Math.max(0.2, 1 - event.translationY / 600);
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.translationY > 120 || event.velocityY > 900) {
        runOnJS(light)();
        runOnJS(dismiss)();
      } else {
        y.value = withSpring(0, spring.sheet);
        dim.value = withTiming(1, { duration: 150 });
      }
    },
  });

  if (!shown && !visible) return null;

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={dismiss} statusBarTranslucent>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[styles.scrim, scrim]}>
          <Pressable style={styles.fill} onPress={dismiss} accessibilityLabel="Close" accessibilityRole="button" />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[styles.sheet, { maxHeight: size === 'medium' ? '55%' : '88%' }, panel]}>
          <GestureDetector gesture={drag}>
            <View>
              <View style={styles.handle} />
              <View style={styles.head}>
                <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
                  {title}
                </Text>
                <Pressable
                  onPress={dismiss}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  style={styles.close}>
                  <SymbolView name="xmark" size={13} weight="bold" tintColor={theme.muted} />
                </Pressable>
              </View>
            </View>
          </GestureDetector>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets={false}
            contentContainerStyle={styles.body}>
            {children}
          </ScrollView>
          {error ? (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = createStyles(() => ({
  fill: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: theme.scrim },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.sheet,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
  },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: radius.pill, backgroundColor: theme.line, marginBottom: 6 },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 4,
    gap: 12,
  },
  title: { ...type.title3, color: theme.ink, flex: 1 },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: 20, paddingTop: 12, gap: 12, paddingBottom: 20 },
  error: { marginHorizontal: 20, marginBottom: 8, padding: 12, borderRadius: radius.row, backgroundColor: theme.negativeSoft },
  errorText: { color: theme.negative, fontSize: 15, fontWeight: '600' },
  footer: { paddingHorizontal: 20, paddingTop: 8, gap: 8 },
}));
