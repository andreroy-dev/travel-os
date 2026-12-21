/**
 * Feature flags. `REDESIGN_V1` (spec flag `vyago_redesign_v1`) turns on the redesigned trip space,
 * itinerary route, row gestures and companion chat. On by default; set
 * EXPO_PUBLIC_VYAGO_REDESIGN_V1=0 to fall back to the previous screens.
 */
const raw = process.env.EXPO_PUBLIC_VYAGO_REDESIGN_V1;

export const REDESIGN_V1 = raw === undefined ? true : !['0', 'false', 'off'].includes(raw.toLowerCase());

/**
 * `SHARE_CARDS` (spec flag `shareCards`) shows the share card entry points. On in development, off in
 * production builds unless EXPO_PUBLIC_SHARE_CARDS=1. Off means no entry point is visible anywhere.
 */
const shareRaw = process.env.EXPO_PUBLIC_SHARE_CARDS;

export const SHARE_CARDS = shareRaw === undefined ? __DEV__ : ['1', 'true', 'on'].includes(shareRaw.toLowerCase());
