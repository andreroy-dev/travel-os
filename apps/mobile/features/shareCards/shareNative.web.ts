/** Web stub for shareNative.ts: no image clipboard export and no Instagram Stories on web. */
import type { StoryPayload } from './shareActions';

export const META_APP_ID = '';

export async function copyPngToClipboard(_uri: string): Promise<boolean> {
  return false;
}

export async function instagramStoriesReady(): Promise<boolean> {
  return false;
}

export async function shareToInstagramStories(_payload: StoryPayload): Promise<void> {
  throw new Error('Instagram Stories is not available on web.');
}

export async function shareImageWithMessage(_uri: string, _png: boolean, _message: string): Promise<boolean> {
  return false;
}
