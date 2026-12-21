/**
 * Public share links (spec 11.6): upload the exact exported card and get its link, list the
 * person's links, stop sharing one. The rules live in linkLogic.ts.
 */
import { ApiError, api, apiUrl } from '@/lib/api';

import { buildLinkMeta, linkCacheKey, uploadFile, type LinkConfig } from './linkLogic';

export interface ShareLinkResult {
  shareId: string;
  url: string;
}

export interface SharedLink {
  shareId: string;
  url: string;
  object: string;
  title: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  thumbnailUrl: string;
  thumbnailPath: string;
}

export interface CreateLinkInput extends LinkConfig {
  /** The exported card file (JPEG for photo and colour, PNG for clear). */
  imageUri: string;
  token: string;
}

/** POST /share-links: multipart `meta` (JSON) + `image`. Throws ApiError (status 0 when offline). */
export async function createShareLink(input: CreateLinkInput): Promise<ShareLinkResult> {
  const meta = buildLinkMeta(input);
  const file = uploadFile(input.background);
  const body = new FormData();
  body.append('meta', JSON.stringify(meta));
  body.append('image', { uri: input.imageUri, name: file.name, type: file.type } as unknown as Blob);
  let response: Response;
  try {
    response = await fetch(apiUrl('/share-links'), {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${input.token}` },
      body,
    });
  } catch {
    throw new ApiError(0, 'Could not reach Vyago. Check your connection and try again.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof payload?.detail === 'string' ? payload.detail : `Could not make the link (error ${response.status}).`;
    throw new ApiError(response.status, detail, typeof payload?.code === 'string' ? payload.code : undefined);
  }
  return { shareId: String(payload.shareId), url: String(payload.url) };
}

export async function listShareLinks(token: string): Promise<SharedLink[]> {
  const res = await api<{ links: SharedLink[] }>('/share-links', { token });
  return res.links ?? [];
}

export async function revokeShareLink(token: string, shareId: string): Promise<void> {
  await api<void>(`/share-links/${encodeURIComponent(shareId)}`, { method: 'DELETE', token });
}

/**
 * Per-screen cache so tapping Share or Copy link again doesn't re-upload an unchanged card.
 * Kept for one opening of the share screen only, so a confirmed draft refreshes its image next time.
 */
export function createLinkCache() {
  const done = new Map<string, ShareLinkResult>();
  const pending = new Map<string, Promise<ShareLinkResult>>();
  return {
    key(config: LinkConfig, look = ''): string {
      return linkCacheKey(buildLinkMeta(config), look);
    },
    get(key: string): ShareLinkResult | undefined {
      return done.get(key);
    },
    /** Returns the cached link for `key`, or runs `make` once (concurrent calls share it). */
    async getOrCreate(key: string, make: () => Promise<ShareLinkResult>): Promise<ShareLinkResult> {
      const hit = done.get(key);
      if (hit) return hit;
      const inFlight = pending.get(key);
      if (inFlight) return inFlight;
      const p = make()
        .then((link) => {
          done.set(key, link);
          return link;
        })
        .finally(() => pending.delete(key));
      pending.set(key, p);
      return p;
    },
  };
}

export type LinkCache = ReturnType<typeof createLinkCache>;
