import { SLIDE_SONA, QUICK_SONA } from '../../motion-primitives/sona';
import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FunnelSimple, Minus, Square, X } from '@phosphor-icons/react';
import type { CalendarEvent, OrbitDef, VaultItem, VaultTaskEntry } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { GlobalSearchPopover } from '../../ui/GlobalSearchPopover';
import { TooltipHint } from '../../ui/TooltipHint';
import { PanelLeftOpenIcon } from '../../icons/panel-left-open';
import { SearchIcon } from '../../icons/search';
import { LiveIcon } from '../../icons/LiveIcon';
import { HeaderAssistantButton, type NavView } from './WorkspaceShellControls';

export interface WorkspaceHeaderProps {
  sidebarOpen: boolean;
  sidebarRail: boolean;
  showTrafficLights: boolean;
  isMac: boolean;
  prefersReduced: boolean;
  nav: NavView;
  activeNavTitle: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchFocused: boolean;
  onSearchFocusedChange: (focused: boolean) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  items: VaultItem[];
  calendarEvents: CalendarEvent[];
  tasks: VaultTaskEntry[];
  orbits: OrbitDef[];
  serverSearchIds: string[] | null;
  unsortedCount: number;
  assistantOpen: boolean;
  onExpandSidebar: () => void;
  onOpenItem: (item: VaultItem) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onToggleTask: (task: VaultTaskEntry) => void;
  onOpenNewNote: () => void;
  onOpenTriage: () => void;
  onOpenAssistant: () => void;
  onOpenCalendarNew: () => void;
  onToggleAssistant: () => void;
}

