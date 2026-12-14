import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * One place that turns meaning into a haptic (UI/UX plan 3.4).
 *
 * - select: chip, segment, picker step, keypad digit, tab bar press
 * - light: save or heart, pull-to-refresh threshold
 * - medium: long-press pickup, swipe passing its commit point
 * - success: a server-confirmed outcome (saved, settled, created, imported)
 * - warning: price alert, queued offline, shares that do not add up yet
 * - error: validation failure, save failed, rollback
 *
 * Not for scrolling or for taps on ordinary links and rows (the tab bar is the one navigation exception). Meaning is never carried by a haptic alone,
 * because iOS turns them off in Low Power Mode and while dictating. The user can switch them
 * off on this device (Profile, Haptics and motion).
 */

const KEY = 'travelos.haptics.enabled';
let enabled = true;
const listeners = new Set<(value: boolean) => void>();

void AsyncStorage.getItem(KEY)
  .then((value) => {
    if (value === '0') setEnabledLocal(false);
  })
  .catch(() => undefined);

function setEnabledLocal(value: boolean) {
  enabled = value;
  listeners.forEach((listener) => listener(value));
}

export function hapticsEnabled() {
  return enabled;
}

export async function setHapticsEnabled(value: boolean) {
  setEnabledLocal(value);
  await AsyncStorage.setItem(KEY, value ? '1' : '0').catch(() => undefined);
  if (value) select();
}

/** The current setting, kept in step with the switch. */
export function useHapticsEnabled(): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(enabled);
  useEffect(() => {
    listeners.add(setValue);
    setValue(enabled);
    return () => {
      listeners.delete(setValue);
    };
  }, []);
  return [value, (next) => void setHapticsEnabled(next)];
}

function run(ios: () => Promise<void>, android?: Haptics.AndroidHaptics) {
  if (!enabled || Platform.OS === 'web') return;
  const call = Platform.OS === 'android' && android ? () => Haptics.performAndroidHapticsAsync(android) : ios;
  void call().catch(() => undefined);
}

export function select() {
  run(() => Haptics.selectionAsync(), Haptics.AndroidHaptics.Segment_Tick);
}

export function light() {
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), Haptics.AndroidHaptics.Context_Click);
}

export function medium() {
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium), Haptics.AndroidHaptics.Long_Press);
}

export function success() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), Haptics.AndroidHaptics.Confirm);
}

export function warning() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning), Haptics.AndroidHaptics.Reject);
}

export function error() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error), Haptics.AndroidHaptics.Reject);
}

/** Older name for `select`, kept so existing screens keep working. */
export const tap = select;
