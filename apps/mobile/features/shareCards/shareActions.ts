/**
 * Share row rules (spec 11.5), pure so they can be tested with node --test. Which buttons show,
 * which one is filled mint, and what Copy sticker and Instagram Stories send for each background.
 */
import type { Background } from './types';

export type ShareAction = 'share' | 'sticker' | 'instagram' | 'save' | 'link';

/** Spec order: Share · Copy sticker · Instagram Stories · Save to Photos · Copy link. */
export const SHARE_ACTION_ORDER: readonly ShareAction[] = ['share', 'sticker', 'instagram', 'save', 'link'];

export const SHARE_ACTION_LABEL: Record<ShareAction, string> = {
  share: 'Share',
  sticker: 'Copy sticker',
  instagram: 'Instagram Stories',
  save: 'Save to Photos',
  link: 'Copy link',
};

/** Story background behind a clear sticker (spec 11.5). */
export const STORY_TOP_COLOR = '#0E3B35';
export const STORY_BOTTOM_COLOR = '#0F1A18';

export const TOAST_STICKER_COPIED = 'Sticker copied. Open your Story and paste it on any photo.';
export const TOAST_NO_IMAGE_CLIPBOARD = "Your phone can't copy images. Share it instead.";
export const TOAST_EXPORT_FAILED = "Couldn't make the image. Try again.";

/** The Meta app id from config, or '' when unset or blank. */
export function metaAppId(raw: string | undefined | null): string {
  return (raw ?? '').trim();
}

export interface RowContext {
  /** Platform.OS. */
  platform: string;
  /** Trimmed EXPO_PUBLIC_META_APP_ID. */
  appId: string;
  /** Instagram is installed and the share module is linked in this build. */
  instagramReady: boolean;
}

/** Instagram Stories shows only on a phone, with an app id, and with Instagram installed. */
export function showInstagram(ctx: RowContext): boolean {
  return ctx.platform !== 'web' && ctx.appId !== '' && ctx.instagramReady;
}

/**
 * The buttons to show, in spec order. Copy sticker and Copy link need the native export path
 * (capture to a file, then copy or upload it), so neither shows on web.
 */
export function shareRow(ctx: RowContext): ShareAction[] {
  return SHARE_ACTION_ORDER.filter((a) => {
    if (a === 'instagram') return showInstagram(ctx);
    if (a === 'sticker' || a === 'link') return ctx.platform !== 'web';
    return true;
  });
}

/** The filled mint button: Copy sticker for Clear, Instagram Stories for photo/colour, else Share. */
export function primaryAction(bg: Background, row: readonly ShareAction[]): ShareAction {
  if (bg.kind === 'clear' && row.includes('sticker')) return 'sticker';
  if (bg.kind !== 'clear' && row.includes('instagram')) return 'instagram';
  return 'share';
}

/** Copy sticker always copies the Clear variant; other backgrounds need an extra offscreen render. */
export function stickerNeedsOffscreen(bg: Background): boolean {
  return bg.kind !== 'clear';
}

export interface StoryPayload {
  appId: string;
  backgroundImage?: string;
  stickerImage?: string;
  backgroundTopColor: string;
  backgroundBottomColor: string;
}

/** Photo and colour cards go as the Story background; a Clear card goes as a sticker over the two greens. */
export function storyPayload(bg: Background, uri: string, appId: string): StoryPayload {
  const colors = { backgroundTopColor: STORY_TOP_COLOR, backgroundBottomColor: STORY_BOTTOM_COLOR };
  return bg.kind === 'clear' ? { appId, stickerImage: uri, ...colors } : { appId, backgroundImage: uri, ...colors };
}
