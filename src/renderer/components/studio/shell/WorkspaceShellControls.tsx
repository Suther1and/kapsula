import { QUICK_SONA, SPRING_SONA } from '../../motion-primitives/sona';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  ChatCircleText,
  Check,
  CloudSlash,
  CloudWarning,
} from '@phosphor-icons/react';
import type { SyncStatus } from '@shared/sync-contract';
import { useI18n } from '@shared/i18n/react';
import { TooltipHint } from '../../ui/TooltipHint';
import { PopoverSurface } from '../../ui/PopoverSurface';
import { CloudSyncIcon } from '../../icons/cloud-sync';
import { MoonIcon } from '../../icons/moon';
import { SettingsIcon } from '../../icons/settings';
import { SlidersHorizontalIcon } from '../../icons/sliders-horizontal';
import { SunIcon } from '../../icons/sun';
import { HoverIconProvider, LiveIcon } from '../../icons/LiveIcon';
import {
  HIDEABLE_NAV_SECTIONS,
  HIDEABLE_SECTION_LABEL_KEYS,
  type HideableNavSection,
} from '../../../lib/sidebar-prefs';

export type NavView =
  | { type: 'flow' }
  | { type: 'notes' }
  | { type: 'media' }
  | { type: 'tasks' }
  | { type: 'calendar' }
  | { type: 'secrets' }
  | { type: 'archive' }
  | { type: 'trash' }
  | { type: 'orbit'; orbitId: string }
  | { type: 'board'; boardId: string };

export type SortMode =
  | 'flow'
  | 'created_desc'
  | 'created_asc'
  | 'updated_desc'
  | 'title_asc'
  | 'media_first';

export type MuteFilterMode = 'all' | 'active' | 'muted';

export interface SectionEditorState {
  kind: 'orbit' | 'board';
  mode: 'create' | 'edit';
  id?: string;
  name: string;
  description: string;
  color: string;
  icon: string;
}

export interface WorkspaceCounts {
  total: number;
  notes: number;
  media: number;
  secrets: number;
  unsorted: number;
  openTasks: number;
  todayCalendar: number;
  archived: number;
  trashed: number;
  orbits: Record<string, number>;
  boards: Record<string, number>;
}

export interface PointerSortableListHandle<T extends string> {
  draggingId: T | null;
  isAnyDragging: boolean;
  registerItemRef: (id: T) => (el: HTMLElement | null) => void;
  handlePointerDown: (id: T, e: React.PointerEvent<HTMLElement>) => void;
  getItemDragStyle: (id: T, index: number) => React.CSSProperties | undefined;
  shouldSuppressClick: () => boolean;
}

export function hasDragType(e: React.DragEvent, type: string): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes(type);
}

export function isSameNav(a: NavView, b: NavView): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'orbit' && b.type === 'orbit') return a.orbitId === b.orbitId;
  if (a.type === 'board' && b.type === 'board') return a.boardId === b.boardId;
  return true;
}

export const MASONRY_ROW_UNIT_PX = 4;

const masonryMeasureCallbacks = new WeakMap<Element, (height?: number) => void>();
let sharedMasonryObserver: ResizeObserver | null = null;
function getSharedMasonryObserver(): ResizeObserver | null {
  if (sharedMasonryObserver) return sharedMasonryObserver;
  if (typeof ResizeObserver === 'undefined') return null;
  sharedMasonryObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      masonryMeasureCallbacks.get(entry.target)?.(entry.borderBoxSize?.[0]?.blockSize);
    }
  });
  return sharedMasonryObserver;
}

export interface MasonryCardCellProps {
  children: React.ReactNode;
}

