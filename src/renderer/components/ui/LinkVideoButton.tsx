import React, { useState } from 'react';
import { PlayCircle } from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';

const VIDEO_PATH_RE = /\.(?:mp4|webm|mov|m4v)$/i;
const PRIVATE_TG_URL_RE = /^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:c\/\d+|\+|joinchat\/)/i;
const DEDICATED_VIDEO_URL_RE =
  /(?:instagram\.com\/(?:[^/?#]+\/)?(?:reel|reels|tv)\/|tiktok\.com\/|v\.redd\.it\/)/i;
const INSTAGRAM_URL_RE = /^https?:\/\/(?:[a-z0-9-]+\.)*instagram\.com\//i;

/** True when a saved link may have a video that is not on this device yet. */
export function canLoadLinkVideo(item: VaultItem): boolean {
  const meta = item.mediaMeta;
  if (item.dna !== 'link' || !item.url) return false;
  if (item.mediaPath && VIDEO_PATH_RE.test(item.mediaPath)) return false;
  if (meta?.cachedVideoFile || meta?.youtubeVideoId) return false;
  if (meta?.linkAccess === 'private' || PRIVATE_TG_URL_RE.test(item.url)) return false;
  if (meta?.hasVideo === false) return false;
  // Instagram changes its pages often, so a failed attempt there must stay retryable.
  if (meta?.videoExtractStatus === 'unavailable' && !INSTAGRAM_URL_RE.test(item.url)) return false;
  return Boolean(meta?.videoUrl || meta?.hasVideo === true || DEDICATED_VIDEO_URL_RE.test(item.url));
}

export const LinkVideoButton: React.FC<{ item: VaultItem }> = ({ item }) => {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);

  if (!canLoadLinkVideo(item)) return null;

  const loginRequired = item.mediaMeta?.videoExtractStatus === 'login_required';
  if (loginRequired && !INSTAGRAM_URL_RE.test(item.url!)) {
    return (
      <span
        title={t('video.loginRequired')}
        className="text-[11px] text-[var(--k-ink-muted)] truncate max-w-[190px]"
      >
        {t('video.loginRequired')}
      </span>
    );
  }

  return (
    <button
      type="button"
      data-testid={`ensure-link-video-${item.id}`}
      disabled={loading}
      onClick={async (e) => {
        e.stopPropagation();
        setLoading(true);
        try {
          const updated = await window.kapsula.ensureLinkVideo?.(item.id);
          if (updated && !updated.mediaMeta?.cachedVideoFile && !updated.mediaMeta?.youtubeVideoId) {
            toast.error(
              updated.mediaMeta?.videoExtractStatus === 'login_required'
                ? t('video.loginRequired')
                : t('video.unavailable')
            );
          }
        } catch {
          toast.error(t('video.unavailable'));
        } finally {
          setLoading(false);
        }
      }}
      className="k-interactive inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] text-[11.5px] font-medium text-[var(--k-accent)] hover:border-[var(--k-accent)] cursor-pointer disabled:opacity-55"
    >
      <PlayCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{loading ? t('video.loading') : t('video.retry')}</span>
    </button>
  );
};
