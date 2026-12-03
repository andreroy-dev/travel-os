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

/** Placeholder prices shown on the paywall until the billing provider is chosen. */
export const prices = { yearly: 59, monthly: 7.99 } as const;

export const gb = (bytes: number) => `${Math.round((bytes / 1024 ** 3) * 10) / 10} GB`;
