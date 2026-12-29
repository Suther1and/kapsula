import React from 'react';
import { Cloud, MagnifyingGlass, X } from '@phosphor-icons/react';
import type { SyncStatus } from '@shared/sync-contract';
import { motion } from 'motion/react';
import { SPRING_SONA } from '../motion-primitives';
import { useMobileI18n } from '../../lib/mobile-i18n';
import { mobileBridge } from '../../native/bridge';

export interface MobileShellHeaderProps {
  isExpanded: boolean;
  title: string;
  feedMode?: 'feed' | 'media';
  onFeedModeChange: (mode: 'feed' | 'media') => void;
  searchQuery: string;
  syncStatus: SyncStatus;
  syncDotColor: string;
  showMobileSyncing: boolean;
  onSearchQueryChange: (value: string) => void;
  onOpenSearch: () => void;
  onOpenCloud: () => void;
}

export const MobileShellHeader: React.FC<MobileShellHeaderProps> = ({
  isExpanded,
  title,
  feedMode,
  onFeedModeChange,
  searchQuery,
  syncStatus,
  syncDotColor,
  showMobileSyncing,
  onSearchQueryChange,
  onOpenSearch,
  onOpenCloud,
}) => {
  const { t } = useMobileI18n();

  return (
    <header className="shrink-0">
      <div className="h-[68px] px-4 flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-4 text-[clamp(22px,6.6vw,30px)] font-extrabold leading-tight">
          {feedMode ? (['feed', 'media'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              data-testid={mode === 'feed' ? 'feed-mode-all' : 'feed-mode-media'}
              aria-pressed={mode === feedMode}
              className="k-feed-mode relative h-12"
              onClick={() => {
                if (mode !== feedMode) mobileBridge.haptic('light');
                onFeedModeChange(mode);
              }}
            >
              {mode === 'feed' ? t('feed.modeFeed') : t('feed.modeMedia')}
              {mode === feedMode && (
                <motion.span
                  layoutId="k-feed-mode-pill"
                  transition={SPRING_SONA}
                  className="absolute bottom-0 left-0 h-[3px] w-6 rounded-full bg-[var(--accent)]"
                />
              )}
            </button>
          )) : title}
        </h1>

        {isExpanded ? (
          <div className="relative min-w-0 flex-1 max-w-md flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <MagnifyingGlass className="w-5 h-5 text-[var(--k-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                data-testid="mobile-search-input"
                aria-label={t('common.search')}
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder={t('common.search')}
                className="k-well w-full h-11 pl-10 pr-11 placeholder:text-[var(--ink-3)] rounded-full outline-none text-[16px]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange('')}
                  aria-label={t('header.clearSearch')}
                  className="absolute right-0 top-0 size-11 grid place-items-center text-[var(--k-ink-muted)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              data-testid="expanded-global-search-btn"
              onClick={() => {
                mobileBridge.haptic('light');
                onOpenSearch();
              }}
              className="k-pill-raised k-m-round px-4 h-11 text-[13px] font-semibold shrink-0"
            >
              {t('header.everywhere')}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="mobile-search-toggle"
              onClick={() => {
                mobileBridge.haptic('light');
                onOpenSearch();
              }}
              aria-label={t('common.search')}
              className="k-m-circle"
            >
              <MagnifyingGlass className="size-5" />
            </button>
            <button
              type="button"
              data-testid="header-cloud-btn"
              onClick={() => {
                mobileBridge.haptic('light');
                onOpenCloud();
              }}
              aria-label={t('nav.cloudAndSettings')}
              className="k-m-circle relative"
            >
              <Cloud className="size-[22px]" />
              {(syncStatus.state === 'error' || syncStatus.state === 'offline' || showMobileSyncing) && (
                <span className="absolute top-2 right-2 size-2 rounded-full" style={{ background: syncDotColor }} />
              )}
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