export const WorkspaceHeader: React.FC<WorkspaceHeaderProps> = ({
  sidebarOpen,
  sidebarRail,
  showTrafficLights,
  isMac,
  prefersReduced,
  nav,
  activeNavTitle,
  searchInputRef,
  searchFocused,
  onSearchFocusedChange,
  searchQuery,
  onSearchQueryChange,
  items,
  calendarEvents,
  tasks,
  orbits,
  serverSearchIds,
  unsortedCount,
  assistantOpen,
  onExpandSidebar,
  onOpenItem,
  onOpenEvent,
  onToggleTask,
  onOpenNewNote,
  onOpenTriage,
  onOpenAssistant,
  onOpenCalendarNew,
  onToggleAssistant,
}) => {
  const { t } = useI18n();

  return (
    <header className="k-workspace-header relative z-30 grid items-center shrink-0 gap-3 k-drag-region">
      {/* Left: Expand sidebar (smoothly revealed when collapsed) + Clean Breadcrumb Title */}
      <div
        data-testid="header-left-group"
        className={`min-w-0 flex items-center justify-self-start ${
          showTrafficLights ? (!sidebarOpen ? 'pl-[68px]' : sidebarRail ? 'pl-[20px]' : '') : ''
        }`}
      >
        <AnimatePresence initial={false}>
          {!sidebarOpen || sidebarRail ? (
            <motion.div
              key="expand-sidebar-slot"
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 38, pointerEvents: 'auto' }}
              exit={{ opacity: 0, width: 0, pointerEvents: 'none' }}
              transition={prefersReduced ? QUICK_SONA : SLIDE_SONA}
              className="shrink-0 overflow-hidden k-no-drag"
            >
              <TooltipHint label={t('nav.showPanel')}>
                <button
                  type="button"
                  data-testid="toggle-sidebar-btn"
                  onClick={onExpandSidebar}
                  className="k-interactive w-7.5 h-7.5 rounded-[8px] flex items-center justify-center text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
                  aria-label={t('nav.showSidebar')}
                >
                  <LiveIcon icon={PanelLeftOpenIcon} size={16} />
                </button>
              </TooltipHint>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className="flex items-center gap-1.5 min-w-0">
          {nav.type === 'orbit' ? (
            <span className="text-[13px] text-[var(--k-ink-muted)] shrink-0">{t('nav.sectionsBreadcrumb')}</span>
          ) : nav.type === 'board' ? (
            <span className="text-[13px] text-[var(--k-ink-muted)] shrink-0">{t('nav.boardsBreadcrumb')}</span>
          ) : null}
          <span className="k-display font-extrabold text-[clamp(24px,3.1cqw,36px)] leading-tight tracking-[-0.045em] text-[var(--k-ink-primary)] truncate">
            {activeNavTitle}
          </span>
        </div>
      </div>

      {/* Center: Global Spotlight Search Bar with Live Cross-App Results */}
      <div data-testid="header-center-group" className="relative w-full justify-self-center">
        <div
          data-open={searchFocused}
          className="k-search k-no-drag relative w-full mx-auto flex items-center min-w-0 h-9 px-3.5 gap-2"
          onClick={() => searchInputRef.current?.focus()}
        >
          <LiveIcon
            icon={SearchIcon}
            size={16}
            active={searchFocused}
            className="text-[var(--k-ink-muted)] shrink-0"
          />
          <input
            ref={searchInputRef}
            data-testid="global-search-input"
            aria-label={t('workspace.searchPlaceholder')}
            aria-haspopup="dialog"
            type="text"
            value={searchQuery}
            onFocus={() => onSearchFocusedChange(true)}
            onBlur={() => onSearchFocusedChange(false)}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={t('workspace.searchPlaceholder')}
            className="flex-1 min-w-0 bg-transparent text-[14px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none select-text"
          />
          {searchQuery ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSearchQueryChange('')}
              className="k-interactive w-5 h-5 rounded-[6px] flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-3)] cursor-pointer shrink-0"
              aria-label={t('common.clearSearch')}
            >
              <X size={12} weight="bold" />
            </button>
          ) : (
            <span className="k-mono text-[11px] text-[var(--k-ink-muted)] px-1.5 py-0.5 rounded bg-[var(--k-bg-surface-2)]/80 shrink-0 hidden @[990px]:inline">
              {isMac ? '⌘F' : 'Ctrl+F'}
            </span>
          )}
        </div>

        <GlobalSearchPopover
          open={searchFocused}
          query={searchQuery}
          items={items}
          calendarEvents={calendarEvents}
          tasks={tasks}
          orbits={orbits}
          serverSearchIds={serverSearchIds}
          onClose={() => {
            onSearchFocusedChange(false);
            searchInputRef.current?.blur();
          }}
          onOpenItem={onOpenItem}
          onOpenEvent={onOpenEvent}
          onToggleTask={onToggleTask}
          onOpenNewNote={onOpenNewNote}
          onOpenTriage={onOpenTriage}
          onOpenAssistant={onOpenAssistant}
          onOpenCalendarNew={onOpenCalendarNew}
        />
      </div>

      {/* Right: Calm Actions + Borderless Sona Window Controls */}
      <div
        data-testid="header-right-group"
        className="flex items-center gap-1.5 justify-self-end k-no-drag shrink-0"
      >
        <TooltipHint
          label={
            unsortedCount > 0
              ? t('workspace.triageTooltipCount', { count: unsortedCount })
              : t('workspace.triageTooltip')
          }
        >
          <button
            type="button"
            data-testid="smart-triage-btn"
            aria-label={t('workspace.triageButton')}
            onClick={onOpenTriage}
            className="k-header-action k-interactive relative h-9 px-3 rounded-[11px] flex items-center gap-1.5 text-[13px] font-medium cursor-pointer shrink-0"
          >
            <FunnelSimple size={14} className="text-current opacity-85" />
            <span className="inline">{t('workspace.triageButton')}</span>
            {unsortedCount > 0 ? (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--k-accent)] shrink-0" />
            ) : null}
          </button>
        </TooltipHint>

        <HeaderAssistantButton
          assistantOpen={assistantOpen}
          prefersReduced={prefersReduced}
          label={t('workspace.assistantButton')}
          onToggle={onToggleAssistant}
        />

        {!isMac ? (
          <div className="k-window-controls" data-testid="window-controls-capsule">
            <button
              type="button"
              onClick={() => void window.kapsula.windowAction('minimize')}
              className="k-window-control-btn cursor-pointer"
              aria-label={t('main.menu.minimize')}
            >
              <Minus size={13.5} weight="regular" />
            </button>
            <button
              type="button"
              onClick={() => void window.kapsula.windowAction('maximize')}
              className="k-window-control-btn cursor-pointer"
              aria-label={t('common.expand')}
            >
              <Square size={11.5} weight="regular" />
            </button>
            <button
              type="button"
              data-window-close="true"
              onClick={() => void window.kapsula.windowAction('close')}
              className="k-window-control-btn cursor-pointer"
              aria-label={t('common.close')}
            >
              <X size={13.5} weight="regular" />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
};
