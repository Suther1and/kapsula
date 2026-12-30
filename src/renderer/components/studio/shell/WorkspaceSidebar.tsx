import { SLIDE_SONA, SPRING_SONA } from '../../motion-primitives/sona';
import React from 'react';
import { LayoutGroup, motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  EyeSlash,
  PencilSimple,
  Plus,
  Sparkle,
  Swatches,
  Trash,
  X,
} from '@phosphor-icons/react';
import type { SyncStatus } from '@shared/sync-contract';
import type {
  AppearanceConfig,
  AppUpdaterState,
  FocusBoard,
  OrbitDef,
} from '@shared/types';
import { SECTION_COLOR_PALETTE } from '@shared/constants';
import { useI18n } from '@shared/i18n/react';
import { computeScopedAccentTokens } from '../../../lib/appearance';
import type { HideableNavSection, PrimaryNavSection } from '../../../lib/sidebar-prefs';
import { KapsulaEmblem } from '../../ui/KapsulaEmblem';
import { TooltipHint } from '../../ui/TooltipHint';
import { SectionIcon } from '../../ui/SectionIcon';
import {
  ContextMenuSurface,
  type ContextMenuEntry,
} from '../../ui/ContextMenuSurface';
import { ArchiveIcon } from '../../icons/archive';
import { CalendarCheck2Icon } from '../../icons/calendar-check-2';
import { CalendarDaysIcon } from '../../icons/calendar-days';
import { DeleteIcon } from '../../icons/delete';
import { FileTextIcon } from '../../icons/file-text';
import { GalleryThumbnailsIcon } from '../../icons/gallery-thumbnails';
import { LayersIcon } from '../../icons/layers';
import { LockKeyholeIcon } from '../../icons/lock-keyhole';
import { LockKeyholeOpenIcon } from '../../icons/lock-keyhole-open';
import { PanelLeftCloseIcon } from '../../icons/panel-left-close';
import { LiveIcon } from '../../icons/LiveIcon';
import {
  hasDragType,
  isSameNav,
  SidebarCustomizePopoverButton,
  SidebarNavButton,
  SidebarSettingsButton,
  SidebarSyncButton,
  SidebarThemeButton,
  type NavView,
  type PointerSortableListHandle,
  type SectionEditorState,
  type WorkspaceCounts,
} from './WorkspaceShellControls';

