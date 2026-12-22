import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import { createIdentity } from './billingIdentity';

/**
 * Purchases through RevenueCat. The server decides the plan from RevenueCat's webhook, so this
 * file only starts purchases and reads prices; after a purchase the app reloads /plan.
 *
 * The SDK is native code, so it is not in Expo Go. It is loaded lazily and only when a public
 * key is set and the app is a development or store build; everywhere else `billingReady()` is
 * false and the paywall behaves as before ("Price shown at checkout", nothing is charged).
 */

// Package identifiers from the RevenueCat dashboard (Offerings).
export const PACKAGES = {
  keeper: { monthly: 'keeper_monthly', yearly: 'keeper_annual' },
  premium: { monthly: 'premium_monthly', yearly: 'premium_annual' },
} as const;
export const TRIP_PASS_PACKAGES = { weekend: 'weekend', week: 'week', month: 'month' } as const;
const TRIP_OFFERING = 'trip_pass';

type Purchases = typeof import('react-native-purchases').default;
type PurchasesPackage = import('react-native-purchases').PurchasesPackage;

const key = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
const apiKey = key || process.env.EXPO_PUBLIC_REVENUECAT_KEY;

let sdk: Purchases | null | undefined;

function load(): Purchases | null {
  if (sdk !== undefined) return sdk;
  sdk = null;
  if (Platform.OS === 'web' || !apiKey) return sdk;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return sdk; // Expo Go
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sdk = require('react-native-purchases').default as Purchases;
  } catch {
    sdk = null;
  }
  return sdk;
}

/** True when purchases can run in this build. */
export const billingReady = () => load() !== null;

/** Sign in to RevenueCat as our user, so the webhook's `app_user_id` is the Travel OS user id. */
const identity = createIdentity({
  configure: (userId) => load()?.configure({ apiKey: apiKey ?? '', appUserID: userId }),
  logIn: async (userId) => load()?.logIn(userId),
  logOut: async () => load()?.logOut(),
});

export async function identify(userId: string | null): Promise<void> {
  if (load()) await identity.set(userId);
}

/** The SDK once it is signed in as our user; null when purchases can't run or sign-in failed. */
async function signedIn(): Promise<Purchases | null> {
  const p = load();
  return p && (await identity.ready()) ? p : null;
}

async function packages(offering: string | null): Promise<PurchasesPackage[]> {
  const p = await signedIn();
  if (!p) return [];
  const all = await p.getOfferings();
  const o = offering ? all.all[offering] : all.current;
  return o?.availablePackages ?? [];
}

export type StorePrice = { price: string; amount: number; currency: string };

/** Localized prices straight from the store, keyed by RevenueCat package identifier. */
export async function loadPrices(): Promise<Record<string, StorePrice>> {
  try {
    const [main, trip] = await Promise.all([packages(null), packages(TRIP_OFFERING)]);
    return Object.fromEntries(
      [...main, ...trip].map((x) => [x.identifier, { price: x.product.priceString, amount: x.product.price, currency: x.product.currencyCode }]),
    );
  } catch {
    return {};
  }
}

/** 'pending' is Ask to Buy or a slow payment: the store approves it later and the webhook unlocks it. */
export type PurchaseResult = 'purchased' | 'cancelled' | 'pending' | 'unavailable' | 'error';

/** Where a subscriber manages or cancels: the store's own page. */
export const manageSubscriptionsUrl = () =>
  Platform.OS === 'android' ? 'https://play.google.com/store/account/subscriptions' : 'https://apps.apple.com/account/subscriptions';
export const storeName = Platform.OS === 'android' ? 'Google Play' : 'the App Store';

async function buy(offering: string | null, packageId: string): Promise<PurchaseResult> {
  const p = await signedIn();
  if (!p) return 'unavailable';
  try {
    const pkg = (await packages(offering)).find((x) => x.identifier === packageId);
    if (!pkg) return 'unavailable';
    await p.purchasePackage(pkg);
    return 'purchased';
  } catch (e) {
    const err = e as { userCancelled?: boolean; code?: string };
    if (err.userCancelled) return 'cancelled';
    if (err.code === 'PAYMENT_PENDING_ERROR' || err.code === '20') return 'pending';
    return 'error';
  }
}

export const buyPlan = (plan: keyof typeof PACKAGES, yearly: boolean) =>
  buy(null, PACKAGES[plan][yearly ? 'yearly' : 'monthly']);

/** A Trip Pass belongs to one trip: the webhook reads it from the `travel_space_id` attribute. */
export async function buyTripPass(tier: keyof typeof TRIP_PASS_PACKAGES, tripId: string): Promise<PurchaseResult> {
  const p = await signedIn();
  if (!p) return 'unavailable';
  try {
    await p.setAttributes({ travel_space_id: tripId });
  } catch {
    return 'error';
  }
  return buy(TRIP_OFFERING, TRIP_PASS_PACKAGES[tier]);
}

/** 'none' means the store answered and this store account has nothing active. */
export type RestoreResult = 'restored' | 'none' | 'error';

export const RESTORE_NOTE: Record<RestoreResult, string> = {
  restored: 'Purchase found. Your plan updates here in a moment.',
  none: 'No purchases to restore on this account.',
  error: `Couldn't reach ${storeName}. Check your connection and try again.`,
};

/** Apple requires a way to restore purchases. */
export async function restorePurchases(): Promise<RestoreResult> {
  const p = await signedIn();
  if (!p) return 'error';
  try {
    const info = await p.restorePurchases();
    return info.activeSubscriptions.length ? 'restored' : 'none';
  } catch {
    return 'error';
  }
}
