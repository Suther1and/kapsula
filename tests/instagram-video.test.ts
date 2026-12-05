import dns from 'node:dns';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractInstagramPostMedia, parseInstagramPostPath } from '@main/pipeline/instagram-media';
import { createElectronFetch, unfurlUrl } from '@main/pipeline/unfurler';
import { canLoadLinkVideo } from '@renderer/components/ui/LinkVideoButton';
import type { VaultItem } from '@shared/types';

const MP4 = 'https://scontent.cdninstagram.com/o1/v/clip.mp4?a=1&b=2';

function postPage(post: Record<string, unknown>): string {
  const data = {
    post,
    // Instagram repeats the same code in the related grid, without any media URLs.
    grid: [{ code: post.code, media_type: post.media_type }],
  };
  const json = JSON.stringify(data).replace(/\//g, '\\/').replace(/&/g, '\\u0026');
  return `<html><head><meta property="og:title" content="studio on Instagram: &quot;Clip&quot;" />
    <meta property="og:image" content="https://scontent.cdninstagram.com/thumb.jpg" /></head>
    <body><script type="application/json" data-sjs>${json}</script></body></html>`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Instagram post video', () => {
  it('recognises every post link shape, including the username share form', () => {
    expect(parseInstagramPostPath('/reel/AbCdE123/')).toEqual({ kind: 'reel', shortcode: 'AbCdE123' });
    expect(parseInstagramPostPath('/reels/AbCdE123')).toEqual({ kind: 'reel', shortcode: 'AbCdE123' });
    expect(parseInstagramPostPath('/nasa/reel/AbCdE123/')).toEqual({ kind: 'reel', shortcode: 'AbCdE123' });
    expect(parseInstagramPostPath('/p/AbCdE123/')).toEqual({ kind: 'p', shortcode: 'AbCdE123' });
    // `/share/...` ids are not post codes — they only resolve after the redirect.
    expect(parseInstagramPostPath('/share/reel/BAxyz1234/')).toBeNull();
    expect(parseInstagramPostPath('/nasa/')).toBeNull();
  });

  it('takes the direct mp4 of the exact post, from single videos and carousels', () => {
    const reel = postPage({ code: 'AbCdE123', media_type: 2, video_versions: [{ type: 101, url: MP4 }] });
    expect(extractInstagramPostMedia(reel, 'AbCdE123')).toEqual({ isVideo: true, videoUrl: MP4 });
    expect(extractInstagramPostMedia(reel, 'OtherCode1')).toBeNull();

    const carousel = postPage({
      code: 'Carou1234',
      media_type: 8,
      carousel_media: [{ media_type: 1 }, { media_type: 2, video_versions: [{ url: MP4 }] }],
    });
    expect(extractInstagramPostMedia(carousel, 'Carou1234')).toEqual({ isVideo: true, videoUrl: MP4 });

    const photo = postPage({ code: 'Photo1234', media_type: 1 });
    expect(extractInstagramPostMedia(photo, 'Photo1234')).toEqual({ isVideo: false, videoUrl: null });

    expect(extractInstagramPostMedia('<html><body>login</body></html>', 'AbCdE123')).toBeNull();
  });

  it('marks a /p/ video post as having video even though the path does not say so', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '157.240.0.1', family: 4 }] as never);
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          postPage({ code: 'VidPost12', media_type: 2, video_versions: [{ url: MP4 }] }),
          { status: 200, headers: { 'content-type': 'text/html' } }
        )
    );
    const res = await unfurlUrl('https://www.instagram.com/p/VidPost12/');
    expect(res.hasVideo).toBe(true);
    expect(res.videoUrl).toBe(MP4);
  });
});

describe('Electron redirect handling', () => {
  it('turns "Redirect was cancelled" into a normal 3xx and keeps other errors', async () => {
    const request = vi.fn(() => {
      const listeners: Record<string, (...args: unknown[]) => void> = {};
      return {
        setHeader: vi.fn(),
        on: (event: string, listener: (...args: unknown[]) => void) => {
          listeners[event] = listener;
        },
        abort: vi.fn(),
        end: () => listeners.redirect?.(301, 'GET', 'https://example.com/next', {}),
      };
    });
    const redirecting = createElectronFetch({
      fetch: (async () => {
        throw new Error('Redirect was cancelled');
      }) as typeof fetch,
      request,
    });
    const hop = await redirecting('http://example.com/', { redirect: 'manual', headers: {} });
    expect(hop.status).toBe(301);
    expect(hop.headers.get('location')).toBe('https://example.com/next');

    const offline = createElectronFetch({
      fetch: (async () => {
        throw new Error('net::ERR_INTERNET_DISCONNECTED');
      }) as typeof fetch,
      request,
    });
    await expect(offline('http://example.com/', { redirect: 'manual' })).rejects.toThrow('DISCONNECTED');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('Load-video button visibility', () => {
  const link = (url: string, mediaMeta: VaultItem['mediaMeta']) =>
    ({ id: 'x', dna: 'link', url, mediaMeta }) as VaultItem;

  it('lets a previously failed Instagram reel be retried, but not other sites', () => {
    const failed = { hasVideo: true, videoExtractStatus: 'unavailable' as const };
    expect(canLoadLinkVideo(link('https://www.instagram.com/reel/AbCdE123/', failed))).toBe(true);
    expect(canLoadLinkVideo(link('https://www.tiktok.com/@a/video/1', failed))).toBe(false);
    expect(canLoadLinkVideo(link('https://www.instagram.com/p/Photo1234/', { hasVideo: false }))).toBe(false);
    expect(
      canLoadLinkVideo(
        link('https://www.instagram.com/reel/AbCdE123/', { hasVideo: true, cachedVideoFile: 'v.mp4' })
      )
    ).toBe(false);
  });
});
