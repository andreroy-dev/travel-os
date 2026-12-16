/**
 * Feature flags. `REDESIGN_V1` (spec flag `vyago_redesign_v1`) turns on the redesigned trip space,
 * itinerary route, row gestures and companion chat. On by default; set
 * EXPO_PUBLIC_VYAGO_REDESIGN_V1=0 to fall back to the previous screens.
 */
const raw = process.env.EXPO_PUBLIC_VYAGO_REDESIGN_V1;

export const REDESIGN_V1 = raw === undefined ? true : !['0', 'false', 'off'].includes(raw.toLowerCase());
