import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SLIDE_SONA } from '../motion-primitives';
import { ArrowCircleUp, X } from '@phosphor-icons/react';
import { useMobileI18n } from '../../lib/mobile-i18n';
import {
  isSelfUpdateAllowed,
  type MobileUpdateCheckResult,
} from '../../lib/mobile-updater';
import type { NativeAppVersion } from '../../native/bridge';

export interface MobileUpdateBannerProps {
  appVersion: NativeAppVersion;
  updateInfo: MobileUpdateCheckResult | null;
  dismissedUpdateVersion: string | null;
  updateInstalling: boolean;
  updateDownloadPercent: number | null;
  onInstallUpdate: () => void;
  onDismissUpdate: (version: string) => void;
}

export const MobileUpdateBanner: React.FC<MobileUpdateBannerProps> = ({
  appVersion,
  updateInfo,
  dismissedUpdateVersion,
  updateInstalling,
  updateDownloadPercent,
  onInstallUpdate,
  onDismissUpdate,
}) => {
  const { t } = useMobileI18n();

  const latestVersion =
    isSelfUpdateAllowed(appVersion) &&
    updateInfo?.status === 'update_available' &&
    updateInfo.apkUrl && dismissedUpdateVersion !== updateInfo.latestVersion
      ? updateInfo.latestVersion
      : null;

  return (
    <AnimatePresence>
      {latestVersion && (
        <motion.div
          key={latestVersion}
          data-testid="mobile-update-banner"
          className="shrink-0 overflow-hidden"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={SLIDE_SONA}
        >
          <div className="px-4 py-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ArrowCircleUp weight="duotone" className="w-4 h-4 text-[var(--k-accent)] shrink-0" />
              <span className="text-[12px] font-medium text-[var(--k-ink-primary)]">
                {t('header.updateAvailable', { version: latestVersion })}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={updateInstalling}
                onClick={() => void onInstallUpdate()}
                className="k-tap px-3 h-11 rounded-full bg-[var(--well)] text-[var(--ink)] text-[11.5px] font-semibold disabled:opacity-60"
              >
                {updateInstalling
                  ? updateDownloadPercent !== null
                    ? `${updateDownloadPercent}%`
                    : t('header.updateDownloading')
                  : t('header.updateNow')}
              </button>
              <button
                type="button"
                aria-label={t('header.updateDismissAria')}
                onClick={() => onDismissUpdate(latestVersion)}
                className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--k-ink-secondary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
