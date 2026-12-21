import { api } from '@/lib/api';

export type PlanInfo = {
  plan: 'free' | 'keeper' | 'premium';
  plan_until: string | null;
  limits: { ai_daily_requests: number; ai_monthly_requests: number; photo_quota_bytes: number; max_spaces: number | null };
  premium_limits: { ai_daily_requests: number; ai_monthly_requests: number; photo_quota_bytes: number; max_spaces: number | null };
  use: {
    ai: { today_requests: number; month_requests: number; drafts_used?: number; drafts_limit?: number | null; enabled?: boolean };
    photo_bytes: number;
    active_spaces: number;
  };
  keeper_limits?: { photo_quota_bytes: number };
  video_limits?: { free: number; keeper: number; premium: number; trip_pass: number };
  trip_passes?: TripPassInfo[];
  billing_enabled: boolean;
};
export type TripPassInfo = { travel_space_id: string; title: string; tier: 'weekend' | 'week' | 'month'; storage_bytes: number; expires_at: string; people: number };

export const loadPlan = (token: string) => api<PlanInfo>('/plan', { token });

/** Localized prices from the App Store or Google Play, already formatted (e.g. "$4.99"). */
export type StorePrices = { monthly: string | null; yearly: string | null };
export type PaidPlan = 'keeper' | 'premium';

/** Launch list prices, shown until the store sends the localized price (then the store price wins). */
export const listPrices: Record<PaidPlan, { monthly: string; yearly: string }> = {
  keeper: { monthly: '$2.99', yearly: '$24.99' },
  premium: { monthly: '$5.99', yearly: '$39.99' },
};
export const tripPassPrices = [
  { tier: 'weekend', label: 'Weekend', price: '$3.99', storage: '8 GB' },
  { tier: 'week', label: 'Week', price: '$7.99', storage: '18 GB' },
  { tier: 'month', label: 'Month', price: '$12.99', storage: '30 GB' },
] as const;

/**
 * Store prices for the paywall. No billing SDK is connected yet, so there are none and the
 * paywall says "Price shown at checkout" instead of inventing a number. When a billing
 * provider is added, return its localized product prices here.
 */
export function storePrices(): StorePrices {
  return { monthly: null, yearly: null };
}

export const gb = (bytes: number) => `${Math.round((bytes / 1024 ** 3) * 10) / 10} GB`;