export const MasonryCardCell: React.FC<MasonryCardCellProps> = React.memo(({ children }) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  // Commit the span in the ResizeObserver delivery, before paint. A React
  // render on the following frame briefly overlaps cards during live resizing.
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const measure = (height?: number) => {
      const h = Math.ceil(height ?? inner.getBoundingClientRect().height);
      const next = Math.max(1, Math.ceil(h / MASONRY_ROW_UNIT_PX));
      const outer = outerRef.current;
      const span = `span ${next}`;
      if (outer && outer.style.gridRowEnd !== span) outer.style.gridRowEnd = span;
    };
    measure();
    const ro = getSharedMasonryObserver();
    if (!ro) return;
    masonryMeasureCallbacks.set(inner, measure);
    ro.observe(inner, { box: 'border-box' });
    return () => {
      masonryMeasureCallbacks.delete(inner);
      ro.unobserve(inner);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      className="min-w-0"
    >
      <div ref={innerRef} style={{ paddingBottom: 'var(--k-grid-gap)' }}>
        {children}
      </div>
    </div>
  );
});

export const SidebarSettingsButton: React.FC<{
  sidebarRail: boolean;
  label: string;
  onClick: () => void;
}> = React.memo(({ sidebarRail, label, onClick }) => {
  const [hovered, setHovered] = useState(false);
  return (
    <TooltipHint label={label} disabled={!sidebarRail} side="right">
      <button
        type="button"
        data-testid="open-settings-btn"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur();
          onClick();
        }}
        className={`k-interactive k-focus-ring flex items-center overflow-hidden ${
          sidebarRail ? 'w-8 h-8 justify-center rounded-[10px]' : 'h-8 px-2 rounded-[10px] min-w-0'
        } text-[13px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] cursor-pointer`}
      >
        <HoverIconProvider hovered={hovered}>
          <span className="shrink-0 flex items-center justify-center w-5 h-5">
            <LiveIcon icon={SettingsIcon} size={15} />
          </span>
          {!sidebarRail ? <span className="ml-1.5 truncate">{label}</span> : null}
        </HoverIconProvider>
      </button>
    </TooltipHint>
  );
});

