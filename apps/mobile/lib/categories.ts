import type { SFSymbol } from 'expo-symbols';

import type { Tint } from '@/components/tokens';

/**
 * Spending categories, in one place (UI/UX plan 4.4). The API stores them as plain strings, so older
 * values (rent, entertainment, transport) still show with their own label and icon.
 * `trip` and `living` say which picker offers them.
 */
export type Category = {
  id: string;
  label: string;
  icon: SFSymbol;
  tint: Tint;
  trip?: boolean;
  living?: boolean;
};

export const CATEGORIES: Category[] = [
  { id: 'eating_out', label: 'Eating out', icon: 'fork.knife', tint: 'coral', trip: true, living: true },
  { id: 'groceries', label: 'Groceries', icon: 'cart.fill', tint: 'sage', trip: true, living: true },
  { id: 'accommodation', label: 'Stay', icon: 'bed.double.fill', tint: 'plum', trip: true },
  { id: 'activities', label: 'Activities', icon: 'ticket.fill', tint: 'sun', trip: true },
  { id: 'flights', label: 'Flights', icon: 'airplane', tint: 'sky', trip: true },
  { id: 'local_transport', label: 'Getting around', icon: 'tram.fill', tint: 'teal', trip: true },
  { id: 'shopping', label: 'Shopping', icon: 'bag.fill', tint: 'rose', trip: true, living: true },
  { id: 'fees', label: 'Fees', icon: 'creditcard.fill', tint: 'stone', trip: true },
  { id: 'rent', label: 'Rent', icon: 'house.fill', tint: 'plum', living: true },
  { id: 'deposit', label: 'Deposit', icon: 'key.fill', tint: 'stone', living: true },
  { id: 'utilities', label: 'Bills', icon: 'bolt.fill', tint: 'sun', living: true },
  { id: 'transport', label: 'Transport', icon: 'car.fill', tint: 'teal', living: true },
  { id: 'fitness', label: 'Fitness', icon: 'figure.run', tint: 'sage', living: true },
  { id: 'entertainment', label: 'Going out', icon: 'sparkles', tint: 'rose', living: true },
  { id: 'other', label: 'Other', icon: 'ellipsis.circle.fill', tint: 'stone', trip: true, living: true },
];

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));

export function category(id: string | null | undefined): Category {
  return byId.get(id ?? 'other') ?? byId.get('other')!;
}

export function categoryName(id: string | null | undefined) {
  return category(id).label;
}

export const tripCategories = CATEGORIES.filter((c) => c.trip);
export const livingCategories = CATEGORIES.filter((c) => c.living);
