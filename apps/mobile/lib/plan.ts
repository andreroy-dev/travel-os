import { api } from '@/lib/api';

export type PlanInfo = {
  plan: 'free' | 'premium';
  plan_until: string | null;
  limits: { ai_daily_requests: number; ai_monthly_requests: number; photo_quota_bytes: number; max_spaces: number | null };
  premium_limits: { ai_daily_requests: number; ai_monthly_requests: number; photo_quota_bytes: number; max_spaces: number | null };
  use: { ai: { today_requests: number; month_requests: number }; photo_bytes: number; active_spaces: number };
  billing_enabled: boolean;
};

export const loadPlan = (token: string) => api<PlanInfo>('/plan', { token });

/** Localized prices from the App Store or Google Play, already formatted (e.g. "$4.99"). */
export type StorePrices = { monthly: string | null; yearly: string | null };

/**
 * Store prices for the paywall. No billing SDK is connected yet, so there are none and the
 * paywall says "Price shown at checkout" instead of inventing a number. When a billing
 * provider is added, return its localized product prices here.
 */
export function storePrices(): StorePrices {
  return { monthly: null, yearly: null };
}

export const gb = (bytes: number) => `${Math.round((bytes / 1024 ** 3) * 10) / 10} GB`;