export const SidebarCustomizePopoverButton: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hiddenNavSections: HideableNavSection[];
  hiddenNavSet: Set<HideableNavSection>;
  isDefaultPrimaryNavOrder: boolean;
  onShowAll: () => void;
  onToggleSection: (sec: HideableNavSection) => void;
  onResetOrder: () => void;
}> = React.memo(
  ({
    open,
    onOpenChange,
    hiddenNavSections,
    hiddenNavSet,
    isDefaultPrimaryNavOrder,
    onShowAll,
    onToggleSection,
    onResetOrder,
  }) => {
    const { t } = useI18n();
    const [hovered, setHovered] = useState(false);
    return (
      <PopoverSurface
        open={open}
        onOpenChange={onOpenChange}
        side="top"
        align="start"
        widthClass="w-[228px] !p-2"
        trigger={
          <button
            type="button"
            data-testid="customize-sidebar-btn"
            title={t('nav.customizeSidebar')}
            aria-label={t('nav.customizeSidebar')}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            className={`k-interactive relative w-8 h-8 rounded-[8px] flex items-center justify-center cursor-pointer shrink-0 ${
              hiddenNavSections.length > 0 || !isDefaultPrimaryNavOrder
                ? 'text-[var(--k-accent)] bg-[var(--k-accent-soft)]/70'
                : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)]'
            }`}
          >
            <LiveIcon icon={SlidersHorizontalIcon} size={15} active={hovered} />
          </button>
        }
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-[var(--k-border-hairline)]">
            <span className="text-[12px] font-semibold text-[var(--k-ink-primary)]">
              {t('nav.customizeSidebar')}
            </span>
            {hiddenNavSections.length > 0 ? (
              <button
                type="button"
                data-testid="customize-sidebar-show-all"
                onClick={onShowAll}
                className="text-[11px] font-medium text-[var(--k-accent)] hover:underline cursor-pointer"
              >
                {t('nav.showAllSidebar')}
              </button>
            ) : null}
          </div>
          <div className="space-y-0.5">
            {HIDEABLE_NAV_SECTIONS.map((sec) => {
              const visible = !hiddenNavSet.has(sec);
              return (
                <button
                  key={sec}
                  type="button"
                  data-testid={`customize-sidebar-toggle-${sec}`}
                  onClick={() => onToggleSection(sec)}
                  className="k-interactive w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[7px] text-[12px] text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
                >
                  <span>{t(HIDEABLE_SECTION_LABEL_KEYS[sec])}</span>
                  <span
                    className={`inline-flex items-center justify-center w-4 h-4 rounded-[5px] border ${
                      visible
                        ? 'bg-[var(--k-accent)] border-[var(--k-accent)] text-[var(--k-ink-on-accent)]'
                        : 'border-[var(--k-border-strong)] bg-[var(--k-bg-surface-1)] text-transparent'
                    }`}
                  >
                    <Check size={11} weight="bold" />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="pt-1 border-t border-[var(--k-border-hairline)]">
            <button
              type="button"
              data-testid="customize-sidebar-reset-order"
              disabled={isDefaultPrimaryNavOrder}
              onClick={onResetOrder}
              className={`k-interactive w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-[7px] text-[12px] font-medium ${
                isDefaultPrimaryNavOrder
                  ? 'text-[var(--k-ink-muted)]/60 cursor-default'
                  : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer'
              }`}
            >
              <ArrowCounterClockwise size={12} />
              <span>{t('nav.resetOrder')}</span>
            </button>
          </div>
        </div>
      </PopoverSurface>
    );
  }
);

export const SidebarSyncButton: React.FC<{
  syncStatus: SyncStatus | null;
  showSyncSpinner: boolean;
  tooltipLabel: string;
  ariaLabel: string;
  onClick: () => void;
}> = React.memo(({ syncStatus, showSyncSpinner, tooltipLabel, ariaLabel, onClick }) => {
  const [hovered, setHovered] = useState(false);
  return (
    <TooltipHint label={tooltipLabel}>
      <button
        type="button"
        data-testid="sync-status-btn"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={onClick}
        className="k-interactive relative w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
        aria-label={ariaLabel}
      >
        {syncStatus?.state === 'syncing' && showSyncSpinner ? (
          <ArrowsClockwise size={15} className="animate-spin text-[var(--k-accent)]" />
        ) : syncStatus?.state === 'offline' ? (
          <CloudSlash size={15} className="text-[var(--k-amber)]" />
        ) : syncStatus?.state === 'error' ? (
          <CloudWarning size={15} className="text-[var(--k-danger)]" />
        ) : syncStatus?.state === 'synced' || syncStatus?.state === 'syncing' ? (
          <LiveIcon icon={CloudSyncIcon} size={15} active={hovered} className="text-[var(--k-emerald)]" />
        ) : (
          <LiveIcon icon={CloudSyncIcon} size={15} active={hovered} className="opacity-75" />
        )}
        {syncStatus &&
        (syncStatus.state === 'needs_passphrase_setup' ||
          syncStatus.state === 'needs_passphrase_unlock' ||
          syncStatus.state === 'awaiting_email_confirm' ||
          syncStatus.state === 'error') ? (
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--k-accent)]" />
        ) : null}
      </button>
    </TooltipHint>
  );
});

export const SidebarThemeButton: React.FC<{
  theme: 'light' | 'dark';
  prefersReduced: boolean;
  tooltipLabel: string;
  ariaLabel: string;
  onClick: () => void;
}> = React.memo(({ theme, prefersReduced, tooltipLabel, ariaLabel, onClick }) => {
  const [hovered, setHovered] = useState(false);
  return (
    <TooltipHint label={tooltipLabel}>
      <button
        type="button"
        data-testid="theme-toggle-btn"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={onClick}
        className="k-interactive w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
        aria-label={ariaLabel}
      >
        <AnimatePresence mode="wait" initial={false}>
          {theme === 'light' ? (
            <motion.span
              key="moon"
              initial={
                prefersReduced
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'rotate(-25deg) scale(0.85)' }
              }
              animate={
                prefersReduced
                  ? { opacity: 1 }
                  : { opacity: 1, transform: 'rotate(0deg) scale(1)' }
              }
              exit={
                prefersReduced
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'rotate(25deg) scale(0.85)' }
              }
              transition={QUICK_SONA}
            >
              <LiveIcon icon={MoonIcon} size={15} active={hovered} />
            </motion.span>
          ) : (
            <motion.span
              key="sun"
              initial={
                prefersReduced
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'rotate(25deg) scale(0.85)' }
              }
              animate={
                prefersReduced
                  ? { opacity: 1 }
                  : { opacity: 1, transform: 'rotate(0deg) scale(1)' }
              }
              exit={
                prefersReduced
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'rotate(-25deg) scale(0.85)' }
              }
              transition={QUICK_SONA}
            >
              <LiveIcon icon={SunIcon} size={15} active={hovered} />
            </motion.span>
          )}
        </AnimatePresence>
      </button>
    </TooltipHint>
  );
});

