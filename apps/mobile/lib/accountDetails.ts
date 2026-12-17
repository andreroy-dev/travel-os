import type { User } from './types';

/** What we still need from a person after they sign in. Apple and Google do not always share a name or an email. */
export type AccountGaps = {
  username: boolean;
  name: boolean;
  /** 'required': we have no address at all. 'hidden': Apple gave us a relay address, so a real one is optional. */
  email: 'required' | 'hidden' | null;
  /** True when the app should stop and ask before letting them in. */
  ask: boolean;
};

const APPLE_RELAY = '@privaterelay.appleid.com';

export function isHiddenEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(APPLE_RELAY);
}

/** The server fills in "Traveller", or the start of the email, when sign-in gave no name. */
export function isPlaceholderName(user: Pick<User, 'display_name' | 'email'>): boolean {
  const name = user.display_name?.trim() ?? '';
  return !name || name === 'Traveller' || (!!user.email && name === user.email.split('@')[0]);
}

export function accountGaps(user: User): AccountGaps {
  const username = !user.username;
  const name = isPlaceholderName(user);
  // A server from before contact emails leaves the field out, and could not save an answer.
  const canSaveEmail = user.contact_email !== undefined;
  const email = !canSaveEmail || user.contact_email ? null : !user.email ? 'required' : isHiddenEmail(user.email) ? 'hidden' : null;
  return { username, name, email, ask: username || name || email === 'required' };
}

/** The address to show in the profile: the one they gave us, else their sign-in address unless Apple hides it. */
export function shownEmail(user: User): string | null {
  return user.contact_email || (isHiddenEmail(user.email) ? null : user.email);
}

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value.trim());
}

export function fullName(first: string, last: string): string {
  return `${first} ${last}`.replace(/\s+/g, ' ').trim();
}

/** A first idea for a username, from the name they typed. Empty when the name has no plain letters. */
export function usernameFrom(first: string, last: string): string {
  const plain = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const idea = [plain(first), plain(last)].filter(Boolean).join('.').slice(0, 30).replace(/\.$/, '');
  return idea.length >= 3 ? idea : '';
}
