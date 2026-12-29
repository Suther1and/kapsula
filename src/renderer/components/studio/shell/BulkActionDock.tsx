import { SPRING_SOFT, QUICK_SONA } from '../../motion-primitives/sona';
import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EyeSlash, PushPin, Sparkle, SquaresFour, Trash, X } from '@phosphor-icons/react';
import type { OrbitDef, VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { PopoverSurface } from '../../ui/PopoverSurface';
import { SectionIcon } from '../../ui/SectionIcon';

export interface BulkActionDockProps {
  selectedIds: string[];
  items: VaultItem[];
  orbits: OrbitDef[];
  prefersReduced: boolean;
  bulkOrbitMenuOpen: boolean;
  onBulkOrbitMenuOpenChange: (open: boolean) => void;
  onOpenSynthesize: () => void;
  onBulkMoveOrbit: (orbitId: string) => void | Promise<void>;
  onBulkPin: (pin: boolean) => void | Promise<void>;
  onBulkMute: (mute: boolean) => void | Promise<void>;
  onBulkDelete: () => void | Promise<void>;
  onClearSelection: () => void;
}

export const BulkActionDock: React.FC<BulkActionDockProps> = ({
  selectedIds,
  items,
  orbits,
  prefersReduced,
  bulkOrbitMenuOpen,
  onBulkOrbitMenuOpenChange,
  onOpenSynthesize,
  onBulkMoveOrbit,
  onBulkPin,
  onBulkMute,
  onBulkDelete,
  onClearSelection,
}) => {
  const { t } = useI18n();
  const allSelectedMuted =
    selectedIds.length > 0 &&
    selectedIds.every((id) => items.find((it) => it.id === id)?.isMuted);

  return (
    <AnimatePresence>
      {selectedIds.length > 0 ? (
        <motion.div
          key="bulk-action-dock"
          data-testid="bulk-action-dock"
          initial={{ opacity: 0, y: prefersReduced ? 0 : 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: prefersReduced ? 0 : 16 }}
          transition={{ ...SPRING_SOFT, opacity: QUICK_SONA }}
          className="k-dock absolute bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-24px)] w-max overflow-x-auto k-scroll-hidden flex flex-nowrap items-center gap-1 px-3 py-2.5"
        >
          <span className="inline-flex items-center gap-1.5 pl-1.5 pr-1 text-[12px] font-medium text-[var(--k-ink-secondary)] whitespace-nowrap shrink-0 k-tabular">
            <span>{t('workspace.bulk.selected')}</span>
            <span
              data-testid="bulk-selected-count"
              className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-[6px] bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] font-semibold text-[12px]"
            >
              {selectedIds.length}
            </span>
          </span>

          <div className="w-px h-4 mx-0.5 bg-[var(--k-border-hairline)] shrink-0" />

          {selectedIds.length >= 2 ? (
            <button
              type="button"
              data-testid="bulk-synthesize-btn"
              onClick={onOpenSynthesize}
              className="k-interactive h-8 px-3 rounded-[9px] bg-[var(--k-accent-soft)] border border-[var(--k-accent)]/35 text-[var(--k-accent)] hover:bg-[var(--k-accent)] hover:text-[var(--k-ink-on-accent)] hover:border-transparent text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkle size={14} weight="fill" className="shrink-0" />
              <span>{t('workspace.bulk.synthesize')}</span>
            </button>
          ) : null}

          <PopoverSurface
            open={bulkOrbitMenuOpen}
            onOpenChange={onBulkOrbitMenuOpenChange}
            align="center"
            side="top"
            widthClass="w-[220px] !p-1.5"
            trigger={
              <button
                type="button"
                data-no-press-scale="true"
                className="k-interactive h-8 px-2.5 rounded-[9px] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SquaresFour size={14} className="shrink-0" />
                <span>{t('workspace.bulk.toSection')}</span>
              </button>
            }
          >
            <div className="space-y-0.5 max-h-[260px] overflow-y-auto">
              <button
                type="button"
                onClick={() => void onBulkMoveOrbit('')}
                className="k-interactive w-full text-left px-2.5 py-1.5 rounded-[7px] text-[13px] text-[var(--k-ink-muted)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
              >
                {t('nav.noSection')}
              </button>
              {orbits.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => void onBulkMoveOrbit(o.id)}
                  className="k-interactive w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[13px] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
                >
                  <SectionIcon
                    name={o.icon || 'Folder'}
                    color={o.color}
                    className="w-3.5 h-3.5 shrink-0"
                  />
                  <span className="truncate">{o.name}</span>
                </button>
              ))}
            </div>
          </PopoverSurface>

          <button
            type="button"
            onClick={() => void onBulkPin(true)}
            className="k-interactive h-8 px-2.5 rounded-[9px] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PushPin size={14} className="shrink-0" />
            <span>{t('workspace.bulk.pin')}</span>
          </button>

          <button
            type="button"
            data-testid="bulk-mute-btn"
            onClick={() => void onBulkMute(!allSelectedMuted)}
            className="k-interactive h-8 px-2.5 rounded-[9px] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <EyeSlash size={14} weight={allSelectedMuted ? 'fill' : 'regular'} className="shrink-0" />
            <span>
              {t(allSelectedMuted ? 'workspace.bulk.unmute' : 'workspace.bulk.mute')}
            </span>
          </button>

          <div className="w-px h-4 mx-0.5 bg-[var(--k-border-hairline)] shrink-0" />

          <button
            type="button"
            onClick={() => void onBulkDelete()}
            className="k-interactive h-8 px-2.5 rounded-[9px] hover:bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash size={14} className="shrink-0" />
            <span>{t('common.delete')}</span>
          </button>

          <button
            type="button"
            onClick={onClearSelection}
            className="k-icon-toggle w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
            aria-label={t('workspace.bulk.clear')}
          >
            <X size={14} />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
