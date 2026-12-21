/** What to do about photo-library access, kept free of native imports so it can be unit tested. */
export type PermissionSnapshot = { granted: boolean; canAskAgain: boolean; status?: string; accessPrivileges?: string };
export type GalleryAccess = 'granted' | 'ask' | 'blocked';

/** `granted` also covers iOS "Selected photos" (limited) access: the photos the person allowed can still be shared. */
export function classifyPermission(p: PermissionSnapshot): GalleryAccess {
  if (p.granted || p.accessPrivileges === 'all' || p.accessPrivileges === 'limited') return 'granted';
  if (p.status === 'undetermined' || p.canAskAgain) return 'ask';
  return 'blocked';
}

export const BLOCKED_MESSAGE = 'Vyago cannot see your photos. Turn on Photos access in Settings, then try again.';

/** Photos to list for "Choose photos": the trip window when there is one, otherwise the most recent ones. */
export function choosePlan(hasWindow: boolean): 'trip' | 'recent' {
  return hasWindow ? 'trip' : 'recent';
}
