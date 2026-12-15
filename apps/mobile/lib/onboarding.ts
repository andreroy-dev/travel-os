import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Listing } from '@/lib/discover';

// "Skip for now" lasts until the app is closed, so nobody is trapped on the
// onboarding screen but it comes back next launch until the profile is done.
let skipped = false;

export function markOnboardingSkipped() {
  skipped = true;
}

export function onboardingWasSkipped() {
  return skipped;
}

const WELCOME_KEY = 'travelos.welcome.seen';

/** The three welcome screens show on a phone's first launch only. */
export async function welcomeSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WELCOME_KEY)) === '1';
  } catch {
    return true;
  }
}
export function markWelcomeSeen() {
  void AsyncStorage.setItem(WELCOME_KEY, '1').catch(() => undefined);
}

export type PreviewTile = { tab: string; day: string; title: string; city: string; listing: Record<string, unknown> };
export type DreamPreview = {
  destination: string;
  origin: string | null;
  currency: string;
  best_days: { month: string; label: string; depart: string | null; price: string; currency: string }[];
  flights: Listing[];
  /** The trip window worked out from the cheapest fare, or from today and the answers when there are no fares. */
  dates: { start: string; end: string; nights: number; source: 'fares' | 'estimate' | 'chosen' };
  /** A few stays that fit the budget, cheapest first for a shoestring trip. */
  stays: Listing[];
  itinerary: { start: string; days: number; tiles: PreviewTile[] };
  live: { flights: boolean; itinerary: boolean; stays: boolean };
};

// The building screen fetches this and the tour reads it, so the answers carry across without a second request.
let preview: DreamPreview | null = null;
export const setDreamPreview = (value: DreamPreview | null) => {
  preview = value;
};
export const getDreamPreview = () => preview;