export interface WorkspaceSidebarProps {
  sidebarRef: React.RefObject<HTMLElement | null>;
  sidebarOpen: boolean;
  sidebarRail: boolean;
  sidebarWidth: number;
  sidebarDragging: boolean;
  sidebarRailSnapping: boolean;
  showTrafficLights: boolean;
  prefersReduced: boolean;
  nav: NavView;
  counts: WorkspaceCounts;
  orbits: OrbitDef[];
  boards: FocusBoard[];
  vaultLocked: boolean;
  hasMasterPin: boolean;
  theme: 'light' | 'dark';
  appearanceConfig: AppearanceConfig;
  sectionAccentEnabled: boolean;
  workspaceAccentStyle: React.CSSProperties | undefined;
  visiblePrimaryNavSections: PrimaryNavSection[];
  hiddenNavSections: HideableNavSection[];
  hiddenNavSet: Set<HideableNavSection>;
  isDefaultPrimaryNavOrder: boolean;
  customizeSidebarOpen: boolean;
  onCustomizeSidebarOpenChange: (open: boolean) => void;
  primaryNavSortable: PointerSortableListHandle<PrimaryNavSection>;
  orbitSortable: PointerSortableListHandle<string>;
  boardSortable: PointerSortableListHandle<string>;
  cardDropTargetId: string | null;
  onCardDropTargetChange: React.Dispatch<React.SetStateAction<string | null>>;
  onClearSidebarDragStates: () => void;
  syncStatus: SyncStatus | null;
  showSyncSpinner: boolean;
  updaterState: AppUpdaterState | null;
  onUpdaterStateChange: (next: AppUpdaterState) => void;
  onNavigate: (view: NavView) => void;
  onResetBoardViewOverride: () => void;
  onCollapseSidebar: () => void;
  onSidebarResizePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onResetSidebarWidth: () => void;
  onMovePrimaryNavByStep: (sec: PrimaryNavSection, delta: -1 | 1) => void;
  onHideNavSection: (sec: HideableNavSection) => void;
  onShowAllNavSections: () => void;
  onToggleHiddenNavSection: (sec: HideableNavSection) => void;
  onResetPrimaryNavOrder: () => void;
  onDropItemOnNotes: (itemId: string) => void | Promise<void>;
  onMoveToOrbit: (itemId: string, orbitId: string) => void | Promise<void>;
  onMoveToBoard: (itemId: string, boardId: string) => void | Promise<void>;
  onMoveOrbitByStep: (orbitId: string, delta: -1 | 1) => void | Promise<void>;
  onDeleteOrbit: (orbit: OrbitDef) => void | Promise<void>;
  onMoveBoardByStep: (boardId: string, delta: -1 | 1) => void | Promise<void>;
  onDeleteBoard: (board: FocusBoard) => void | Promise<void>;
  onOpenSectionEditor: (editor: SectionEditorState) => void;
  onOpenSettingsAppearance: () => void;
  onOpenSettingsSync: () => void;
  onOpenUnlock: () => void;
  onToggleTheme: () => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  sidebarRef,
  sidebarOpen,
  sidebarRail,
  sidebarWidth,
  sidebarDragging,
  sidebarRailSnapping,
  showTrafficLights,
  prefersReduced,
  nav,
  counts,
  orbits,
  boards,
  vaultLocked,
  hasMasterPin,
  theme,
  appearanceConfig,
  sectionAccentEnabled,
  workspaceAccentStyle,
  visiblePrimaryNavSections,
  hiddenNavSections,
  hiddenNavSet,
  isDefaultPrimaryNavOrder,
  customizeSidebarOpen,
  onCustomizeSidebarOpenChange,
  primaryNavSortable,
  orbitSortable,
  boardSortable,
  cardDropTargetId,
  onCardDropTargetChange,
  onClearSidebarDragStates,
  syncStatus,
  showSyncSpinner,
  updaterState,
  onUpdaterStateChange,
  onNavigate,
  onResetBoardViewOverride,
  onCollapseSidebar,
  onSidebarResizePointerDown,
  onResetSidebarWidth,
  onMovePrimaryNavByStep,
  onHideNavSection,
  onShowAllNavSections,
  onToggleHiddenNavSection,
  onResetPrimaryNavOrder,
  onDropItemOnNotes,
  onMoveToOrbit,
  onMoveToBoard,
  onMoveOrbitByStep,
  onDeleteOrbit,
  onMoveBoardByStep,
  onDeleteBoard,
  onOpenSectionEditor,
  onOpenSettingsAppearance,
  onOpenSettingsSync,
  onOpenUnlock,
  onToggleTheme,
}) => {
  const { t } = useI18n();
  const canAnimateNavPill =
    sidebarOpen && !sidebarDragging && !sidebarRailSnapping && !prefersReduced;

  return (
    <motion.aside
      ref={sidebarRef}
      key="workspace-sidebar"
      data-testid="workspace-sidebar"
      data-sidebar-rail={sidebarRail ? 'true' : 'false'}
      aria-hidden={!sidebarOpen}
      inert={!sidebarOpen}
      initial={false}
      animate={
        sidebarOpen
          ? { width: sidebarRail ? 58 : sidebarWidth, opacity: 1 }
          : { width: 0, opacity: 0 }
      }
      transition={
        sidebarDragging && !sidebarRailSnapping
          ? { duration: 0 }
          : prefersReduced
            ? { duration: 0.08 }
            : SLIDE_SONA
      }
      style={{ pointerEvents: sidebarOpen ? 'auto' : 'none' }}
      className="k-sidebar relative z-[2] shrink-0 h-full overflow-hidden flex flex-col"
    >
      <LayoutGroup id="sidebar-nav-group">
      <div
        className="absolute inset-y-0 right-0 flex flex-col"
        style={{ width: sidebarRail ? 58 : sidebarWidth }}
      >
        {/* Sidebar Integrated Top Brand Bar (draggable; reserves macOS traffic-light safe zone) */}
        <div
          className={`h-[68px] shrink-0 flex items-center justify-between k-drag-region overflow-hidden ${
            sidebarRail
              ? 'px-[9px]'
              : showTrafficLights
                ? 'pl-[74px] pr-2.5'
                : 'px-[14px]'
          }`}
        >
          <button
            type="button"
            onClick={() => onNavigate({ type: 'flow' })}
            aria-hidden={sidebarRail && showTrafficLights}
            tabIndex={sidebarRail && showTrafficLights ? -1 : 0}
            className={`k-no-drag flex items-center gap-2 min-w-0 rounded-lg px-1 py-1 hover:bg-[var(--k-bg-surface-2)]/70 transition-[opacity,background-color] duration-150 cursor-pointer ${
              sidebarRail && showTrafficLights ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            <span className="w-[30px] h-[30px] shrink-0 flex items-center justify-center">
              <KapsulaEmblem size={22} className="shrink-0 text-[var(--k-ink-primary)]" />
            </span>
            <span
              className={`k-display font-bold text-[16px] tracking-[-0.02em] text-[var(--k-ink-primary)] whitespace-nowrap transition-opacity duration-150 ${
                sidebarRail ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              Kapsula
            </span>
          </button>

          <TooltipHint label={t('nav.collapseSidebar')} disabled={sidebarRail}>
            <button
              type="button"
              data-testid="toggle-sidebar-btn"
              aria-hidden={sidebarRail}
              tabIndex={sidebarRail ? -1 : 0}
              onClick={onCollapseSidebar}
              className={`k-no-drag k-interactive w-7 h-7 rounded-[7px] flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0 transition-opacity duration-150 ${
                sidebarRail ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
              aria-label={t('nav.collapseSidebar')}
            >
              <LiveIcon icon={PanelLeftCloseIcon} size={16} />
            </button>
          </TooltipHint>
        </div>

        <div className="flex-1 min-h-0 flex flex-col px-[9px] pb-2.5 pt-1 gap-4">
          {/* Core views pinned cleanly above scrollable sections */}
          <div className="shrink-0 flex flex-col gap-1" data-testid="sidebar-primary-nav-list">
            {visiblePrimaryNavSections.map((sec, visIdx) => {
              const navMeta = (() => {
                switch (sec) {
                  case 'flow':
                    return {
                      navView: { type: 'flow' } as NavView,
                      icon: <LiveIcon icon={LayersIcon} size={16} />,
                      label: t('nav.allItems'),
                      count: counts.total,
                      testId: 'nav-flow',
                    };
                  case 'notes':
                    return {
                      navView: { type: 'notes' } as NavView,
                      icon: <LiveIcon icon={FileTextIcon} size={16} />,
                      label: t('nav.notes'),
                      count: counts.notes,
                      testId: 'nav-notes',
                    };
                  case 'media':
                    return {
                      navView: { type: 'media' } as NavView,
                      icon: <LiveIcon icon={GalleryThumbnailsIcon} size={16} />,
                      label: t('nav.media'),
                      count: counts.media,
                      testId: 'nav-media',
                    };
                  case 'tasks':
                    return {
                      navView: { type: 'tasks' } as NavView,
                      icon: <LiveIcon icon={CalendarCheck2Icon} size={16} />,
                      label: t('nav.tasks'),
                      count: counts.openTasks,
                      testId: 'nav-tasks',
                    };
                  case 'calendar':
                    return {
                      navView: { type: 'calendar' } as NavView,
                      icon: <LiveIcon icon={CalendarDaysIcon} size={16} />,
                      label: t('nav.calendar'),
                      count: counts.todayCalendar,
                      testId: 'nav-calendar',
                    };
                  case 'secrets':
                    return {
                      navView: { type: 'secrets' } as NavView,
                      icon: (
                        <LiveIcon
                          icon={vaultLocked ? LockKeyholeIcon : LockKeyholeOpenIcon}
                          size={16}
                        />
                      ),
                      label: t('nav.vault'),
                      count: counts.secrets,
                      testId: 'nav-secrets',
                    };
                }
              })();

              const navMenu: ContextMenuEntry[] = [
                {
                  type: 'item',
                  id: `up-${sec}`,
                  label: t('nav.moveUp'),
                  icon: <ArrowUp className="w-3.5 h-3.5" />,
                  disabled: visIdx === 0,
                  onSelect: () => onMovePrimaryNavByStep(sec, -1),
                },
                {
                  type: 'item',
                  id: `down-${sec}`,
                  label: t('nav.moveDown'),
                  icon: <ArrowDown className="w-3.5 h-3.5" />,
                  disabled: visIdx === visiblePrimaryNavSections.length - 1,
                  onSelect: () => onMovePrimaryNavByStep(sec, 1),
                },
              ];
              if (sec !== 'flow') {
                navMenu.push(
                  { type: 'separator', id: `sep-hide-${sec}` },
                  {
                    type: 'item',
                    id: `hide-${sec}`,
                    label: t('nav.hideFromSidebar'),
                    icon: <EyeSlash className="w-3.5 h-3.5" />,
                    onSelect: () => onHideNavSection(sec as HideableNavSection),
                  }
                );
              }

              const isCardDropOver = sec === 'notes' && cardDropTargetId === 'nav-notes';
              const isDraggingNav = primaryNavSortable.draggingId === sec;

              const active = isSameNav(nav, navMeta.navView);
              return (
                <div
                  key={sec}
                  ref={primaryNavSortable.registerItemRef(sec)}
                  style={primaryNavSortable.getItemDragStyle(sec, visIdx)}
                >
                  <ContextMenuSurface entries={navMenu}>
                    <div className="relative z-[1]">
                      <SidebarNavButton
                        active={active}
                        compactRail={sidebarRail}
                        animatedPill={canAnimateNavPill && !primaryNavSortable.isAnyDragging}
                        icon={navMeta.icon}
                        label={navMeta.label}
                        count={navMeta.count}
                        testId={navMeta.testId}
                        isDragging={isDraggingNav}
                        isCardDropOver={isCardDropOver}
                        onPointerDown={(e) => primaryNavSortable.handlePointerDown(sec, e)}
                        onClick={() => {
                          if (primaryNavSortable.shouldSuppressClick()) return;
                          onNavigate(navMeta.navView);
                        }}
                        onDragOver={(e) => {
                          if (sec !== 'notes') return;
                          if (!hasDragType(e, 'text/kapsula-item-id')) return;
                          if (hasDragType(e, 'text/kapsula-item-non-note')) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          onCardDropTargetChange('nav-notes');
                        }}
                        onDragLeave={(e) => {
                          if (sec !== 'notes') return;
                          const nextTarget = e.relatedTarget as Node | null;
                          if (nextTarget && e.currentTarget.contains(nextTarget)) return;
                          onCardDropTargetChange((prev) => (prev === 'nav-notes' ? null : prev));
                        }}
                        onDrop={(e) => {
                          if (sec !== 'notes') return;
                          const droppedItemId = e.dataTransfer.getData('text/kapsula-item-id');
                          if (!droppedItemId) return;
                          e.preventDefault();
                          onClearSidebarDragStates();
                          void onDropItemOnNotes(droppedItemId);
                        }}
                      />
                    </div>
                  </ContextMenuSurface>
                </div>
              );
            })}
          </div>

          {/* Independently scrollable user Sections + Visual Boards */}
          <div className="flex-1 min-h-0 overflow-y-auto k-scroll-hidden k-scroll-fade pb-4 space-y-4">
            {/* Sections (Orbits) */}
            <div className="space-y-1">
              <div className="relative">
                <div
                  aria-hidden={sidebarRail}
                  className={`flex items-center justify-between px-2 overflow-hidden transition-[max-height,opacity,padding] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    sidebarRail
                      ? 'max-h-0 py-0 opacity-0 pointer-events-none'
                      : 'max-h-8 py-1 opacity-100'
                  }`}
                >
                  <span className="text-[12px] font-semibold text-[var(--k-ink-muted)] whitespace-nowrap">
                    {t('nav.sections')}
                  </span>
                  <TooltipHint label={t('nav.newSection')} disabled={sidebarRail}>
                    <button
                      type="button"
                      tabIndex={sidebarRail ? -1 : 0}
                      data-testid="add-orbit-btn"
                      onClick={() =>
                        onOpenSectionEditor({
                          kind: 'orbit',
                          mode: 'create',
                          name: '',
                          description: '',
                          color: SECTION_COLOR_PALETTE[0]!,
                          icon: 'Folder',
                        })
                      }
                      className="k-interactive -mr-[4px] w-5 h-5 rounded-[6px] flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
                      aria-label={t('nav.createSection')}
                    >
                      <Plus size={13} weight="bold" />
                    </button>
                  </TooltipHint>
                </div>
                <div
                  aria-hidden={!sidebarRail}
                  className={`mx-2 h-px bg-[var(--k-border-hairline)]/70 transition-[opacity,margin] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    sidebarRail ? 'opacity-100 my-1' : 'opacity-0 my-0 pointer-events-none'
                  }`}
                />
              </div>

              <div data-testid="sidebar-orbits-list">
                {orbits.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    {orbits.map((orbit, idx) => {
                      const active = nav.type === 'orbit' && nav.orbitId === orbit.id;
                      const isDraggingOrbit = orbitSortable.draggingId === orbit.id;
                      const isCardDropOver = cardDropTargetId === `orbit:${orbit.id}`;
                      const orbitMenu: ContextMenuEntry[] = [
                        {
                          type: 'item',
                          id: 'edit',
                          label: t('nav.configureAndRename'),
                          icon: <PencilSimple className="w-3.5 h-3.5" />,
                          onSelect: () =>
                            onOpenSectionEditor({
                              kind: 'orbit',
                              mode: 'edit',
                              id: orbit.id,
                              name: orbit.name,
                              description: orbit.description ?? '',
                              color: orbit.color,
                              icon: orbit.icon || 'Folder',
                            }),
                        },
                        {
                          type: 'item',
                          id: 'up',
                          label: t('nav.moveUp'),
                          icon: <ArrowUp className="w-3.5 h-3.5" />,
                          disabled: idx === 0,
                          onSelect: () => void onMoveOrbitByStep(orbit.id, -1),
                        },
                        {
                          type: 'item',
                          id: 'down',
                          label: t('nav.moveDown'),
                          icon: <ArrowDown className="w-3.5 h-3.5" />,
                          disabled: idx === orbits.length - 1,
                          onSelect: () => void onMoveOrbitByStep(orbit.id, 1),
                        },
                        { type: 'separator', id: 'sep-del' },
                        {
                          type: 'item',
                          id: 'delete',
                          label: t('nav.deleteSection'),
                          icon: <Trash className="w-3.5 h-3.5" />,
                          danger: true,
                          onSelect: () => void onDeleteOrbit(orbit),
                        },
                      ];

                      const orbitScopedStyle =
                        (active && workspaceAccentStyle) ||
                        (isCardDropOver && sectionAccentEnabled
                          ? (computeScopedAccentTokens(
                              theme,
                              orbit.color,
                              appearanceConfig
                            )?.cssVars as React.CSSProperties | undefined)
                          : undefined);

                      return (
                        <div
                          key={orbit.id}
                          ref={orbitSortable.registerItemRef(orbit.id)}
                          style={orbitSortable.getItemDragStyle(orbit.id, idx)}
                        >
                          <ContextMenuSurface entries={orbitMenu}>
                            <div
                              data-testid={`sidebar-orbit-${orbit.id}`}
                              aria-current={active ? 'page' : undefined}
                              data-pill-managed={
                                active && canAnimateNavPill && !isDraggingOrbit && !orbitSortable.isAnyDragging
                                  ? 'true'
                                  : undefined
                              }
                              data-dragging={isDraggingOrbit ? 'true' : undefined}
                              style={orbitScopedStyle}
                              onPointerDown={(e) => orbitSortable.handlePointerDown(orbit.id, e)}
                              onDragOver={(e) => {
                                if (!hasDragType(e, 'text/kapsula-item-id')) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                onCardDropTargetChange(`orbit:${orbit.id}`);
                              }}
                              onDragLeave={(e) => {
                                const nextTarget = e.relatedTarget as Node | null;
                                if (nextTarget && e.currentTarget.contains(nextTarget)) return;
                                onCardDropTargetChange((prev) =>
                                  prev === `orbit:${orbit.id}` ? null : prev
                                );
                              }}
                              onDrop={async (e) => {
                                const droppedItemId = e.dataTransfer.getData('text/kapsula-item-id');
                                if (!droppedItemId) return;
                                e.preventDefault();
                                onClearSidebarDragStates();
                                await onMoveToOrbit(droppedItemId, orbit.id);
                              }}
                              onClick={() => {
                                if (orbitSortable.shouldSuppressClick()) return;
                                onNavigate({ type: 'orbit', orbitId: orbit.id });
                              }}
                              title={sidebarRail ? orbit.name : undefined}
                              className={`k-nav-row group relative z-[1] flex items-center font-medium select-none ${
                                isDraggingOrbit
                                  ? 'bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] shadow-[0_10px_26px_-6px_rgba(0,0,0,0.48)] ring-1 ring-[var(--k-border-strong)] cursor-grabbing'
                                  : active
                                    ? 'text-[var(--k-ink-primary)] cursor-pointer'
                                    : isCardDropOver
                                      ? 'bg-[var(--k-accent-soft)]/80 text-[var(--k-ink-primary)] cursor-pointer'
                                      : orbitSortable.isAnyDragging
                                        ? 'text-[var(--k-ink-secondary)] cursor-grabbing'
                                        : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer'
                              }`}
                            >
                              {active && canAnimateNavPill && !isDraggingOrbit && !orbitSortable.isAnyDragging ? (
                                <motion.span
                                  layoutId="sidebar-nav-active-pill"
                                  transition={SPRING_SONA}
                                  aria-hidden="true"
                                  className="k-nav-active-pill pointer-events-none absolute inset-0"
                                />
                              ) : null}
                              <span
                                className={`relative z-10 shrink-0 flex items-center justify-center transition-opacity duration-150 ${
                                  active ? 'opacity-100' : 'opacity-78 group-hover:opacity-100'
                                } ${
                                  sidebarRail ? 'w-[30px] h-[30px]' : 'w-[20px] h-[20px]'
                                }`}
                              >
                                <SectionIcon
                                  name={orbit.icon || 'Folder'}
                                  color={orbit.color}
                                  className="w-[15px] h-[15px]"
                                />
                              </span>
                              <span
                                title={orbit.name}
                                className={`relative z-10 flex-1 min-w-0 truncate text-[13px] transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  sidebarRail ? 'ml-0 opacity-0 pointer-events-none' : 'ml-2 opacity-100'
                                }`}
                              >
                                {orbit.name}
                              </span>

                              <div
                                className={`relative z-10 shrink-0 h-5 flex items-center justify-end gap-0.5 transition-opacity duration-160 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  sidebarRail
                                    ? 'w-0 min-w-0 ml-0 opacity-0 pointer-events-none overflow-hidden'
                                    : 'ml-1 min-w-[16px] opacity-100'
                                }`}
                              >
                                <button
                                  type="button"
                                  tabIndex={sidebarRail ? -1 : 0}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenSectionEditor({
                                      kind: 'orbit',
                                      mode: 'edit',
                                      id: orbit.id,
                                      name: orbit.name,
                                      description: orbit.description ?? '',
                                      color: orbit.color,
                                      icon: orbit.icon || 'Folder',
                                    });
                                  }}
                                  className={`h-5 rounded-[5px] flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-3)] transition-[width,opacity] duration-140 overflow-hidden shrink-0 cursor-pointer ${
                                    sidebarRail || orbitSortable.isAnyDragging
                                      ? 'w-0 opacity-0 pointer-events-none'
                                      : 'w-0 opacity-0 pointer-events-none group-hover:w-5 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:w-5 group-focus-within:opacity-100 group-focus-within:pointer-events-auto'
                                  }`}
                                  aria-label={t('nav.configureSection')}
                                >
                                  <PencilSimple size={12} className="shrink-0" />
                                </button>
                                <span
                                  data-testid={`orbit-count-${orbit.id}`}
                                  aria-hidden={sidebarRail}
                                  className="min-w-[14px] text-right text-[12px] k-tabular text-[var(--k-ink-muted)] shrink-0"
                                >
                                  <NumberFlow
                          value={counts.orbits[orbit.id] ?? 0}
                          spinTiming={{ duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                          transformTiming={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                        />
                                </span>
                              </div>
                            </div>
                          </ContextMenuSurface>
                        </div>
                      );
                    })}
                  </div>
                ) : !sidebarRail ? (
                  <div className="px-2 py-2 text-[12px] text-[var(--k-ink-muted)]">
                    {t('nav.noSectionsHint')}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Visual Boards (Focus Boards) */}
            {!hiddenNavSet.has('boards') ? (
              <div className="space-y-1">
                <ContextMenuSurface
                  entries={[
                    {
                      type: 'item',
                      id: 'hide-boards',
                      label: t('nav.hideFromSidebar'),
                      icon: <EyeSlash className="w-3.5 h-3.5" />,
                      onSelect: () => onHideNavSection('boards'),
                    },
                  ]}
                >
                  {!sidebarRail ? (
                    <div className="flex items-center justify-between px-2 py-1">
                      <span className="text-[12px] font-semibold text-[var(--k-ink-muted)]">
                        {t('nav.boards')}
                      </span>
                      <TooltipHint label={t('nav.newBoard')}>
                        <button
                          type="button"
                          data-testid="add-board-btn"
                          onClick={() =>
                            onOpenSectionEditor({
                              kind: 'board',
                              mode: 'create',
                              name: '',
                              description: '',
                              color: SECTION_COLOR_PALETTE[2]!,
                              icon: 'BookmarkSimple',
                            })
                          }
                          className="k-interactive -mr-[4px] w-5 h-5 rounded-[6px] flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
                          aria-label={t('nav.createBoard')}
                        >
                          <Plus size={13} weight="bold" />
                        </button>
                      </TooltipHint>
                    </div>
                  ) : (
                    <div className="my-1 mx-2 h-px bg-[var(--k-border-hairline)]/70" />
                  )}
                </ContextMenuSurface>

                <div data-testid="sidebar-boards-list">
                  {boards.length > 0 ? (
                    <div className="flex flex-col gap-1">
                      {boards.map((board, idx) => {
                        const active = nav.type === 'board' && nav.boardId === board.id;
                        const isDraggingBoard = boardSortable.draggingId === board.id;
                        const isCardDropOver = cardDropTargetId === `board:${board.id}`;
                        const boardMenu: ContextMenuEntry[] = [
                          {
                            type: 'item',
                            id: 'edit',
                            label: t('nav.configureAndRename'),
                            icon: <PencilSimple className="w-3.5 h-3.5" />,
                            onSelect: () =>
                              onOpenSectionEditor({
                                kind: 'board',
                                mode: 'edit',
                                id: board.id,
                                name: board.name,
                                description: board.description ?? '',
                                color: board.color || SECTION_COLOR_PALETTE[2]!,
                                icon: board.icon || 'BookmarkSimple',
                              }),
                          },
                          {
                            type: 'item',
                            id: 'up',
                            label: t('nav.moveUp'),
                            icon: <ArrowUp className="w-3.5 h-3.5" />,
                            disabled: idx === 0,
                            onSelect: () => void onMoveBoardByStep(board.id, -1),
                          },
                          {
                            type: 'item',
                            id: 'down',
                            label: t('nav.moveDown'),
                            icon: <ArrowDown className="w-3.5 h-3.5" />,
                            disabled: idx === boards.length - 1,
                            onSelect: () => void onMoveBoardByStep(board.id, 1),
                          },
                          { type: 'separator', id: 'sep-del' },
                          {
                            type: 'item',
                            id: 'delete',
                            label: t('nav.deleteBoard'),
                            icon: <Trash className="w-3.5 h-3.5" />,
                            danger: true,
                            onSelect: () => void onDeleteBoard(board),
                          },
                        ];

                        const boardScopedStyle =
                          (active && workspaceAccentStyle) ||
                          (isCardDropOver && sectionAccentEnabled
                            ? (computeScopedAccentTokens(
                                theme,
                                board.color || SECTION_COLOR_PALETTE[2]!,
                                appearanceConfig
                              )?.cssVars as React.CSSProperties | undefined)
                            : undefined);

                        return (
                          <div
                            key={board.id}
                            ref={boardSortable.registerItemRef(board.id)}
                            style={boardSortable.getItemDragStyle(board.id, idx)}
                          >
                            <ContextMenuSurface entries={boardMenu}>
                              <div
                                data-testid={`sidebar-board-${board.id}`}
                                aria-current={active ? 'page' : undefined}
                                data-pill-managed={
                                  active && canAnimateNavPill && !isDraggingBoard && !boardSortable.isAnyDragging
                                    ? 'true'
                                    : undefined
                                }
                                data-dragging={isDraggingBoard ? 'true' : undefined}
                                style={boardScopedStyle}
                                onPointerDown={(e) => boardSortable.handlePointerDown(board.id, e)}
                                onDragOver={(e) => {
                                  if (!hasDragType(e, 'text/kapsula-item-id')) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  onCardDropTargetChange(`board:${board.id}`);
                                }}
                                onDragLeave={(e) => {
                                  const nextTarget = e.relatedTarget as Node | null;
                                  if (nextTarget && e.currentTarget.contains(nextTarget)) return;
                                  onCardDropTargetChange((prev) =>
                                    prev === `board:${board.id}` ? null : prev
                                  );
                                }}
                                onDrop={async (e) => {
                                  const droppedItemId = e.dataTransfer.getData('text/kapsula-item-id');
                                  if (!droppedItemId) return;
                                  e.preventDefault();
                                  onClearSidebarDragStates();
                                  await onMoveToBoard(droppedItemId, board.id);
                                }}
                                onClick={() => {
                                  if (boardSortable.shouldSuppressClick()) return;
                                  onResetBoardViewOverride();
                                  onNavigate({ type: 'board', boardId: board.id });
                                }}
                                title={sidebarRail ? board.name : undefined}
                                className={`k-nav-row group relative z-[1] flex items-center font-medium select-none ${
                                  isDraggingBoard
                                    ? 'bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] shadow-[0_10px_26px_-6px_rgba(0,0,0,0.48)] ring-1 ring-[var(--k-border-strong)] cursor-grabbing'
                                    : active
                                      ? 'text-[var(--k-ink-primary)] cursor-pointer'
                                      : isCardDropOver
                                        ? 'bg-[var(--k-accent-soft)]/80 text-[var(--k-ink-primary)] cursor-pointer'
                                        : boardSortable.isAnyDragging
                                          ? 'text-[var(--k-ink-secondary)] cursor-grabbing'
                                          : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer'
                                }`}
                              >
                                {active && canAnimateNavPill && !isDraggingBoard && !boardSortable.isAnyDragging ? (
                                  <motion.span
                                    layoutId="sidebar-nav-active-pill"
                                    transition={SPRING_SONA}
                                    aria-hidden="true"
                                    className="k-nav-active-pill pointer-events-none absolute inset-0"
                                  />
                                ) : null}
                                <span
                                  className={`relative z-10 shrink-0 flex items-center justify-center transition-opacity duration-150 ${
                                    active ? 'opacity-100' : 'opacity-78 group-hover:opacity-100'
                                  } ${
                                    sidebarRail ? 'w-[30px] h-[30px]' : 'w-[20px] h-[20px]'
                                  }`}
                                >
                                  <Swatches
                                    size={15}
                                    weight={active ? 'fill' : 'duotone'}
                                    style={{ color: board.color || SECTION_COLOR_PALETTE[2]! }}
                                  />
                                </span>
                                <span
                                  title={board.name}
                                  className={`relative z-10 flex-1 min-w-0 truncate text-[13px] transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                    sidebarRail ? 'ml-0 opacity-0 pointer-events-none' : 'ml-2 opacity-100'
                                  }`}
                                >
                                  {board.name}
                                </span>
                                <div
                                  className={`relative z-10 shrink-0 h-5 flex items-center justify-end gap-0.5 transition-opacity duration-160 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                    sidebarRail
                                      ? 'w-0 min-w-0 ml-0 opacity-0 pointer-events-none overflow-hidden'
                                      : 'ml-1 min-w-[16px] opacity-100'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    tabIndex={sidebarRail ? -1 : 0}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenSectionEditor({
                                        kind: 'board',
                                        mode: 'edit',
                                        id: board.id,
                                        name: board.name,
                                        description: board.description ?? '',
                                        color: board.color || SECTION_COLOR_PALETTE[2]!,
                                        icon: board.icon || 'BookmarkSimple',
                                      });
                                    }}
                                    className={`h-5 rounded-[5px] flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-3)] transition-[width,opacity] duration-140 overflow-hidden shrink-0 cursor-pointer ${
                                      sidebarRail || boardSortable.isAnyDragging
                                        ? 'w-0 opacity-0 pointer-events-none'
                                        : 'w-0 opacity-0 pointer-events-none group-hover:w-5 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:w-5 group-focus-within:opacity-100 group-focus-within:pointer-events-auto'
                                    }`}
                                    aria-label={t('nav.configureBoard')}
                                  >
                                    <PencilSimple size={12} className="shrink-0" />
                                  </button>
                                  <span
                                    data-testid={`board-count-${board.id}`}
                                    aria-hidden={sidebarRail}
                                    className="min-w-[14px] text-right text-[12px] k-tabular text-[var(--k-ink-muted)] shrink-0"
                                  >
                                    <NumberFlow
                          value={counts.boards[board.id] ?? 0}
                          spinTiming={{ duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                          transformTiming={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                        />
                                  </span>
                                </div>
                              </div>
                            </ContextMenuSurface>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {/* Secondary Utilities: Archive + Trash pinned neatly near footer */}
          <div className="shrink-0 pt-1 flex flex-col gap-0.5">
            {counts.archived > 0 || isSameNav(nav, { type: 'archive' }) ? (
              <div className="relative z-[1]">
                <SidebarNavButton
                  active={isSameNav(nav, { type: 'archive' })}
                  compactRail={sidebarRail}
                  animatedPill={canAnimateNavPill}
                  icon={<LiveIcon icon={ArchiveIcon} size={16} />}
                  label={t('nav.archive')}
                  count={counts.archived}
                  testId="nav-archive"
                  onClick={() => onNavigate({ type: 'archive' })}
                />
              </div>
            ) : null}
            <div className="relative z-[1]">
              <SidebarNavButton
                active={isSameNav(nav, { type: 'trash' })}
                compactRail={sidebarRail}
                animatedPill={canAnimateNavPill}
                icon={<LiveIcon icon={DeleteIcon} size={16} />}
                label={t('nav.trash')}
                count={counts.trashed}
                testId="nav-trash"
                onClick={() => onNavigate({ type: 'trash' })}
              />
            </div>
          </div>

          {/* Non-intrusive cloud update pill above sidebar footer */}
          {!sidebarRail &&
          updaterState &&
          (updaterState.status === 'available' || updaterState.status === 'downloaded') &&
          updaterState.latestVersion &&
          updaterState.dismissedVersion !== updaterState.latestVersion ? (
            <div
              data-testid="sidebar-update-pill"
              className="shrink-0 mb-1.5 flex items-center gap-1 rounded-[9px] border border-[var(--k-accent)]/30 bg-[var(--k-accent-soft)] px-2 py-1 text-[12px] text-[var(--k-accent)]"
            >
              <button
                type="button"
                onClick={onOpenSettingsAppearance}
                className="flex-1 min-w-0 flex items-center gap-1.5 text-left font-medium cursor-pointer truncate"
              >
                <Sparkle weight="fill" size={12} className="shrink-0" />
                <span className="truncate k-tabular">
                  {updaterState.status === 'downloaded'
                    ? t('workspace.sidebar.updateReady', { version: updaterState.latestVersion })
                    : t('workspace.sidebar.updateAvailable', { version: updaterState.latestVersion })}
                </span>
              </button>
              <button
                type="button"
                title={t('workspace.sidebar.dismissUpdateTitle')}
                aria-label={t('workspace.sidebar.dismissUpdateAria')}
                onClick={() => {
                  void window.kapsula
                    .dismissUpdate(updaterState.latestVersion ?? undefined)
                    .then((next) => {
                      if (next) onUpdaterStateChange(next);
                    })
                    .catch(() => {});
                }}
                className="w-4.5 h-4.5 rounded flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X size={11} />
              </button>
            </div>
          ) : null}

          {/* Single-Row Clean Sidebar Footer: Settings on left, tightly grouped utility icons on right */}
          <div
            className={`shrink-0 pt-2 mt-0.5 border-t border-[var(--k-border-hairline)]/70 flex ${
              sidebarRail ? 'flex-col items-center gap-1' : 'items-center justify-between gap-1'
            }`}
          >
            <SidebarSettingsButton
              sidebarRail={sidebarRail}
              label={t('workspace.sidebar.settings')}
              onClick={onOpenSettingsAppearance}
            />

            <div
              className={`flex items-center shrink-0 ${
                sidebarRail ? 'flex-col gap-1' : 'gap-0.5'
              }`}
            >
            {!sidebarRail ? (
              <SidebarCustomizePopoverButton
                open={customizeSidebarOpen}
                onOpenChange={onCustomizeSidebarOpenChange}
                hiddenNavSections={hiddenNavSections}
                hiddenNavSet={hiddenNavSet}
                isDefaultPrimaryNavOrder={isDefaultPrimaryNavOrder}
                onShowAll={onShowAllNavSections}
                onToggleSection={onToggleHiddenNavSection}
                onResetOrder={onResetPrimaryNavOrder}
              />
            ) : null}

            <SidebarSyncButton
              syncStatus={syncStatus}
              showSyncSpinner={showSyncSpinner}
              tooltipLabel={
                !syncStatus || syncStatus.state === 'signed_out'
                  ? t('workspace.sidebar.syncDisconnected')
                  : syncStatus.state === 'syncing' && showSyncSpinner
                    ? t('workspace.sidebar.syncSyncing')
                    : syncStatus.state === 'synced' || syncStatus.state === 'syncing'
                      ? t('workspace.sidebar.syncSynced')
                      : syncStatus.state === 'offline'
                        ? t('workspace.sidebar.syncOffline')
                        : syncStatus.state === 'needs_passphrase_setup' ||
                            syncStatus.state === 'needs_passphrase_unlock'
                          ? t('workspace.sidebar.syncNeedsPassphrase')
                          : syncStatus.state === 'awaiting_email_confirm'
                            ? t('workspace.sidebar.syncNeedsVerify')
                            : t('workspace.sidebar.syncError')
              }
              ariaLabel={t('workspace.sidebar.syncAria')}
              onClick={onOpenSettingsSync}
            />

            {hasMasterPin ? (
              <TooltipHint label={vaultLocked ? t('workspace.sidebar.unlockVault') : t('workspace.sidebar.lockVault')}>
                <button
                  type="button"
                  onClick={() => {
                    if (vaultLocked) {
                      onOpenUnlock();
                    } else {
                      void window.kapsula.lockVaultPin();
                      toast(t('workspace.sidebar.vaultLockedToast'));
                    }
                  }}
                  className="k-interactive w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--k-ink-secondary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
                  aria-label={vaultLocked ? t('workspace.sidebar.unlockVault') : t('workspace.sidebar.lockVault')}
                >
                  {vaultLocked ? (
                    <LiveIcon icon={LockKeyholeIcon} size={15} className="text-[var(--k-accent)]" />
                  ) : (
                    <LiveIcon icon={LockKeyholeOpenIcon} size={15} className="text-[var(--k-emerald)]" />
                  )}
                </button>
              </TooltipHint>
            ) : null}

            <SidebarThemeButton
              theme={theme}
              prefersReduced={prefersReduced}
              tooltipLabel={theme === 'light' ? t('workspace.sidebar.darkTheme') : t('workspace.sidebar.lightTheme')}
              ariaLabel={t('workspace.sidebar.toggleThemeAria')}
              onClick={onToggleTheme}
            />
            </div>
          </div>
        </div>
      </div>
      </LayoutGroup>
      {sidebarOpen ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('nav.resizeSidebarAria')}
          data-testid="sidebar-resize-handle"
          onPointerDown={onSidebarResizePointerDown}
          onDoubleClick={onResetSidebarWidth}
          className="k-no-drag group/resizer absolute top-0 right-0 w-[6px] h-full cursor-col-resize z-20 flex items-center justify-end"
        >
          <div
            className={`w-[2px] h-[88%] rounded-full transition-colors duration-120 ${
              sidebarDragging
                ? 'bg-[var(--k-accent)]'
                : 'bg-transparent group-hover/resizer:bg-[var(--k-accent)]/55'
            }`}
          />
        </div>
      ) : null}
    </motion.aside>
  );
};
