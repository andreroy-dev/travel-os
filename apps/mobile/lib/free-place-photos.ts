/**
 * Free place photos, fetched on the device with no key and no billing.
 * Prototype for the Discover photo question (see docs/DISCOVER_COSTS.md, section 4.1).
 */

export type FreePhoto = {
  url: string;
  source: 'wikimedia' | 'website';
  /** Credit line to show under the photo (author and licence for Wikimedia). */
  credit: string;
  /** Page to open for the full photo and its licence. */
  link: string;
};

const USER_AGENT = 'Vyago/0.1 (place photo prototype)';

type CommonsPage = {
  title: string;
  imageinfo?: {
    thumburl?: string;
    descriptionurl?: string;
    extmetadata?: Record<string, { value?: string } | undefined>;
  }[];
};

function stripTags(html: string | undefined): string {
  return (html ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Freely licensed photos on Wikimedia Commons taken within `radiusMeters` of a point.
 * Good for landmarks, temples, beaches and old streets; rare for a single café.
 */
export async function wikimediaPhotosNear(
  latitude: number,
  longitude: number,
  radiusMeters = 150,
  limit = 10,
): Promise<FreePhoto[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'geosearch',
    ggscoord: `${latitude}|${longitude}`,
    ggsradius: String(Math.min(Math.max(radiusMeters, 10), 10000)),
    ggsnamespace: '6',
    ggslimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '800',
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
    headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT },
  });
  if (!response.ok) throw new Error(`Wikimedia returned ${response.status}.`);
  const body = (await response.json()) as { query?: { pages?: Record<string, CommonsPage> } };
  return Object.values(body.query?.pages ?? {}).flatMap((page) => {
    const info = page.imageinfo?.[0];
    if (!info?.thumburl || !/\.(jpe?g|png|webp)$/i.test(page.title)) return [];
    const meta = info.extmetadata ?? {};
    const author = stripTags(meta.Artist?.value) || 'Unknown author';
    const licence = stripTags(meta.LicenseShortName?.value) || 'see licence';
    return [{ url: info.thumburl, source: 'wikimedia' as const, credit: `${author} · ${licence} · Wikimedia Commons`, link: info.descriptionurl ?? info.thumburl }];
  });
}

/**
 * The share image (og:image or twitter:image) the business publishes on its own website,
 * the same image a chat app shows as a link preview.
 */
export async function websitePreviewImage(website: string): Promise<FreePhoto | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(website, { headers: { 'User-Agent': USER_AGENT }, signal: controller.signal });
    if (!response.ok) return null;
    const html = (await response.text()).slice(0, 300_000);
    const image = metaContent(html, ['og:image', 'og:image:url', 'twitter:image']);
    if (!image) return null;
    const url = new URL(image, response.url || website).toString();
    return { url, source: 'website', credit: `From ${new URL(website).hostname}`, link: website };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function metaContent(html: string, names: string[]): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (!key || !names.includes(key)) continue;
    const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (content) return content.replace(/&amp;/g, '&');
  }
  return null;
}