export const HeaderAssistantButton: React.FC<{
  assistantOpen: boolean;
  prefersReduced: boolean;
  label: string;
  onToggle: () => void;
}> = React.memo(({ assistantOpen, label, onToggle }) => {
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        data-testid="assistant-open-btn"
        aria-pressed={assistantOpen}
        aria-label={label}
        onClick={onToggle}
        className="k-assistant k-interactive h-9 px-3 rounded-[11px] flex items-center gap-1.5 text-[13px] font-medium cursor-pointer"
      >
        <ChatCircleText
          size={15}
          weight={assistantOpen ? 'fill' : 'regular'}
          className={assistantOpen ? 'text-[var(--k-accent)] shrink-0' : 'text-current opacity-85 shrink-0'}
        />
        <span>{label}</span>
      </button>
    </div>
  );
});

export interface SidebarNavButtonProps {
  active: boolean;
  compactRail?: boolean;
  animatedPill?: boolean;
  icon: React.ReactNode;
  label: string;
  count: number;
  testId?: string;
  isDragging?: boolean;
  isCardDropOver?: boolean;
  onClick: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
}

export const SidebarNavButton: React.FC<SidebarNavButtonProps> = ({
  active,
  compactRail = false,
  animatedPill = false,
  icon,
  label,
  count,
  testId,
  isDragging = false,
  isCardDropOver = false,
  onClick,
  onPointerDown,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const [hovered, setHovered] = useState(false);
  const usePill = Boolean(active && animatedPill && !isDragging);
  return (
    <TooltipHint label={label} disabled={!compactRail || isDragging} side="right">
      <div
        role="button"
        tabIndex={0}
        data-testid={testId}
        aria-current={active ? 'page' : undefined}
        data-pill-managed={usePill ? 'true' : undefined}
        data-dragging={isDragging ? 'true' : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onClick();
          }
        }}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`k-nav-row group relative z-[1] w-full flex items-center font-medium select-none ${
          isDragging
            ? 'bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] shadow-[0_10px_26px_-6px_rgba(0,0,0,0.48)] ring-1 ring-[var(--k-border-strong)] cursor-grabbing'
            : active
              ? 'text-[var(--k-ink-primary)] cursor-pointer'
              : isCardDropOver
                ? 'bg-[var(--k-accent-soft)]/80 text-[var(--k-ink-primary)] cursor-pointer'
                : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer'
        }`}
      >
        {usePill ? (
          <motion.span
            layoutId="sidebar-nav-active-pill"
            transition={SPRING_SONA}
            aria-hidden="true"
            className="k-nav-active-pill pointer-events-none absolute inset-0"
          />
        ) : null}
        <HoverIconProvider hovered={hovered && !isDragging}>
          <span
            className={`relative z-10 shrink-0 flex items-center justify-center k-nav-icon ${
              compactRail ? 'w-[30px] h-[30px]' : 'w-[20px] h-[20px]'
            }`}
          >
            {icon}
          </span>
          <span
            title={label}
            className={`relative z-10 flex-1 min-w-0 text-left truncate text-[13.5px] transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              compactRail ? 'ml-0 opacity-0 pointer-events-none' : 'ml-2 opacity-100'
            }`}
          >
            {label}
          </span>
          <span
            data-count={count}
            aria-hidden={compactRail}
            className={`relative z-10 ml-1 shrink-0 min-w-[16px] text-right text-[12px] k-tabular text-[var(--k-ink-muted)] transition-opacity duration-160 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              compactRail ? 'opacity-0 pointer-events-none w-0 ml-0 overflow-hidden' : 'opacity-100'
            }`}
          >
            <NumberFlow
              value={count}
              spinTiming={{ duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
              transformTiming={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
          </span>
        </HoverIconProvider>
      </div>
    </TooltipHint>
  );
};
