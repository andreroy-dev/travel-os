/**
 * Native side of Copy sticker and Instagram Stories (spec 11.5). Both native modules are loaded
 * lazily and guarded: in Expo Go or an older development build without them, Copy sticker falls
 * back to the share sheet and the Instagram button stays hidden. Web uses shareNative.web.ts.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { Linking, NativeModules, Platform, Share, TurboModuleRegistry } from 'react-native';
import type { Social } from 'react-native-share';

import { metaAppId, type StoryPayload } from './shareActions';

type ClipboardModule = typeof import('expo-clipboard');
type ShareModule = typeof import('react-native-share').default;

/** EXPO_PUBLIC_META_APP_ID, inlined at bundle time. Empty means the Instagram button is hidden. */
export const META_APP_ID = metaAppId(process.env.EXPO_PUBLIC_META_APP_ID);

let clipboard: ClipboardModule | null | undefined;
let share: ShareModule | null | undefined;

function loadClipboard(): ClipboardModule | null {
  if (clipboard !== undefined) return clipboard;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    clipboard = require('expo-clipboard') as ClipboardModule;
  } catch {
    clipboard = null;
  }
  return clipboard;
}

function loadShare(): ShareModule | null {
  if (share !== undefined) return share;
  share = null;
  try {
    // react-native-share looks its module up with getEnforcing at import time, which throws when it isn't linked.
    if (!TurboModuleRegistry.get('RNShare') && !NativeModules.RNShare) return share;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    share = (require('react-native-share') as { default: ShareModule }).default;
  } catch {
    share = null;
  }
  return share;
}

/**
 * Put a PNG file on the clipboard as an image. expo-clipboard keeps PNG (and its alpha) on both
 * platforms: iOS sets a UIImage on the general pasteboard, Android re-encodes it as PNG behind a
 * content:// URI. Returns false when this phone or build can't copy images.
 */
export async function copyPngToClipboard(uri: string): Promise<boolean> {
  const mod = loadClipboard();
  if (!mod) return false;
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    await mod.setImageAsync(base64);
    return true;
  } catch {
    return false;
  }
}

/** True when Instagram is installed and this build can hand it a Story. */
export async function instagramStoriesReady(): Promise<boolean> {
  if (!META_APP_ID) return false;
  const mod = loadShare();
  if (!mod) return false;
  try {
    if (Platform.OS === 'ios') return await Linking.canOpenURL('instagram-stories://share');
    if (Platform.OS === 'android') return (await mod.isPackageInstalled('com.instagram.android')).isInstalled;
  } catch {
    return false;
  }
  return false;
}

/** Open Instagram's Story composer with the card. Throws when the share module is missing or Instagram refuses. */
export async function shareToInstagramStories(payload: StoryPayload): Promise<void> {
  const mod = loadShare();
  if (!mod) throw new Error('Instagram sharing is not available in this build.');
  await mod.shareSingle({ ...payload, social: mod.Social.INSTAGRAM_STORIES as Social.InstagramStories });
}

/**
 * Share sheet with the card and a line of text (the public link, spec 11.5). Uses react-native-share
 * when this build has it, else React Native's Share on iOS (which takes a file URL and a message).
 * Returns false when neither can send both, so the caller shares the image alone.
 */
export async function shareImageWithMessage(uri: string, png: boolean, message: string): Promise<boolean> {
  const mod = loadShare();
  if (mod) {
    await mod.open({ url: uri, type: png ? 'image/png' : 'image/jpeg', message, failOnCancel: false });
    return true;
  }
  if (Platform.OS === 'ios') {
    await Share.share({ url: uri, message });
    return true;
  }
  return false;
}
