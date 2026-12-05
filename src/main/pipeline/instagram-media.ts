/**
 * Public Instagram post pages served to link-preview crawlers embed the post as JSON inside
 * `<script type="application/json">`, including direct progressive `.mp4` URLs for videos.
 * (The `/embed/` page no longer carries any video URL.) Public posts only — no login bypass.
 */
export const INSTAGRAM_CRAWLER_UA =
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

/** The post JSON sits ~500 KB into a ~900 KB page. */
export const INSTAGRAM_PAGE_MAX_BYTES = 2_500_000;

export interface InstagramPostMedia {
  isVideo: boolean;
  videoUrl: string | null;
}

/** Accepts `/reel/X`, `/reels/X`, `/p/X`, `/tv/X` and the `/<user>/reel/X` share form. */
export function parseInstagramPostPath(
  pathname: string
): { kind: 'reel' | 'p' | 'tv'; shortcode: string } | null {
  const m = /^\/(?:(?!share\/)[A-Za-z0-9_.]+\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,})(?:\/|$)/i.exec(
    pathname
  );
  if (!m) return null;
  const kind = m[1]!.toLowerCase();
  return {
    kind: kind === 'reels' ? 'reel' : (kind as 'reel' | 'p' | 'tv'),
    shortcode: m[2]!,
  };
}

interface RawIgNode {
  code?: unknown;
  media_type?: unknown;
  video_versions?: unknown;
  carousel_media?: unknown;
}

function firstVideoVersionUrl(node: RawIgNode): string | null {
  if (!Array.isArray(node.video_versions)) return null;
  for (const version of node.video_versions) {
    const url = (version as { url?: unknown } | null)?.url;
    if (typeof url === 'string' && url.startsWith('https://')) return url;
  }
  return null;
}

/**
 * Returns `null` when the page carries no structured data for this exact post
 * (login wall, private/removed post, or a markup change).
 */
export function extractInstagramPostMedia(
  html: string,
  shortcode: string
): InstagramPostMedia | null {
  const marker = `"code":${JSON.stringify(shortcode)}`;
  const scriptRe = /<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g;
  let sawStillPost = false;

  for (let match = scriptRe.exec(html); match; match = scriptRe.exec(html)) {
    const raw = match[1]!;
    if (!raw.includes(marker)) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    const stack: unknown[] = [parsed];
    while (stack.length > 0) {
      const value = stack.pop();
      if (!value || typeof value !== 'object') continue;
      const node = value as RawIgNode;
      // Related-post grids repeat the same `code` without media URLs, so keep searching.
      if (node.code === shortcode) {
        const slides = Array.isArray(node.carousel_media)
          ? (node.carousel_media as Array<RawIgNode | null>)
          : [];
        const videoUrl =
          firstVideoVersionUrl(node) ??
          slides.map((slide) => (slide ? firstVideoVersionUrl(slide) : null)).find(Boolean) ??
          null;
        if (videoUrl) return { isVideo: true, videoUrl };
        if (node.media_type === 1) sawStillPost = true;
      }
      for (const child of Object.values(value)) stack.push(child);
    }
  }

  return sawStillPost ? { isVideo: false, videoUrl: null } : null;
}
