import {
  SPRING_SONA,
  QUICK_SONA,
  SLIDE_SONA,
  SECTION_ENTER_TRANSITION,
} from '../components/motion-primitives/sona';
import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { toast } from 'sonner';
import {
  Archive,
  ArrowCounterClockwise,
  ClipboardText,
  FunnelSimple,
  Info,
  ListBullets,
  LockKey,
  NotePencil,
  PencilSimple,
  Plus,
  Sparkle,
  Stack,
  Trash,
} from '@phosphor-icons/react';
import { extractInlineMediaFilenames, type SyncStatus } from '@shared/sync-contract';
import type {
  AppearanceConfig,
  AppUpdaterState,
  CalendarEvent,
  CreateTaskInput,
  FocusBoard,
  OrbitDef,
  SettingsState,
  VaultItem,
  VaultTaskEntry,
  ViewLayoutMode,
} from '@shared/types';
import { SECTION_COLOR_PALETTE, SECTION_ICON_CHOICES } from '@shared/constants';
import { useI18n } from '@shared/i18n/react';
import {
  compileBilingualSearchQuery,
  scoreBilingualFields,
  scoreBilingualFieldsCompiled,
} from '@shared/bilingual-search';
import { truncateAtWordBoundary } from '@shared/html-entities';
import { isDedicatedNote, isMediaItem } from '@shared/item-helpers';
import { formatShortcutCompact, isMacPlatform } from '@shared/shortcuts';
import { parseMarkdownTasks, toggleMarkdownTaskInBody } from '@shared/task-helpers';
import { getDnaHumanLabel } from '../lib/format';
import { playTactileTick } from '../lib/tactileSound';
import { PopoverSurface } from '../components/ui/PopoverSurface';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { getSectionIconLabels, SectionIcon } from '../components/ui/SectionIcon';
import {
  ContextMenuSurface,
  type ContextMenuEntry,
} from '../components/ui/ContextMenuSurface';
import { ModalDialog } from '../components/ui/ModalDialog';
import { OmniComposer } from '../components/studio/OmniComposer';
import { MemoryCardRouter } from '../components/cards/MemoryCardRouter';
import type { TasksViewMode } from '../components/studio/TasksHubView';
import type { SettingsTab } from '../components/modals/SettingsModal';

import { QuickLookModal } from '../components/ui/QuickLookModal';
import { ShotLightbox } from '../components/cards/ShotLightbox';
import { NoteStudio, warmNoteStudioRuntime } from '../components/studio/NoteStudio';
import { SecretStudioSheet } from '../components/studio/SecretStudioSheet';
import { TasksHubView } from '../components/studio/TasksHubView';
import { CalendarHubView } from '../components/studio/CalendarHubView';
import { ReferenceBoardCanvas } from '../components/studio/ReferenceBoardCanvas';
import { NotesHubView } from '../components/studio/NotesHubView';
import { MediaHubView } from '../components/studio/MediaHubView';
import { MemoryAssistantDrawer } from '../components/modals/MemoryAssistantDrawer';
import { SettingsModal } from '../components/modals/SettingsModal';
const NewSecretModal = lazy(() =>
  import('../components/modals/NewSecretModal').then((m) => ({ default: m.NewSecretModal }))
);
const OnboardingModal = lazy(() =>
  import('../components/modals/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const UnlockPinDialog = lazy(() =>
  import('../components/modals/UnlockPinDialog').then((m) => ({ default: m.UnlockPinDialog }))
);
const SynthesizeNotesModal = lazy(() =>
  import('../components/modals/SynthesizeNotesModal').then((m) => ({
    default: m.SynthesizeNotesModal,
  }))
);
const SmartTriageModal = lazy(() =>
  import('../components/modals/SmartTriageModal').then((m) => ({ default: m.SmartTriageModal }))
);

function useMountOnce(active: boolean): boolean {
  const [mounted, setMounted] = useState(active);
  if (active && !mounted) {
    setMounted(true);
  }
  return mounted || active;
}
import {
  computeScopedAccentTokens,
  getSavedAppearance,
  hydrateAppearanceFromSettings,
  sanitizeAppearanceConfig,
  subscribeAppearanceChanges,
} from '../lib/appearance';
import { ScopedAccentContext } from '../lib/scoped-accent';
import {
  PRIMARY_NAV_SECTIONS,
  readHiddenNavSections,
  readPrimaryNavOrder,
  resetPrimaryNavOrder,
  SIDEBAR_PREFS_EVENT,
  writeHiddenNavSections,
  writePrimaryNavOrder,
  type HideableNavSection,
  type PrimaryNavSection,
} from '../lib/sidebar-prefs';
import { formatRelativeDate, friendlyErrorMessage, stripMarkdownPreview } from '../lib/format';
import { usePointerSortableList } from '../lib/use-pointer-sortable';
import {
  MASONRY_ROW_UNIT_PX,
  MasonryCardCell,
  type NavView,
  type SectionEditorState,
  type SortMode,
} from '../components/studio/shell/WorkspaceShellControls';
import { WorkspaceSidebar } from '../components/studio/shell/WorkspaceSidebar';
import { WorkspaceHeader } from '../components/studio/shell/WorkspaceHeader';
import { FeedToolbar } from '../components/studio/shell/FeedToolbar';
import { BulkActionDock } from '../components/studio/shell/BulkActionDock';

interface StudioWorkspaceProps {
  settings: SettingsState;
  onSettingsUpdated: (next: SettingsState) => void;
}

type QuickDnaFilter = 'all' | 'link' | 'note' | 'task' | 'voice';
type SecretKindFilter = 'all' | 'bank_card' | 'password' | 'api_key' | 'note';

function getChronologyTime(item: VaultItem): number {
  return item.createdAt;
}

function makeBlankDraftItem(orbit: string, focusBoardId: string | null): VaultItem {
  const now = Date.now();
  return {
    id: '__draft__',
    dna: 'note',
    subKind: null,
    orbit,
    modeCaptured: 'autopilot',
    focusBoardId,
    title: '',
    body: '',
    summary: '',
    url: null,
    domain: null,
    platform: null,
    imagePath: null,
    thumbPath: null,
    mediaPath: null,
    mediaType: null,
    mediaDurationSec: null,
    mediaMeta: { inNotesHub: true },
    ogImageUrl: null,
    ocrText: '',
    extractedActions: [],
    colorPalette: [],
    hasEncryptedPayload: false,
    secretMeta: null,
    tags: [],
    source: 'vault_ui',
    externalId: null,
    contentHash: '',
    aiStatus: 'local',
    aiConfidence: null,
    isPinned: false,
    isArchived: false,
    isDemo: false,
    remindAt: null,
    remindedAt: null,
    createdAt: now,
    updatedAt: now,
    contentUpdatedAt: now,
    deletedAt: null,
    canvasX: null,
    canvasY: null,
    canvasW: null,
    canvasH: null,
    canvasFrame: null,
    annotations: [],
    linksOut: [],
  };
}

type PendingTaskToggle = {
  itemId: string;
  sourceType: 'markdown' | 'voice_action';
  taskIndex: number;
  done: boolean;
  seq: number;
};

function applyOptimisticTaskToItem(
  item: VaultItem,
  sourceType: 'markdown' | 'voice_action',
  taskIndex: number,
  done: boolean
): VaultItem {
  if (sourceType === 'markdown') {
    const toggled = toggleMarkdownTaskInBody(item.body || '', taskIndex, done);
    if (!toggled || toggled.body === item.body) return item;
    return { ...item, body: toggled.body };
  }
  const prevMeta = item.mediaMeta ?? {};
  const checked = new Set(
    Array.isArray(prevMeta.checkedActionIndices) ? prevMeta.checkedActionIndices : []
  );
  if (done) checked.add(taskIndex);
  else checked.delete(taskIndex);
  const nextIndices = Array.from(checked).sort((a, b) => a - b);
  return {
    ...item,
    mediaMeta: {
      ...prevMeta,
      checkedActionIndices: nextIndices,
    },
  };
}

const FEED_PAGE_SIZE = 80;
const SERVER_ITEM_PAGE = 2000;

function extractTaskLinesSignature(body: string | null | undefined): string {
  if (!body || !body.includes('[') || !body.includes(']')) return '';
  const parsed = parseMarkdownTasks(body);
  if (parsed.length === 0) return '';
  return parsed.map((t) => `${t.done ? 'x' : ' '}:${t.text}`).join('\n');
}

function haveTaskRelevantFieldsChanged(prevItem: VaultItem, nextItem: VaultItem): boolean {
  if ((prevItem.dna === 'secret') !== (nextItem.dna === 'secret')) return true;
  if (prevItem.title !== nextItem.title) return true;
  if (prevItem.orbit !== nextItem.orbit) return true;
  if ((prevItem.focusBoardId ?? null) !== (nextItem.focusBoardId ?? null)) return true;
  if ((prevItem.remindAt ?? null) !== (nextItem.remindAt ?? null)) return true;
  if (Boolean(prevItem.mediaMeta?.isStandaloneTask) !== Boolean(nextItem.mediaMeta?.isStandaloneTask)) {
    return true;
  }
  if (prevItem.body !== nextItem.body) {
    if (prevItem.isCardProjection && prevItem.isBodyTruncated) {
      const nextSig = extractTaskLinesSignature(nextItem.body);
      if (prevItem.hasCheckbox === false && nextSig === '') {
        // Pure prose edit on a note that had no checkboxes
      } else if (extractTaskLinesSignature(prevItem.body) !== nextSig) {
        return true;
      }
    } else if (extractTaskLinesSignature(prevItem.body) !== extractTaskLinesSignature(nextItem.body)) {
      return true;
    }
  }
  const prevActions = prevItem.mediaMeta?.actionItems ?? null;
  const nextActions = nextItem.mediaMeta?.actionItems ?? null;
  if (prevActions !== nextActions) {
    if (JSON.stringify(prevActions) !== JSON.stringify(nextActions)) return true;
  }
  const prevCheckedRaw = prevItem.mediaMeta?.checkedActionIndices;
  const nextCheckedRaw = nextItem.mediaMeta?.checkedActionIndices;
  const prevChecked = Array.isArray(prevCheckedRaw) && prevCheckedRaw.length > 0 ? prevCheckedRaw : null;
  const nextChecked = Array.isArray(nextCheckedRaw) && nextCheckedRaw.length > 0 ? nextCheckedRaw : null;
  if (prevChecked !== nextChecked) {
    if (JSON.stringify(prevChecked) !== JSON.stringify(nextChecked)) return true;
  }
  const prevTaskMeta = prevItem.mediaMeta?.taskMeta ?? null;
  const nextTaskMeta = nextItem.mediaMeta?.taskMeta ?? null;
  if (prevTaskMeta !== nextTaskMeta) {
    if (JSON.stringify(prevTaskMeta) !== JSON.stringify(nextTaskMeta)) return true;
  }
  return false;
}

function mergeVaultItemPreservingFull(prev: VaultItem, incoming: VaultItem): VaultItem {
  if (!incoming.isCardProjection || prev.isCardProjection) {
    return incoming;
  }
  return {
    ...incoming,
    body: prev.body,
    ocrText: prev.ocrText,
    annotations: prev.annotations,
    extractedActions:
      prev.extractedActions.length > incoming.extractedActions.length
        ? prev.extractedActions
        : incoming.extractedActions,
    mediaMeta: prev.mediaMeta
      ? {
          ...(incoming.mediaMeta ?? {}),
          ...prev.mediaMeta,
        }
      : incoming.mediaMeta,
    isCardProjection: false,
    isBodyTruncated: false,
  };
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  settings,
  onSettingsUpdated,
}) => {
  const { t, locale, dateLocale } = useI18n();
  const prefersReduced = useReducedMotion();
  const [feedListAnimRef, enableFeedListAnim] = useAutoAnimate<HTMLDivElement>({
    duration: prefersReduced ? 0 : 170,
    easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
  });
  const [feedVisibleCount, setFeedVisibleCount] = useState(FEED_PAGE_SIZE);
  const [hasMoreServerItems, setHasMoreServerItems] = useState(false);
  const loadingMoreServerRef = useRef(false);
  const [items, setItems] = useState<VaultItem[]>([]);
  const itemsRef = useRef<VaultItem[]>([]);
  itemsRef.current = items;
  const [archivedItems, setArchivedItems] = useState<VaultItem[]>([]);
  const [trashedItems, setTrashedItems] = useState<VaultItem[]>([]);
  const [vaultStats, setVaultStats] = useState<{ archivedCount: number; trashedCount: number }>({
    archivedCount: 0,
    trashedCount: 0,
  });
  const vaultStatsRef = useRef(vaultStats);
  vaultStatsRef.current = vaultStats;
  const archivedLoadedRef = useRef(false);
  const trashedLoadedRef = useRef(false);
  const [orbits, setOrbits] = useState<OrbitDef[]>([]);
  const [boards, setBoards] = useState<FocusBoard[]>([]);
  const [tasks, setTasks] = useState<VaultTaskEntry[]>([]);
  const tasksRef = useRef<VaultTaskEntry[]>([]);
  tasksRef.current = tasks;
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const pendingTaskTogglesRef = useRef<Map<string, PendingTaskToggle>>(new Map());
  const taskToggleSeqRef = useRef(0);

  const applyPendingTaskTogglesToItem = useCallback((item: VaultItem): VaultItem => {
    if (pendingTaskTogglesRef.current.size === 0) return item;
    let next = item;
    pendingTaskTogglesRef.current.forEach((entry) => {
      if (entry.itemId === item.id) {
        next = applyOptimisticTaskToItem(next, entry.sourceType, entry.taskIndex, entry.done);
      }
    });
    return next;
  }, []);

  const applyPendingTaskTogglesToTasks = useCallback((taskList: VaultTaskEntry[]): VaultTaskEntry[] => {
    if (pendingTaskTogglesRef.current.size === 0) return taskList;
    return taskList.map((taskEntry) => {
      const key = `${taskEntry.itemId}:${taskEntry.sourceType}:${taskEntry.taskIndex}`;
      const pending = pendingTaskTogglesRef.current.get(key);
      if (!pending) return taskEntry;
      return {
        ...taskEntry,
        done: pending.done,
        columnId: pending.done ? 'done' : taskEntry.columnId === 'done' ? 'inbox' : taskEntry.columnId,
      };
    });
  }, []);
  const [loading, setLoading] = useState(true);
  const [tasksViewMode, setTasksViewMode] = useState<TasksViewMode>(() => {
    try {
      return localStorage.getItem('kapsula.tasks.viewMode') === 'board' ? 'board' : 'list';
    } catch {
      return 'list';
    }
  });
  const [confirmEmptyTrashOpen, setConfirmEmptyTrashOpen] = useState(false);
  const [confirmPurgeItem, setConfirmPurgeItem] = useState<VaultItem | null>(null);
  const [trashActionBusy, setTrashActionBusy] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  const [nav, setNav] = useState<NavView>({ type: 'flow' });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('kapsula.sidebar.width'));
      if (Number.isFinite(raw) && raw >= 192 && raw <= 340) return Math.round(raw);
    } catch {
      // ignore
    }
    return 254;
  });
  const [sidebarRail, setSidebarRail] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kapsula.sidebar.rail') === '1';
    } catch {
      return false;
    }
  });
  const [sidebarDragging, setSidebarDragging] = useState(false);
  const [sidebarRailSnapping, setSidebarRailSnapping] = useState(false);
  const sidebarRailSnapTimerRef = useRef<number | null>(null);

  // Pre-warm TipTap/ProseMirror JIT + lazy secondary modals on idle so first opens have zero lag
  useEffect(() => {
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      warmNoteStudioRuntime();
      void import('../components/modals/NewSecretModal').catch(() => {});
      void import('../components/modals/SmartTriageModal').catch(() => {});
      void import('../components/modals/SynthesizeNotesModal').catch(() => {});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 450 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(warm, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (sidebarRailSnapTimerRef.current) {
        window.clearTimeout(sidebarRailSnapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('kapsula.sidebar.width', String(sidebarWidth));
    } catch {
      // ignore
    }
  }, [sidebarWidth]);

  useEffect(() => {
    try {
      localStorage.setItem('kapsula.sidebar.rail', sidebarRail ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarRail]);

  const handleSidebarResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !sidebarOpen) return;
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startRail = sidebarRail;
      const RAIL_W = 64;
      const MIN_W = 192;
      const MAX_W = 340;
      // Strict hysteresis: EXPAND_THRESHOLD (164) > COLLAPSE_THRESHOLD (128) prevents oscillation flicker
      const COLLAPSE_THRESHOLD = 128;
      const EXPAND_THRESHOLD = 164;
      const startEffectiveWidth = startRail ? RAIL_W : sidebarWidth;
      let curWidth = sidebarWidth;
      let curRail = sidebarRail;
      setSidebarDragging(true);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const triggerRailSnapTransition = () => {
        setSidebarRailSnapping(true);
        if (sidebarRailSnapTimerRef.current) {
          window.clearTimeout(sidebarRailSnapTimerRef.current);
        }
        sidebarRailSnapTimerRef.current = window.setTimeout(() => {
          sidebarRailSnapTimerRef.current = null;
          setSidebarRailSnapping(false);
        }, 210);
      };

      const onMove = (ev: PointerEvent) => {
        const nextRaw = startEffectiveWidth + (ev.clientX - startX);
        if (curRail) {
          if (nextRaw >= EXPAND_THRESHOLD) {
            curRail = false;
            curWidth = Math.max(MIN_W, Math.min(MAX_W, Math.round(nextRaw)));
            triggerRailSnapTransition();
            setSidebarRail(false);
            setSidebarWidth(curWidth);
          }
        } else if (nextRaw <= COLLAPSE_THRESHOLD) {
          curRail = true;
          triggerRailSnapTransition();
          setSidebarRail(true);
        } else {
          const clamped = Math.max(MIN_W, Math.min(MAX_W, Math.round(nextRaw)));
          if (clamped !== curWidth) {
            curWidth = clamped;
            setSidebarWidth(clamped);
          }
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        setSidebarDragging(false);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [sidebarOpen, sidebarRail, sidebarWidth]
  );
  const platform = window.kapsula?.platform ?? 'win32';
  const isMac = isMacPlatform(platform);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const showTrafficLights = isMac && !isFullScreen;
  const [layoutMode, setLayoutMode] = useState<ViewLayoutMode>(settings.viewLayout || 'grid');
  const [boardViewOverride, setBoardViewOverride] = useState<ViewLayoutMode | null>(null);
  const effectiveLayoutMode: ViewLayoutMode =
    nav.type === 'board' ? boardViewOverride ?? 'board' : layoutMode;
  const [sortOrder, setSortOrder] = useState<SortMode>('flow');

  const [searchQuery, setSearchQuery] = useState('');
  const [serverSearchIds, setServerSearchIds] = useState<string[] | null>(null);
  const serverSearchReqIdRef = useRef(0);
  const [filterMediaOnly, setFilterMediaOnly] = useState(false);
  const [filterPinnedOnly, setFilterPinnedOnly] = useState(false);
  const [filterUnsortedOnly, setFilterUnsortedOnly] = useState(false);
  const [filterMuteMode, setFilterMuteMode] = useState<'all' | 'active' | 'muted'>('all');
  const [filterDnaQuick, setFilterDnaQuick] = useState<QuickDnaFilter>('all');
  const [secretKindFilter, setSecretKindFilter] = useState<SecretKindFilter>('all');
  const [notesDraftTrigger, setNotesDraftTrigger] = useState(0);
  const [searchFiltersOpen, setSearchFiltersOpen] = useState(false);
  const showFeedToolbar =
    nav.type !== 'notes' &&
    nav.type !== 'media' &&
    nav.type !== 'tasks' &&
    nav.type !== 'calendar' &&
    nav.type !== 'secrets' &&
    nav.type !== 'archive' &&
    nav.type !== 'trash';
  const isInlineNotesMode = showFeedToolbar && filterDnaQuick === 'note';
  const isInlineTasksMode = showFeedToolbar && filterDnaQuick === 'task';
  const isInlineTasksModeRef = useRef(isInlineTasksMode);
  isInlineTasksModeRef.current = isInlineTasksMode;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const lastSelectedIdRef = useRef<string | null>(null);
  const [bulkOrbitMenuOpen, setBulkOrbitMenuOpen] = useState(false);

  const handleHoverItem = useCallback((it: VaultItem | null) => {
    hoveredItemRef.current = it;
  }, []);
  const handleUnlockVaultRequest = useCallback(() => setUnlockOpen(true), []);
  const handleQuickLook = useCallback((it: VaultItem) => setQuickLookItem(it), []);
  const handleOpenShotLightbox = useCallback((it: VaultItem) => setLightboxItem(it), []);

  // Document View (Notes) / Secret Sheet / Modals
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioDraftMode, setStudioDraftMode] = useState(false);
  const [studioExpandedModal, setStudioExpandedModal] = useState(false);
  const [activeItem, setActiveItem] = useState<VaultItem | null>(null);
  const activeItemRef = useRef<VaultItem | null>(null);
  activeItemRef.current = activeItem;
  const openItemReqRef = useRef(0);
  const toggleNotesHubSeqRef = useRef<Map<string, number>>(new Map());
  const toggleNotesHubQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const latestToggledItemRef = useRef<Map<string, VaultItem>>(new Map());

  const [lightboxItem, setLightboxItem] = useState<VaultItem | null>(null);
  const [quickLookItem, setQuickLookItem] = useState<VaultItem | null>(null);
  const hoveredItemRef = useRef<VaultItem | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [addSecretMenuOpen, setAddSecretMenuOpen] = useState(false);
  const [focusCalendarEventId, setFocusCalendarEventId] = useState<string | null>(null);
  const [calendarCreateTrigger, setCalendarCreateTrigger] = useState(0);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [newSecretOpen, setNewSecretOpen] = useState(false);
  const [newSecretKind, setNewSecretKind] = useState<'bank_card' | 'password' | 'api_key' | 'note'>('bank_card');
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [pendingOpenNewSecretAfterUnlock, setPendingOpenNewSecretAfterUnlock] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('appearance');
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [showSyncSpinner, setShowSyncSpinner] = useState(false);
  const syncShownAtRef = useRef<number>(0);

  useEffect(() => {
    if (syncStatus?.state === 'syncing') {
      const delayTimer = window.setTimeout(() => {
        syncShownAtRef.current = Date.now();
        setShowSyncSpinner(true);
      }, 1200);
      return () => window.clearTimeout(delayTimer);
    }
    if (!showSyncSpinner) return;
    const elapsed = Date.now() - syncShownAtRef.current;
    const remaining = Math.max(0, 450 - elapsed);
    if (remaining === 0) {
      setShowSyncSpinner(false);
      return;
    }
    const hideTimer = window.setTimeout(() => setShowSyncSpinner(false), remaining);
    return () => window.clearTimeout(hideTimer);
  }, [syncStatus?.state, showSyncSpinner]);

  const [updaterState, setUpdaterState] = useState<AppUpdaterState | null>(null);
  const [synthesizeOpen, setSynthesizeOpen] = useState(false);
  const [synthesizeSeedIds, setSynthesizeSeedIds] = useState<string[] | null>(null);
  const [triageOpen, setTriageOpen] = useState(false);

  const onboardingShouldOpen =
    !loading &&
    !onboardingDismissed &&
    !settings.onboarded &&
    items.length === 0 &&
    (archivedLoadedRef.current ? archivedItems.length : vaultStats.archivedCount) === 0 &&
    (trashedLoadedRef.current ? trashedItems.length : vaultStats.trashedCount) === 0 &&
    orbits.length === 0;
  const mountAssistant = useMountOnce(assistantOpen);
  const mountQuickLook = useMountOnce(Boolean(quickLookItem));
  const mountLightbox = useMountOnce(Boolean(lightboxItem));
  const mountNewSecret = useMountOnce(newSecretOpen);
  const mountUnlock = useMountOnce(unlockOpen);
  const mountOnboarding = useMountOnce(onboardingShouldOpen);
  const mountSettings = useMountOnce(settingsOpen);
  const mountSynthesize = useMountOnce(synthesizeOpen);
  const mountTriage = useMountOnce(triageOpen);

  const [sectionEditor, setSectionEditor] = useState<SectionEditorState | null>(null);
  const [sectionSaving, setSectionSaving] = useState(false);
  const [recoveryKeyVisible, setRecoveryKeyVisible] = useState(false);
  const [hiddenNavSections, setHiddenNavSections] = useState<HideableNavSection[]>(readHiddenNavSections);
  const [primaryNavOrder, setPrimaryNavOrder] = useState<PrimaryNavSection[]>(readPrimaryNavOrder);
  const [customizeSidebarOpen, setCustomizeSidebarOpen] = useState(false);

  const handleOpenSettingsAppearance = useCallback(() => {
    toast.dismiss();
    setSettingsInitialTab('appearance');
    setSettingsOpen(true);
  }, []);
  const handleOpenSettingsSync = useCallback(() => {
    toast.dismiss();
    setSettingsInitialTab('sync');
    setSettingsOpen(true);
  }, []);
  const handleShowAllNavSections = useCallback(() => {
    setHiddenNavSections(writeHiddenNavSections([]));
  }, []);
  const handleResetPrimaryNavOrder = useCallback(() => {
    setPrimaryNavOrder(resetPrimaryNavOrder());
  }, []);
  const handleToggleAssistant = useCallback(() => {
    setAssistantOpen((v) => !v);
  }, []);

  const hiddenNavSet = useMemo(() => new Set<HideableNavSection>(hiddenNavSections), [hiddenNavSections]);
  const visiblePrimaryNavSections = useMemo(
    () =>
      primaryNavOrder.filter(
        (sec) => sec === 'flow' || !hiddenNavSet.has(sec as HideableNavSection)
      ),
    [primaryNavOrder, hiddenNavSet]
  );
  const isDefaultPrimaryNavOrder = useMemo(
    () =>
      primaryNavOrder.length === PRIMARY_NAV_SECTIONS.length &&
      PRIMARY_NAV_SECTIONS.every((id, idx) => primaryNavOrder[idx] === id),
    [primaryNavOrder]
  );

  useEffect(() => {
    const syncPrefs = () => {
      setHiddenNavSections(readHiddenNavSections());
      setPrimaryNavOrder(readPrimaryNavOrder());
    };
    window.addEventListener(SIDEBAR_PREFS_EVENT, syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener(SIDEBAR_PREFS_EVENT, syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  useEffect(() => {
    const activeHiddenKey: HideableNavSection | null =
      nav.type === 'notes' ||
      nav.type === 'media' ||
      nav.type === 'tasks' ||
      nav.type === 'calendar' ||
      nav.type === 'secrets'
        ? nav.type
        : nav.type === 'board'
          ? 'boards'
          : null;
    if (activeHiddenKey && hiddenNavSet.has(activeHiddenKey)) {
      setNav({ type: 'flow' });
    }
  }, [nav, hiddenNavSet]);

  const handleToggleHiddenNavSection = useCallback((section: HideableNavSection) => {
    setHiddenNavSections((prev) => {
      const exists = prev.includes(section);
      const next = exists ? prev.filter((item) => item !== section) : [...prev, section];
      return writeHiddenNavSections(next);
    });
  }, []);

  const handleHideNavSection = useCallback((section: HideableNavSection) => {
    setHiddenNavSections((prev) => {
      if (prev.includes(section)) return prev;
      return writeHiddenNavSections([...prev, section]);
    });
  }, []);

  const handleMovePrimaryNavByStep = useCallback(
    (section: PrimaryNavSection, delta: -1 | 1) => {
      const visIdx = visiblePrimaryNavSections.indexOf(section);
      if (visIdx === -1) return;
      const neighbor = visiblePrimaryNavSections[visIdx + delta];
      if (!neighbor) return;
      const next = [...primaryNavOrder];
      const fromIdx = next.indexOf(section);
      const toIdx = next.indexOf(neighbor);
      if (fromIdx === -1 || toIdx === -1) return;
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return;
      next.splice(toIdx, 0, moved);
      setPrimaryNavOrder(writePrimaryNavOrder(next));
    },
    [primaryNavOrder, visiblePrimaryNavSections]
  );

  const handleCommitPrimaryNavOrder = useCallback(
    (nextVisible: PrimaryNavSection[]) => {
      const visibleSet = new Set(nextVisible);
      let vi = 0;
      const merged = primaryNavOrder.map((sec) => (visibleSet.has(sec) ? nextVisible[vi++]! : sec));
      setPrimaryNavOrder(writePrimaryNavOrder(merged));
    },
    [primaryNavOrder]
  );

  const handleCommitOrbitOrder = useCallback(
    (nextIds: string[]) => {
      const byId = new Map(orbits.map((o) => [o.id, o]));
      const next = nextIds.map((id) => byId.get(id)).filter((o): o is OrbitDef => Boolean(o));
      if (next.length !== orbits.length) return;
      setOrbits(next);
      void window.kapsula.reorderOrbits(next.map((o) => o.id));
    },
    [orbits]
  );

  const handleCommitBoardOrder = useCallback(
    (nextIds: string[]) => {
      const byId = new Map(boards.map((b) => [b.id, b]));
      const next = nextIds.map((id) => byId.get(id)).filter((b): b is FocusBoard => Boolean(b));
      if (next.length !== boards.length) return;
      setBoards(next);
      void window.kapsula.reorderFocusBoards(next.map((b) => b.id));
    },
    [boards]
  );

  const orbitIds = useMemo(() => orbits.map((o) => o.id), [orbits]);
  const boardIds = useMemo(() => boards.map((b) => b.id), [boards]);

  const primaryNavSortable = usePointerSortableList<PrimaryNavSection>({
    ids: visiblePrimaryNavSections,
    onCommit: handleCommitPrimaryNavOrder,
    prefersReducedMotion: Boolean(prefersReduced),
  });

  const orbitSortable = usePointerSortableList<string>({
    ids: orbitIds,
    onCommit: handleCommitOrbitOrder,
    prefersReducedMotion: Boolean(prefersReduced),
  });

  const boardSortable = usePointerSortableList<string>({
    ids: boardIds,
    onCommit: handleCommitBoardOrder,
    prefersReducedMotion: Boolean(prefersReduced),
  });

  const [cardDropTargetId, setCardDropTargetId] = useState<string | null>(null);

  const clearSidebarDragStates = useCallback(() => {
    setCardDropTargetId(null);
  }, []);

  useEffect(() => {
    window.addEventListener('dragend', clearSidebarDragStates);
    return () => window.removeEventListener('dragend', clearSidebarDragStates);
  }, [clearSidebarDragStates]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sidebarElRef = useRef<HTMLElement | null>(null);
  const feedCanvasRef = useRef<HTMLDivElement | null>(null);
  const [feedSentinel, setFeedSentinel] = useState<HTMLDivElement | null>(null);
  const studioCloseHandlerRef = useRef<(() => Promise<void>) | null>(null);
  const navRef = useRef(nav);
  navRef.current = nav;

  const isNoteDocumentOpen = Boolean(
    studioOpen && activeItem && (studioDraftMode || activeItem.dna !== 'secret')
  );
  const isSecretSheetOpen = Boolean(
    studioOpen && activeItem && !studioDraftMode && activeItem.dna === 'secret'
  );

  // Vault-only screen protection: keep Notes/Feed/Tasks/Calendar/Settings screenshot-friendly;
  // engage OS screen capture protection ONLY when Vault/Secrets or Recovery Key are actively on screen.
  const isVaultVisible =
    nav.type === 'secrets' || newSecretOpen || isSecretSheetOpen || recoveryKeyVisible;
  const shouldProtectScreen = Boolean(
    settings.enableScreenProtection !== false && isVaultVisible
  );

  useEffect(() => {
    void window.kapsula.setScreenProtection?.(shouldProtectScreen);
  }, [shouldProtectScreen]);

  useEffect(() => {
    return () => {
      void window.kapsula.setScreenProtection?.(false);
    };
  }, []);

  useLayoutEffect(() => {
    if (sidebarElRef.current) {
      sidebarElRef.current.inert = !sidebarOpen;
    }
  }, [sidebarOpen]);

  useLayoutEffect(() => {
    if (feedCanvasRef.current) {
      feedCanvasRef.current.inert = isNoteDocumentOpen || searchFocused;
    }
  }, [isNoteDocumentOpen, searchFocused]);

  const closeStudioCleanly = useCallback(() => {
    openItemReqRef.current += 1;
    if (studioCloseHandlerRef.current) {
      void studioCloseHandlerRef.current();
    } else {
      setStudioOpen(false);
    }
  }, []);

  const navigateTo = useCallback(
    (nextNav: NavView) => {
      if (studioOpen) {
        closeStudioCleanly();
      } else {
        openItemReqRef.current += 1;
      }
      setFilterDnaQuick((prev) => (prev === 'note' || prev === 'task' ? 'all' : prev));
      setNav(nextNav);
    },
    [studioOpen, closeStudioCleanly]
  );

  const handleRegisterStudioClose = useCallback((fn: (() => Promise<void>) | null) => {
    studioCloseHandlerRef.current = fn;
  }, []);

  const handleStudioItemUpdated = useCallback((updated: VaultItem) => {
    const prevToggled = latestToggledItemRef.current.get(updated.id);
    if (prevToggled && updated.updatedAt >= prevToggled.updatedAt) {
      if (updated.purgedAt || updated.deletedAt) {
        latestToggledItemRef.current.delete(updated.id);
      } else {
        latestToggledItemRef.current.set(updated.id, updated);
      }
    }
    setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    setActiveItem((prev) => (prev && prev.id === updated.id ? updated : prev));
  }, []);

  const handleStudioDraftPersisted = useCallback((created: VaultItem) => {
    setStudioDraftMode(false);
    setActiveItem(created);
  }, []);

  const handleStudioCancelDraft = useCallback(() => {
    openItemReqRef.current += 1;
    setStudioDraftMode(false);
    setStudioOpen(false);
  }, []);

  const handleStudioSelectRelated = useCallback((rel: VaultItem) => {
    openItemReqRef.current += 1;
    setStudioDraftMode(false);
    setActiveItem(rel);
  }, []);

  const handleStudioClose = useCallback(() => {
    openItemReqRef.current += 1;
    setStudioOpen(false);
  }, []);

  useEffect(() => {
    if (settings.viewLayout && settings.viewLayout !== layoutMode) {
      setLayoutMode(settings.viewLayout);
    }
  }, [settings.viewLayout]);

  const [appearanceConfig, setAppearanceConfig] = useState<AppearanceConfig>(() =>
    settings.appearance ? sanitizeAppearanceConfig(settings.appearance) : getSavedAppearance()
  );

  useEffect(() => {
    const effective = hydrateAppearanceFromSettings(settings.appearance, settings.theme);
    setAppearanceConfig(effective);
  }, [settings.appearance, settings.theme]);

  useEffect(() => {
    return subscribeAppearanceChanges(() => {
      setAppearanceConfig(getSavedAppearance());
    });
  }, []);

  // Initial data load (active items + lightweight stats; archive/trash load on demand)
  const refreshAll = useCallback(async () => {
    try {
      const needArchived = navRef.current.type === 'archive' || archivedLoadedRef.current;
      const needTrashed = navRef.current.type === 'trash' || trashedLoadedRef.current;
      const [vaultRows, archivedRows, trashedRows, orbitRows, boardRows, taskRows, calRows, stats] =
        await Promise.all([
          window.kapsula.queryVault({
            includeSecrets: true,
            limit: SERVER_ITEM_PAGE,
          }),
          needArchived
            ? window.kapsula.queryVault({
                archivedOnly: true,
                includeSecrets: true,
                limit: 300,
              })
            : Promise.resolve<VaultItem[] | null>(null),
          needTrashed
            ? window.kapsula.queryVault({
                onlyDeleted: true,
                includeSecrets: true,
                limit: 300,
              })
            : Promise.resolve<VaultItem[] | null>(null),
          window.kapsula.listOrbits(),
          window.kapsula.listFocusBoards(),
          window.kapsula.listTasks(),
          window.kapsula.listCalendarEvents(),
          window.kapsula.getStats().catch(() => null),
        ]);
      setItems(vaultRows.filter((row) => !row.isArchived && !row.deletedAt && !row.purgedAt));
      setHasMoreServerItems(vaultRows.length >= SERVER_ITEM_PAGE);
      if (archivedRows !== null) {
        archivedLoadedRef.current = true;
        setArchivedItems(
          archivedRows.filter((row) => row.isArchived && !row.deletedAt && !row.purgedAt)
        );
      }
      if (trashedRows !== null) {
        trashedLoadedRef.current = true;
        setTrashedItems(trashedRows.filter((row) => Boolean(row.deletedAt) && !row.purgedAt));
      }
      if (stats) {
        setVaultStats({
          archivedCount: stats.archivedCount ?? 0,
          trashedCount: stats.trashedCount ?? 0,
        });
      }
      setOrbits(orbitRows);
      setBoards(boardRows);
      setTasks(applyPendingTaskTogglesToTasks(taskRows));
      setCalendarEvents(calRows);
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    } finally {
      setLoading(false);
    }
  }, [locale]);

  // Lazy-load archive or trash rows only when the user visits those views
  useEffect(() => {
    if (nav.type === 'archive' && !archivedLoadedRef.current) {
      void window.kapsula
        .queryVault({ archivedOnly: true, includeSecrets: true, limit: 300 })
        .then((rows) => {
          archivedLoadedRef.current = true;
          setArchivedItems(rows.filter((r) => r.isArchived && !r.deletedAt && !r.purgedAt));
        })
        .catch(() => {});
    } else if (nav.type === 'trash' && !trashedLoadedRef.current) {
      void window.kapsula
        .queryVault({ onlyDeleted: true, includeSecrets: true, limit: 300 })
        .then((rows) => {
          trashedLoadedRef.current = true;
          setTrashedItems(rows.filter((r) => Boolean(r.deletedAt) && !r.purgedAt));
        })
        .catch(() => {});
    }
  }, [nav.type]);

  useEffect(() => {
    void refreshAll();
    window.kapsula.getSyncStatus().then(setSyncStatus).catch(() => {});
    const unsubSync = window.kapsula.onSyncStatusUpdated(setSyncStatus);
    const unsubBatch = window.kapsula.onVaultBatchSynced(() => {
      void refreshAll();
    });
    return () => {
      unsubSync();
      unsubBatch();
    };
  }, [refreshAll]);

  const handleOpenItem = useCallback((item: VaultItem) => {
    openItemReqRef.current += 1;
    setStudioDraftMode(false);
    setActiveItem(item);
    setStudioOpen(true);
  }, []);

  const handleOpenBlankDraft = useCallback(() => {
    openItemReqRef.current += 1;
    if (nav.type === 'notes' || isInlineNotesMode) {
      setNotesDraftTrigger((n) => n + 1);
      return;
    }
    const defaultOrbit = nav.type === 'orbit' ? nav.orbitId : '';
    const defaultBoard = nav.type === 'board' ? nav.boardId : null;
    setActiveItem(makeBlankDraftItem(defaultOrbit, defaultBoard));
    setStudioDraftMode(true);
    setStudioOpen(true);
  }, [nav, isInlineNotesMode]);

  const handleOpenBlankDraftRef = useRef(handleOpenBlankDraft);
  handleOpenBlankDraftRef.current = handleOpenBlankDraft;
  const applyBatchUpsertedRef = useRef<
    ((items: VaultItem[], opts?: { skipTaskRefresh?: boolean }) => void) | null
  >(null);
  const applyBatchDeletedRef = useRef<
    ((ids: string[], opts?: { skipTaskRefresh?: boolean }) => void) | null
  >(null);

  // Real-time IPC subscriptions
  useEffect(() => {
    const refreshStatsOnly = () => {
      void window.kapsula
        .getStats()
        .then((st) =>
          setVaultStats({
            archivedCount: st.archivedCount ?? 0,
            trashedCount: st.trashedCount ?? 0,
          })
        )
        .catch(() => {});
    };

    const applyBatchUpsertedToState = (
      rawItems: VaultItem[],
      opts?: { skipTaskRefresh?: boolean }
    ) => {
      if (!rawItems || rawItems.length === 0) return;
      const mapped = rawItems.map(applyPendingTaskTogglesToItem);
      const prevById = new Map(itemsRef.current.map((x) => [x.id, x]));
      const purgedIds = new Set<string>();
      const deletedMap = new Map<string, VaultItem>();
      const archivedMap = new Map<string, VaultItem>();
      const activeMap = new Map<string, VaultItem>();
      const mergedById = new Map<string, VaultItem>();

      let shouldRefreshTasks = false;
      let shouldRefreshStats = false;

      for (const item of mapped) {
        mergedById.set(item.id, item);
        const prevItem = prevById.get(item.id);
        if (!opts?.skipTaskRefresh && !shouldRefreshTasks) {
          if (item.purgedAt || item.deletedAt || item.isArchived) {
            shouldRefreshTasks =
              tasksRef.current.some((t) => t.itemId === item.id) ||
              (prevItem
                ? extractTaskLinesSignature(prevItem.body) !== '' ||
                  Boolean(prevItem.mediaMeta?.actionItems?.length)
                : false);
          } else if (!prevItem) {
            shouldRefreshTasks =
              (item.dna !== 'secret' &&
                (extractTaskLinesSignature(item.body) !== '' ||
                  Boolean(item.mediaMeta?.actionItems?.length))) ||
              tasksRef.current.some((t) => t.itemId === item.id);
          } else {
            const taskComparePrev =
              activeItemRef.current?.id === item.id && !activeItemRef.current.isCardProjection
                ? activeItemRef.current
                : prevItem;
            shouldRefreshTasks = haveTaskRelevantFieldsChanged(taskComparePrev, item);
          }
        }

        if (item.purgedAt) {
          purgedIds.add(item.id);
          if (!archivedLoadedRef.current || !trashedLoadedRef.current) {
            shouldRefreshStats = true;
          }
        } else if (item.deletedAt) {
          deletedMap.set(item.id, item);
          if (!trashedLoadedRef.current) shouldRefreshStats = true;
        } else if (item.isArchived) {
          archivedMap.set(item.id, item);
          if (!archivedLoadedRef.current) shouldRefreshStats = true;
        } else {
          activeMap.set(item.id, item);
          if (
            !prevItem &&
            ((!archivedLoadedRef.current && vaultStatsRef.current.archivedCount > 0) ||
              (!trashedLoadedRef.current && vaultStatsRef.current.trashedCount > 0))
          ) {
            shouldRefreshStats = true;
          }
        }

        const prevToggled = latestToggledItemRef.current.get(item.id);
        if (prevToggled && item.updatedAt >= prevToggled.updatedAt) {
          if (item.purgedAt || item.deletedAt) {
            latestToggledItemRef.current.delete(item.id);
          } else {
            latestToggledItemRef.current.set(item.id, item);
          }
        }
      }

      const removeFromActive = new Set<string>([
        ...purgedIds,
        ...deletedMap.keys(),
        ...archivedMap.keys(),
      ]);
      setItems((prev) => {
        const next: VaultItem[] = [];
        const seen = new Set<string>();
        for (const existing of prev) {
          if (removeFromActive.has(existing.id)) continue;
          const up = activeMap.get(existing.id);
          if (up) {
            next.push(up);
            seen.add(existing.id);
          } else {
            next.push(existing);
          }
        }
        const prepended: VaultItem[] = [];
        for (const [id, up] of activeMap.entries()) {
          if (!seen.has(id)) prepended.push(up);
        }
        return prepended.length > 0 ? [...prepended, ...next] : next;
      });

      if (archivedLoadedRef.current) {
        const dropFromArchive = new Set<string>([
          ...purgedIds,
          ...deletedMap.keys(),
          ...activeMap.keys(),
        ]);
        setArchivedItems((prev) => {
          const filtered = prev.filter(
            (x) => !dropFromArchive.has(x.id) && !archivedMap.has(x.id)
          );
          const added = Array.from(archivedMap.values());
          return added.length > 0 ? [...added, ...filtered] : filtered;
        });
      }

      if (trashedLoadedRef.current) {
        const dropFromTrash = new Set<string>([
          ...purgedIds,
          ...archivedMap.keys(),
          ...activeMap.keys(),
        ]);
        setTrashedItems((prev) => {
          const filtered = prev.filter(
            (x) => !dropFromTrash.has(x.id) && !deletedMap.has(x.id)
          );
          const added = Array.from(deletedMap.values());
          return added.length > 0 ? [...added, ...filtered] : filtered;
        });
      }

      if (shouldRefreshStats) {
        refreshStatsOnly();
      }

      setActiveItem((prev) => {
        if (!prev) return prev;
        const incoming = mergedById.get(prev.id);
        return incoming ? mergeVaultItemPreservingFull(prev, incoming) : prev;
      });
      setQuickLookItem((prev) => {
        if (!prev) return prev;
        const incoming = mergedById.get(prev.id);
        return incoming ? mergeVaultItemPreservingFull(prev, incoming) : prev;
      });
      setLightboxItem((prev) => {
        if (!prev) return prev;
        const incoming = mergedById.get(prev.id);
        return incoming ? mergeVaultItemPreservingFull(prev, incoming) : prev;
      });

      if (!opts?.skipTaskRefresh && shouldRefreshTasks) {
        void window.kapsula
          .listTasks()
          .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
          .catch(() => {});
      }
    };

    const applyBatchDeletedToState = (
      ids: string[],
      opts?: { skipTaskRefresh?: boolean }
    ) => {
      if (!ids || ids.length === 0) return;
      const idSet = new Set(ids);
      for (const id of idSet) {
        latestToggledItemRef.current.delete(id);
      }
      setItems((prev) => prev.filter((x) => !idSet.has(x.id)));
      setArchivedItems((prev) => prev.filter((x) => !idSet.has(x.id)));
      setTrashedItems((prev) => prev.filter((x) => !idSet.has(x.id)));
      setSelectedIds((prev) => prev.filter((x) => !idSet.has(x)));
      if (activeItemRef.current && idSet.has(activeItemRef.current.id)) {
        openItemReqRef.current += 1;
        setStudioOpen(false);
        setActiveItem(null);
      }
      setActiveItem((prev) => (prev && idSet.has(prev.id) ? null : prev));
      setQuickLookItem((prev) => (prev && idSet.has(prev.id) ? null : prev));
      setLightboxItem((prev) => (prev && idSet.has(prev.id) ? null : prev));

      if (trashedLoadedRef.current || navRef.current.type === 'trash') {
        void window.kapsula
          .queryVault({ onlyDeleted: true, includeSecrets: true, limit: 300 })
          .then((rows) => {
            trashedLoadedRef.current = true;
            setTrashedItems(rows.filter((r) => Boolean(r.deletedAt) && !r.purgedAt));
          })
          .catch(() => {});
      }
      if (archivedLoadedRef.current || navRef.current.type === 'archive') {
        void window.kapsula
          .queryVault({ archivedOnly: true, includeSecrets: true, limit: 300 })
          .then((rows) => {
            archivedLoadedRef.current = true;
            setArchivedItems(rows.filter((r) => r.isArchived && !r.deletedAt && !r.purgedAt));
          })
          .catch(() => {});
      }
      if (!trashedLoadedRef.current || !archivedLoadedRef.current) {
        refreshStatsOnly();
      }
      if (!opts?.skipTaskRefresh) {
        setTasks((prev) => prev.filter((t) => !idSet.has(t.itemId)));
      }
    };

    applyBatchUpsertedRef.current = applyBatchUpsertedToState;
    applyBatchDeletedRef.current = applyBatchDeletedToState;

    const unsubUpsert = window.kapsula.onVaultItemUpserted((rawItem) => {
      applyBatchUpsertedToState([rawItem]);
    });

    const unsubBatchUpsert = window.kapsula.onVaultItemsBatchUpserted((rawItems) => {
      applyBatchUpsertedToState(rawItems);
    });

    const unsubDelete = window.kapsula.onVaultItemDeleted((id) => {
      applyBatchDeletedToState([id]);
    });

    const unsubBatchDelete = window.kapsula.onVaultItemsBatchDeleted((ids) => {
      applyBatchDeletedToState(ids);
    });

    const unsubOrbits = window.kapsula.onOrbitsChanged(() => {
      void window.kapsula.listOrbits().then(setOrbits).catch(() => {});
    });

    const unsubBoards = window.kapsula.onBoardsChanged(() => {
      void window.kapsula.listFocusBoards().then(setBoards).catch(() => {});
    });

    const unsubCal = window.kapsula.onCalendarChanged(() => {
      void window.kapsula.listCalendarEvents().then(setCalendarEvents).catch(() => {});
      void window.kapsula
        .listTasks()
        .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
        .catch(() => {});
    });

    const unsubFocus = window.kapsula.onFocusItem(async (itemId) => {
      const reqId = ++openItemReqRef.current;
      try {
        const found = await window.kapsula.getVaultItem(itemId, { includeDeleted: true });
        if (openItemReqRef.current !== reqId || !found) return;
        setStudioDraftMode(false);
        setActiveItem(found);
        setStudioOpen(true);
      } catch {
        // ignore
      }
    });

    const unsubNewNote = window.kapsula.onVaultNewNote(() => {
      handleOpenBlankDraftRef.current();
    });

    const unsubOpenCalendar = window.kapsula.onOpenCalendar(() => {
      openItemReqRef.current += 1;
      setStudioOpen(false);
      setNav({ type: 'calendar' });
    });

    const unsubFullScreen = window.kapsula.onWindowFullScreenChanged((fsState) => {
      setIsFullScreen(fsState);
    });
    void window.kapsula.isWindowFullScreen?.().then((fsState) => {
      setIsFullScreen(Boolean(fsState));
    }).catch(() => {});

    const unsubOpenSettings = window.kapsula.onOpenSettings(() => {
      setSettingsOpen(true);
    });

    const unsubFocusSearch = window.kapsula.onFocusSearch(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });

    const unsubUpdater = window.kapsula.onUpdaterStateChanged?.((nextState) => {
      setUpdaterState(nextState);
    });
    void window.kapsula.getUpdaterState?.().then(setUpdaterState).catch(() => {});

    return () => {
      unsubUpsert();
      unsubBatchUpsert();
      unsubDelete();
      unsubBatchDelete();
      unsubOrbits();
      unsubBoards();
      unsubCal();
      unsubFocus();
      unsubNewNote();
      unsubOpenCalendar();
      unsubFullScreen();
      unsubOpenSettings();
      unsubFocusSearch();
      unsubUpdater?.();
    };
  }, []);

  const keyDownStateRef = useRef({
    handleOpenBlankDraft,
    lightboxItem,
    quickLookItem,
    studioOpen,
    assistantOpen,
    settingsOpen,
    newSecretOpen,
    triageOpen,
    synthesizeOpen,
    sectionEditor,
    closeStudioCleanly,
    selectedIds,
    items,
  });
  keyDownStateRef.current = {
    handleOpenBlankDraft,
    lightboxItem,
    quickLookItem,
    studioOpen,
    assistantOpen,
    settingsOpen,
    newSecretOpen,
    triageOpen,
    synthesizeOpen,
    sectionEditor,
    closeStudioCleanly,
    selectedIds,
    items,
  };

  // Keyboard shortcuts — single stable listener reading live refs (avoids re-binding on every item/selection update)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = keyDownStateRef.current;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.code === 'KeyF' || e.key.toLowerCase() === 'f')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (mod && (e.code === 'KeyN' || e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        s.handleOpenBlankDraft();
      } else if (e.key === ' ' && !mod && !e.altKey && !e.shiftKey) {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable ||
            (typeof target.closest === 'function' && target.closest('[contenteditable="true"]')));
        if (
          !isTyping &&
          !s.studioOpen &&
          !s.lightboxItem &&
          !s.quickLookItem &&
          !s.settingsOpen &&
          !s.newSecretOpen &&
          !s.triageOpen &&
          !s.synthesizeOpen &&
          !s.sectionEditor
        ) {
          const candidate =
            hoveredItemRef.current ??
            (s.selectedIds.length === 1 ? s.items.find((x) => x.id === s.selectedIds[0]) ?? null : null);
          if (candidate && candidate.dna !== 'secret') {
            e.preventDefault();
            setQuickLookItem(candidate);
          }
        }
      } else if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (s.quickLookItem) {
          setQuickLookItem(null);
          return;
        }
        if (s.lightboxItem) {
          setLightboxItem(null);
          return;
        }
        if (s.studioOpen) {
          s.closeStudioCleanly();
          return;
        }
        if (
          s.assistantOpen &&
          !s.settingsOpen &&
          !s.newSecretOpen &&
          !s.triageOpen &&
          !s.synthesizeOpen &&
          !s.sectionEditor
        ) {
          setAssistantOpen(false);
          return;
        }
        if (s.selectedIds.length > 0) {
          setSelectedIds([]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounced bilingual backend search
  useEffect(() => {
    const q = searchQuery.trim();
    const reqId = ++serverSearchReqIdRef.current;
    if (!q) {
      setServerSearchIds(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await window.kapsula.queryVault({
          search: q,
          includeSecrets: true,
          limit: 2000,
        });
        if (!cancelled && reqId === serverSearchReqIdRef.current) {
          setServerSearchIds(res.map((r) => r.id));
        }
      } catch {
        if (!cancelled && reqId === serverSearchReqIdRef.current) {
          setServerSearchIds(null);
        }
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Vault-wide frequency-sorted tags for smart tag autocomplete
  const allVaultTags = useMemo(() => {
    const freq = new Map<string, number>();
    for (const list of [items, archivedItems]) {
      for (const entry of list) {
        for (const raw of entry.tags || []) {
          const clean = raw.trim().toLowerCase();
          if (clean) freq.set(clean, (freq.get(clean) ?? 0) + 1);
        }
      }
    }
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
      .map(([tag]) => tag);
  }, [items, archivedItems]);

  // Sidebar live counts
  const orbitMap = useMemo(() => {
    const map = new Map<string, OrbitDef>();
    for (const o of orbits) map.set(o.id, o);
    return map;
  }, [orbits]);

  const boardMap = useMemo(() => {
    const map = new Map<string, FocusBoard>();
    for (const b of boards) map.set(b.id, b);
    return map;
  }, [boards]);

  const sectionAccentEnabled = appearanceConfig.sectionAccentEnabled !== false;

  const activeScopedAccent = useMemo(() => {
    if (!sectionAccentEnabled) return null;
    let hex: string | null = null;
    if (nav.type === 'orbit') {
      hex = orbitMap.get(nav.orbitId)?.color ?? null;
    } else if (nav.type === 'board') {
      const board = boardMap.get(nav.boardId);
      hex = board ? board.color || SECTION_COLOR_PALETTE[2]! : null;
    }
    if (!hex) return null;
    return computeScopedAccentTokens(settings.theme, hex, appearanceConfig);
  }, [sectionAccentEnabled, nav, orbitMap, boardMap, settings.theme, appearanceConfig]);

  const workspaceAccentStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!activeScopedAccent) return undefined;
    return activeScopedAccent.cssVars as React.CSSProperties;
  }, [activeScopedAccent]);

  // Use the original pigment, not the contrast-corrected swatch: a neutral
  // section must stay graphite instead of picking up the fallback accent hue.
  const atmosphere = useMemo(() => {
    const pigment = sectionAccentEnabled && (nav.type === 'orbit'
      ? orbitMap.get(nav.orbitId)?.color
      : nav.type === 'board' ? boardMap.get(nav.boardId)?.color : null);
    if (!pigment || !/^#[0-9a-f]{6}$/i.test(pigment)) return undefined;
    const rgb = [1, 3, 5].map((i) => parseInt(pigment.slice(i, i + 2), 16));
    return { '--section-light': Math.max(...rgb) - Math.min(...rgb) < 18 ? '#9095a2' : pigment } as React.CSSProperties;
  }, [nav, orbitMap, boardMap, sectionAccentEnabled]);

  const counts = useMemo(() => {
    const orbitCounts: Record<string, number> = {};
    const boardCounts: Record<string, number> = {};
    let flowTotal = 0;
    let notesCount = 0;
    let mediaCount = 0;
    let secretCount = 0;
    let unsortedCount = 0;

    for (const item of items) {
      if (item.dna === 'secret') {
        secretCount += 1;
        continue;
      }
      flowTotal += 1;
      if (item.orbit) {
        orbitCounts[item.orbit] = (orbitCounts[item.orbit] ?? 0) + 1;
      } else {
        unsortedCount += 1;
      }
      if (item.focusBoardId) {
        boardCounts[item.focusBoardId] = (boardCounts[item.focusBoardId] ?? 0) + 1;
      }
      if (isDedicatedNote(item)) {
        notesCount += 1;
      }
      if (isMediaItem(item)) {
        mediaCount += 1;
      }
    }

    const openTasksCount = tasks.filter((taskEntry) => !taskEntry.done).length;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const startMs = todayStart.getTime();

    const linkedIdsInEvents = new Set(
      calendarEvents.map((ev) => ev.linkedItemId).filter((id): id is string => Boolean(id)),
    );
    const itemsById = new Map(items.map((i) => [i.id, i]));
    const taskItemIds = new Set(tasks.map((tk) => tk.itemId));
    const openScheduledTasksCount = tasks.filter((tk) => {
      if (tk.done) return false;
      const parent = itemsById.get(tk.itemId);
      const effectiveDue = tk.dueAt ?? parent?.remindAt ?? null;
      return effectiveDue !== null && effectiveDue >= startMs && !linkedIdsInEvents.has(tk.itemId);
    }).length;
    const openStandaloneRemindersCount = items.filter(
      (i) =>
        i.remindAt !== null &&
        !i.remindedAt &&
        i.remindAt >= startMs &&
        !linkedIdsInEvents.has(i.id) &&
        !taskItemIds.has(i.id),
    ).length;
    const todayCalendarCount =
      calendarEvents.filter(
        (ev) => !ev.isDone && (ev.endAt >= startMs || ev.startAt >= startMs),
      ).length +
      openScheduledTasksCount +
      openStandaloneRemindersCount;

    return {
      total: flowTotal,
      notes: notesCount,
      media: mediaCount,
      secrets: secretCount,
      unsorted: unsortedCount,
      openTasks: openTasksCount,
      todayCalendar: todayCalendarCount,
      archived: archivedLoadedRef.current
        ? archivedItems.filter((i) => i.dna !== 'secret').length
        : vaultStats.archivedCount,
      trashed: trashedLoadedRef.current ? trashedItems.length : vaultStats.trashedCount,
      orbits: orbitCounts,
      boards: boardCounts,
    };
  }, [items, archivedItems, trashedItems.length, vaultStats.archivedCount, vaultStats.trashedCount, tasks, calendarEvents]);

  const inlineNotesItems = useMemo(() => {
    if (nav.type === 'orbit') {
      return items.filter((it) => it.dna !== 'secret' && it.orbit === nav.orbitId);
    }
    if (nav.type === 'board') {
      return items.filter((it) => it.dna !== 'secret' && it.focusBoardId === nav.boardId);
    }
    return items.filter((it) => it.dna !== 'secret');
  }, [items, nav]);

  const scopedDedicatedNotesCount = useMemo(
    () => inlineNotesItems.filter(isDedicatedNote).length,
    [inlineNotesItems]
  );

  const scopedMutedCount = useMemo(
    () => inlineNotesItems.filter((it) => Boolean(it.isMuted)).length,
    [inlineNotesItems]
  );

  const scopedTasks = useMemo(() => {
    if (nav.type === 'orbit') {
      return tasks.filter((tk) => tk.orbit === nav.orbitId);
    }
    if (nav.type === 'board') {
      return tasks.filter((tk) => tk.focusBoardId === nav.boardId);
    }
    return tasks;
  }, [tasks, nav]);

  const scopedOpenTasksCount = useMemo(
    () => scopedTasks.filter((tk) => !tk.done).length,
    [scopedTasks]
  );

  // Filtered & sorted items
  const visibleItems = useMemo(() => {
    const base =
      nav.type === 'archive'
        ? archivedItems
        : nav.type === 'trash'
          ? trashedItems
          : items;
    const q = searchQuery.trim();
    const serverSet = serverSearchIds ? new Set(serverSearchIds) : null;
    const scoreMap = q ? new Map<string, number>() : null;
    const orbitNameMap = q ? new Map(orbits.map((o) => [o.id, o.name])) : null;
    const boardNameMap = q ? new Map(boards.map((b) => [b.id, b.name])) : null;

    const structuralCandidates = base.filter((item) => {
      if (nav.type === 'flow') {
        if (item.dna === 'secret') return false;
      } else if (nav.type === 'notes') {
        if (!isDedicatedNote(item)) return false;
      } else if (nav.type === 'media') {
        if (!isMediaItem(item)) return false;
      } else if (nav.type === 'secrets') {
        if (item.dna !== 'secret') return false;
        if (secretKindFilter !== 'all' && item.secretMeta?.kind !== secretKindFilter) {
          return false;
        }
      } else if (nav.type === 'orbit') {
        if (item.dna === 'secret' || item.orbit !== nav.orbitId) return false;
      } else if (nav.type === 'board') {
        if (item.dna === 'secret' || item.focusBoardId !== nav.boardId) return false;
      } else if (nav.type === 'archive') {
        if (item.dna === 'secret') return false;
      }

      if (filterMediaOnly) {
        if (!isMediaItem(item)) return false;
      }
      if (filterPinnedOnly && !item.isPinned) {
        return false;
      }
      if (filterUnsortedOnly && item.orbit) {
        return false;
      }
      if (showFeedToolbar) {
        if (filterMuteMode === 'active' && item.isMuted) {
          return false;
        }
        if (filterMuteMode === 'muted' && !item.isMuted) {
          return false;
        }
      }
      if (filterDnaQuick === 'link' && item.dna !== 'link') {
        return false;
      }
      if (filterDnaQuick === 'note' && !isDedicatedNote(item)) {
        return false;
      }
      if (filterDnaQuick === 'voice' && item.dna !== 'voice') {
        return false;
      }

      return true;
    });

    let filtered: VaultItem[];
    if (!q) {
      filtered = structuralCandidates;
    } else {
      filtered = [];
      const remaining: Array<{
        item: VaultItem;
        fields: Parameters<typeof scoreBilingualFields>[0];
        serverHit: boolean;
      }> = [];

      const compiledQuery = compileBilingualSearchQuery(q);
      const nowMs = Date.now();

      for (const item of structuralCandidates) {
        const fields = {
          title: item.title,
          tags: item.tags,
          orbitName: item.orbit ? orbitNameMap?.get(item.orbit) : undefined,
          boardName: item.focusBoardId ? boardNameMap?.get(item.focusBoardId) : undefined,
          domain: item.domain,
          dnaLabel: getDnaHumanLabel(item, locale),
          summary: item.summary,
          body: item.body,
          ocrText: item.ocrText,
          url: item.url,
          extra: [
            item.secretMeta?.service,
            item.secretMeta?.loginHint,
            item.secretMeta?.cardBrand,
            item.mediaMeta?.transcript,
            item.isMuted ? 'muted' : '',
            item.isPinned ? 'pinned' : '',
          ]
            .filter(Boolean)
            .join(' '),
          isPinned: item.isPinned,
          updatedAt: item.contentUpdatedAt || item.createdAt,
        };
        const serverHit = Boolean(serverSet && serverSet.has(item.id));
        const localScore = scoreBilingualFieldsCompiled(fields, compiledQuery, {
          allowFuzzy: false,
          nowMs,
        });
        if (localScore > 0) {
          scoreMap?.set(item.id, localScore + (serverHit ? 24 : 0));
          filtered.push(item);
        } else {
          remaining.push({ item, fields, serverHit });
        }
      }

      if (filtered.length < 8 && remaining.length > 0) {
        for (const cand of remaining) {
          const fuzzyScore = scoreBilingualFieldsCompiled(cand.fields, compiledQuery, {
            allowFuzzy: true,
            nowMs,
          });
          const totalScore = fuzzyScore > 0 ? fuzzyScore + (cand.serverHit ? 24 : 0) : cand.serverHit ? 24 : 0;
          if (totalScore > 0) {
            scoreMap?.set(cand.item.id, totalScore);
            filtered.push(cand.item);
          }
        }
      } else {
        for (const cand of remaining) {
          if (cand.serverHit) {
            scoreMap?.set(cand.item.id, 24);
            filtered.push(cand.item);
          }
        }
      }
    }

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (scoreMap) {
        const diff = (scoreMap.get(b.id) ?? 0) - (scoreMap.get(a.id) ?? 0);
        if (Math.abs(diff) >= 1) return diff;
      }
      if (sortOrder === 'flow') {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return getChronologyTime(b) - getChronologyTime(a);
      }
      if (sortOrder === 'created_desc') {
        return b.createdAt - a.createdAt;
      }
      if (sortOrder === 'created_asc') {
        return a.createdAt - b.createdAt;
      }
      if (sortOrder === 'updated_desc') {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return (b.contentUpdatedAt || b.updatedAt) - (a.contentUpdatedAt || a.updatedAt);
      }
      if (sortOrder === 'title_asc') {
        return (a.title || '').localeCompare(b.title || '', dateLocale);
      }
      if (sortOrder === 'media_first') {
        const am = a.dna === 'shot' || a.mediaPath ? 1 : 0;
        const bm = b.dna === 'shot' || b.mediaPath ? 1 : 0;
        if (am !== bm) return bm - am;
        return getChronologyTime(b) - getChronologyTime(a);
      }
      return 0;
    });

    return sorted;
  }, [
    nav,
    items,
    archivedItems,
    trashedItems,
    searchQuery,
    serverSearchIds,
    filterMediaOnly,
    filterPinnedOnly,
    filterUnsortedOnly,
    filterMuteMode,
    showFeedToolbar,
    filterDnaQuick,
    secretKindFilter,
    sortOrder,
    dateLocale,
    orbits,
    boards,
    locale,
  ]);

  const activeNavTitle = useMemo(() => {
    switch (nav.type) {
      case 'flow':
        return t('nav.allItems');
      case 'notes':
        return t('nav.notes');
      case 'media':
        return t('nav.media');
      case 'tasks':
        return t('nav.tasks');
      case 'calendar':
        return t('nav.calendar');
      case 'secrets':
        return t('nav.vault');
      case 'archive':
        return t('nav.archive');
      case 'trash':
        return t('nav.trash');
      case 'orbit':
        return orbitMap.get(nav.orbitId)?.name ?? t('nav.sectionFallback');
      case 'board':
        return boards.find((b) => b.id === nav.boardId)?.name ?? t('nav.boardFallback');
    }
  }, [nav, orbitMap, boards, t]);

  const vaultLocked = Boolean(settings.hasMasterPin && !settings.vaultUnlocked);
  const rawWipeSeconds = settings.clipboardAutoWipeSeconds ?? 30;
  const wipeSeconds = rawWipeSeconds === 0 ? 0 : Math.max(5, rawWipeSeconds);
  const soundEnabled = settings.soundTickEnabled;

  const selectableVisibleIds = useMemo(
    () => visibleItems.filter((i) => i.dna !== 'secret').map((i) => i.id),
    [visibleItems],
  );
  const selectableVisibleIdsRef = useRef(selectableVisibleIds);
  selectableVisibleIdsRef.current = selectableVisibleIds;

  useEffect(() => {
    const allowed = new Set(selectableVisibleIds);
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => allowed.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectableVisibleIds]);

  const renderedItems = useMemo(
    () => visibleItems.slice(0, feedVisibleCount),
    [visibleItems, feedVisibleCount],
  );

  useEffect(() => {
    setFeedVisibleCount(FEED_PAGE_SIZE);
  }, [
    nav,
    searchQuery,
    filterMediaOnly,
    filterPinnedOnly,
    filterUnsortedOnly,
    filterMuteMode,
    showFeedToolbar,
    filterDnaQuick,
    secretKindFilter,
    sortOrder,
    effectiveLayoutMode,
  ]);

  const loadMoreServerItems = useCallback(async () => {
    if (loadingMoreServerRef.current || !hasMoreServerItems) return;
    loadingMoreServerRef.current = true;
    try {
      const more = await window.kapsula.queryVault({
        includeSecrets: true,
        limit: 1000,
        offset: itemsRef.current.length,
      });
      if (more.length < 1000) {
        setHasMoreServerItems(false);
      }
      if (more.length > 0) {
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const extra = more.filter(
            (row) => !seen.has(row.id) && !row.isArchived && !row.deletedAt && !row.purgedAt
          );
          return extra.length > 0 ? [...prev, ...extra] : prev;
        });
        setFeedVisibleCount((prev) => prev + FEED_PAGE_SIZE);
      }
    } catch {
      // ignore transient pagination fetch errors
    } finally {
      loadingMoreServerRef.current = false;
    }
  }, [hasMoreServerItems]);

  const enableAutoAnimate = renderedItems.length <= 60 && !prefersReduced;
  useLayoutEffect(() => {
    enableFeedListAnim(enableAutoAnimate);
  }, [enableAutoAnimate, enableFeedListAnim]);

  const showFeedPaginationSentinel =
    feedVisibleCount < visibleItems.length ||
    (hasMoreServerItems && nav.type !== 'archive' && nav.type !== 'trash');

  useEffect(() => {
    if (!showFeedPaginationSentinel) return;
    const el = feedSentinel;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (feedVisibleCount < visibleItems.length) {
          setFeedVisibleCount((prev) => Math.min(visibleItems.length, prev + FEED_PAGE_SIZE));
        } else if (hasMoreServerItems && nav.type !== 'archive' && nav.type !== 'trash') {
          void loadMoreServerItems();
        }
      },
      { rootMargin: '400px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [feedSentinel, showFeedPaginationSentinel, feedVisibleCount, visibleItems.length, hasMoreServerItems, nav.type, loadMoreServerItems]);

  // Handlers
  const handleToggleTheme = async () => {
    const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
    const applyDomTheme = () => {
      document.documentElement.setAttribute('data-theme', nextTheme);
      hydrateAppearanceFromSettings(settings.appearance, nextTheme);
      onSettingsUpdated({ ...settings, theme: nextTheme });
    };

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    if (typeof doc.startViewTransition === 'function') {
      document.documentElement.classList.add('k-theme-switching');
      try {
        const vt = doc.startViewTransition(applyDomTheme);
        void vt.finished.finally(() => {
          document.documentElement.classList.remove('k-theme-switching');
        });
      } catch {
        document.documentElement.classList.remove('k-theme-switching');
        applyDomTheme();
      }
    } else {
      applyDomTheme();
    }

    try {
      const updated = await window.kapsula.updateSettings({ theme: nextTheme });
      onSettingsUpdated(updated);
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleLayoutChange = (next: ViewLayoutMode) => {
    if (nav.type === 'board') {
      setBoardViewOverride(next);
      return;
    }
    setLayoutMode(next);
    void window.kapsula
      .updateSettings({ viewLayout: next })
      .then(onSettingsUpdated)
      .catch(() => {});
  };

  const handleOpenItemById = useCallback(
    async (itemId: string) => {
      const existing = itemsRef.current.find((i) => i.id === itemId);
      if (existing) {
        handleOpenItem(existing);
        return;
      }
      const reqId = ++openItemReqRef.current;
      try {
        const found = await window.kapsula.getVaultItem(itemId, { includeDeleted: true });
        if (openItemReqRef.current !== reqId || !found) return;
        setStudioDraftMode(false);
        setActiveItem(found);
        setStudioOpen(true);
      } catch {
        // ignore
      }
    },
    [handleOpenItem],
  );

  const handleToggleSelect = useCallback((item: VaultItem, shiftKey: boolean) => {
    if (item.dna === 'secret') return;
    setSelectedIds((prev) => {
      if (shiftKey && lastSelectedIdRef.current) {
        const ids = selectableVisibleIdsRef.current;
        const from = ids.indexOf(lastSelectedIdRef.current);
        const to = ids.indexOf(item.id);
        if (from !== -1 && to !== -1) {
          const [start, end] = from < to ? [from, to] : [to, from];
          const merged = new Set(prev);
          for (const rid of ids.slice(start, end + 1)) merged.add(rid);
          return Array.from(merged);
        }
      }
      lastSelectedIdRef.current = item.id;
      return prev.includes(item.id)
        ? prev.filter((id) => id !== item.id)
        : [...prev, item.id];
    });
  }, []);

  const handleRestoreItem = useCallback(
    async (id: string) => {
      try {
        const restored = await window.kapsula.restoreItem(id);
        if (!restored) {
          toast.error(t('workspace.toast.restoreFailed'));
          void refreshAll();
          return;
        }
        setTrashedItems((prev) => prev.filter((x) => x.id !== id));
        toast.success(t('workspace.toast.restored'));
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [locale, t, refreshAll]
  );

  const handleDeleteItem = useCallback(
    async (id: string) => {
      try {
        const ok = await window.kapsula.deleteItem(id);
        if (!ok) {
          toast.error(t('workspace.toast.trashFailed'));
          void refreshAll();
          return;
        }
        toast(t('workspace.toast.movedToTrash'), {
          action: {
            label: t('common.undo'),
            onClick: () => {
              void handleRestoreItem(id);
            },
          },
        });
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [locale, t, refreshAll, handleRestoreItem]
  );

  const handleUnarchiveItem = async (id: string) => {
    try {
      const updated = await window.kapsula.updateItem(id, { isArchived: false });
      if (updated) {
        setArchivedItems((prev) => prev.filter((x) => x.id !== id));
        toast.success(t('workspace.toast.unarchived'));
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handlePurgeItem = async (id: string) => {
    setTrashActionBusy(true);
    try {
      const ok = await window.kapsula.purgeItem(id);
      if (!ok) {
        toast.error(t('workspace.toast.purgeFailed'));
        void refreshAll();
        return;
      }
      setTrashedItems((prev) => prev.filter((x) => x.id !== id));
      setConfirmPurgeItem(null);
      toast.success(t('workspace.toast.purged'));
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    } finally {
      setTrashActionBusy(false);
    }
  };

  const handleEmptyTrash = async () => {
    setTrashActionBusy(true);
    try {
      const res = await window.kapsula.emptyTrash();
      setTrashedItems([]);
      setConfirmEmptyTrashOpen(false);
      toast.success(
        res.purgedCount > 0
          ? t('workspace.toast.trashEmptied', { count: res.purgedCount })
          : t('workspace.toast.trashAlreadyEmpty')
      );
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    } finally {
      setTrashActionBusy(false);
    }
  };

  const handleTogglePin = useCallback(
    async (item: VaultItem) => {
      try {
        await window.kapsula.updateItem(item.id, { isPinned: !item.isPinned });
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [locale]
  );

  const handleToggleMute = useCallback(
    async (item: VaultItem) => {
      const nextMuted = !item.isMuted;
      try {
        const updated = await window.kapsula.updateItem(item.id, { isMuted: nextMuted });
        if (updated) {
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
          setActiveItem((prev) => (prev && prev.id === updated.id ? updated : prev));
        }
        playTactileTick(soundEnabled, 'soft');
        toast(t(nextMuted ? 'workspace.toast.mutedSingle' : 'workspace.toast.unmutedSingle'));
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [soundEnabled, t, locale]
  );

  const handleMoveToOrbit = useCallback(
    async (itemId: string, orbitId: string) => {
      try {
        const updated = await window.kapsula.updateItem(itemId, { orbit: orbitId });
        if (updated) {
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        }
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [locale]
  );

  const handleMoveToBoard = useCallback(
    async (itemId: string, boardId: string | null) => {
      try {
        const updated = await window.kapsula.updateItem(itemId, { focusBoardId: boardId });
        if (updated) {
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        }
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [locale]
  );

  useEffect(() => {
    if (latestToggledItemRef.current.size === 0) return;
    const itemById = new Map(items.map((it) => [it.id, it]));
    for (const [id, toggled] of latestToggledItemRef.current.entries()) {
      if (toggleNotesHubQueueRef.current.has(id)) continue;
      const inState = itemById.get(id);
      if (inState && inState.updatedAt >= toggled.updatedAt) {
        latestToggledItemRef.current.delete(id);
      }
    }
  }, [items]);

  const handleToggleNotesHub = useCallback(
    (target: VaultItem, inNotesHub: boolean) => {
      const itemId = target.id;
      const seq = (toggleNotesHubSeqRef.current.get(itemId) ?? 0) + 1;
      toggleNotesHubSeqRef.current.set(itemId, seq);

      const prev = toggleNotesHubQueueRef.current.get(itemId) ?? Promise.resolve();
      const chained = prev
        .catch(() => {})
        .then(async () => {
          if (toggleNotesHubSeqRef.current.get(itemId) !== seq) return;
          const fromItems = itemsRef.current.find((it) => it.id === itemId);
          const fromToggled = latestToggledItemRef.current.get(itemId);
          const latestLocal =
            fromToggled && (!fromItems || fromToggled.updatedAt >= fromItems.updatedAt)
              ? fromToggled
              : fromItems ?? target;
          const resolved = latestLocal;
          if (toggleNotesHubSeqRef.current.get(itemId) !== seq) return;
          if (Boolean(resolved.mediaMeta?.inNotesHub) === inNotesHub) return;

          const updated = await window.kapsula.updateItem(resolved.id, {
            mediaMeta: { ...(resolved.mediaMeta ?? {}), inNotesHub },
          });
          if (updated) {
            latestToggledItemRef.current.set(updated.id, updated);
            itemsRef.current = itemsRef.current.map((it) => (it.id === updated.id ? updated : it));
            setItems((prevItems) =>
              prevItems.map((it) => (it.id === updated.id ? updated : it))
            );
            setActiveItem((prevActive) =>
              prevActive && prevActive.id === updated.id ? updated : prevActive
            );
          }
          toast.success(
            t(inNotesHub ? 'notes.hub.addedToNotesToast' : 'notes.hub.removedFromNotesToast')
          );
        })
        .catch((err) => {
          if (toggleNotesHubSeqRef.current.get(itemId) === seq) {
            toast.error(friendlyErrorMessage(err, undefined, locale));
          }
        })
        .finally(() => {
          if (toggleNotesHubQueueRef.current.get(itemId) === chained) {
            toggleNotesHubQueueRef.current.delete(itemId);
          }
        });

      toggleNotesHubQueueRef.current.set(itemId, chained);
      return chained;
    },
    [locale, t]
  );

  const handleDropItemOnNotes = useCallback(
    async (itemId: string) => {
      const preDropSeq = toggleNotesHubSeqRef.current.get(itemId) ?? 0;
      const fromItems = itemsRef.current.find((it) => it.id === itemId);
      const fromToggled = latestToggledItemRef.current.get(itemId);
      let target =
        fromToggled && (!fromItems || fromToggled.updatedAt >= fromItems.updatedAt)
          ? fromToggled
          : fromItems;
      if (!target) {
        try {
          target = (await window.kapsula.getVaultItem(itemId)) ?? undefined;
        } catch {
          target = undefined;
        }
        if ((toggleNotesHubSeqRef.current.get(itemId) ?? 0) !== preDropSeq) return;
      }
      if (!target || target.deletedAt) return;
      if (target.dna !== 'note' && target.dna !== 'snippet') return;
      await handleToggleNotesHub(target, true);
    },
    [handleToggleNotesHub]
  );

  const handleDuplicateItem = useCallback(
    async (itemId: string) => {
      try {
        const dup = await window.kapsula.duplicateItem(itemId);
        if (dup) toast.success(t('workspace.toast.duplicated'));
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [t, locale]
  );

  const handleExportMarkdown = useCallback(
    async (itemId: string) => {
      try {
        const res = await window.kapsula.exportMarkdown(itemId);
        if (res.saved) {
          toast.success(t('workspace.toast.exportedMd'));
        }
      } catch (err) {
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [t, locale]
  );

  const handleNotesItemUpdated = useCallback((updated: VaultItem) => {
    const prevToggled = latestToggledItemRef.current.get(updated.id);
    if (prevToggled && updated.updatedAt >= prevToggled.updatedAt) {
      if (updated.purgedAt || updated.deletedAt) {
        latestToggledItemRef.current.delete(updated.id);
      } else {
        latestToggledItemRef.current.set(updated.id, updated);
      }
    }
    setItems((prev) =>
      prev.some((it) => it.id === updated.id)
        ? prev.map((it) => (it.id === updated.id ? updated : it))
        : !updated.deletedAt && !updated.isArchived && !updated.purgedAt
          ? [updated, ...prev]
          : prev
    );
  }, []);

  const handleNotesDraftPersisted = useCallback((created: VaultItem) => {
    setItems((prev) =>
      prev.some((it) => it.id === created.id)
        ? prev.map((it) => (it.id === created.id ? created : it))
        : [created, ...prev]
    );
  }, []);

  const handleUpdateCanvasPosition = useCallback((itemId: string, x: number, y: number) => {
    void window.kapsula.updateItem(itemId, { canvasX: x, canvasY: y });
  }, []);

  const executeOptimisticTaskToggle = useCallback(
    async (
      itemId: string,
      sourceType: 'markdown' | 'voice_action',
      taskIndex: number,
      done: boolean,
      opts?: { refreshTasksAfter?: boolean }
    ) => {
      const key = `${itemId}:${sourceType}:${taskIndex}`;
      const seq = ++taskToggleSeqRef.current;
      const prevDone = !done;
      pendingTaskTogglesRef.current.set(key, { itemId, sourceType, taskIndex, done, seq });

      const patchList = (list: VaultItem[]) => {
        let changed = false;
        const next = list.map((it) => {
          if (it.id !== itemId) return it;
          const patched = applyOptimisticTaskToItem(it, sourceType, taskIndex, done);
          if (patched !== it) changed = true;
          return patched;
        });
        return changed ? next : list;
      };

      // Synchronous 0ms optimistic update BEFORE awaiting IPC
      setItems(patchList);
      setArchivedItems(patchList);
      setActiveItem((prev) =>
        prev && prev.id === itemId
          ? applyOptimisticTaskToItem(prev, sourceType, taskIndex, done)
          : prev
      );
      setQuickLookItem((prev) =>
        prev && prev.id === itemId
          ? applyOptimisticTaskToItem(prev, sourceType, taskIndex, done)
          : prev
      );
      setTasks((prev) =>
        prev.map((taskEntry) =>
          taskEntry.itemId === itemId && taskEntry.sourceType === sourceType && taskEntry.taskIndex === taskIndex
            ? {
                ...taskEntry,
                done,
                columnId: done ? 'done' : taskEntry.columnId === 'done' ? 'inbox' : taskEntry.columnId,
              }
            : taskEntry
        )
      );

      try {
        await window.kapsula.toggleTask({
          itemId,
          sourceType,
          taskIndex,
          done,
        });
        const current = pendingTaskTogglesRef.current.get(key);
        if (current && current.seq === seq) {
          pendingTaskTogglesRef.current.delete(key);
        }
        if (opts?.refreshTasksAfter) {
          void window.kapsula
            .listTasks()
            .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
            .catch(() => {});
        }
      } catch (err) {
        const current = pendingTaskTogglesRef.current.get(key);
        if (current && current.seq === seq) {
          pendingTaskTogglesRef.current.delete(key);
          const revertList = (list: VaultItem[]) =>
            list.map((it) =>
              it.id === itemId ? applyOptimisticTaskToItem(it, sourceType, taskIndex, prevDone) : it
            );
          setItems(revertList);
          setArchivedItems(revertList);
          setActiveItem((prev) =>
            prev && prev.id === itemId
              ? applyOptimisticTaskToItem(prev, sourceType, taskIndex, prevDone)
              : prev
          );
          setQuickLookItem((prev) =>
            prev && prev.id === itemId
              ? applyOptimisticTaskToItem(prev, sourceType, taskIndex, prevDone)
              : prev
          );
          setTasks((prev) =>
            prev.map((taskEntry) =>
              taskEntry.itemId === itemId && taskEntry.sourceType === sourceType && taskEntry.taskIndex === taskIndex
                ? { ...taskEntry, done: prevDone }
                : taskEntry
            )
          );
          void window.kapsula
            .listTasks()
            .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
            .catch(() => {});
        }
        toast.error(friendlyErrorMessage(err, undefined, locale));
        throw err;
      }
    },
    [applyPendingTaskTogglesToTasks, locale]
  );

  const handleToggleMarkdownTask = useCallback(
    async (itemId: string, taskIndex: number, done: boolean) => {
      try {
        await executeOptimisticTaskToggle(itemId, 'markdown', taskIndex, done);
      } catch {
        // rollback + error toast handled inside executeOptimisticTaskToggle
      }
    },
    [executeOptimisticTaskToggle]
  );

  const handleToggleVoiceAction = useCallback(
    async (itemId: string, actionIdx: number, done: boolean) => {
      try {
        await executeOptimisticTaskToggle(itemId, 'voice_action', actionIdx, done);
      } catch {
        // rollback + error toast handled inside executeOptimisticTaskToggle
      }
    },
    [executeOptimisticTaskToggle]
  );

  const handleToggleVaultTask = useCallback(
    async (task: VaultTaskEntry) => {
      await executeOptimisticTaskToggle(
        task.itemId,
        task.sourceType,
        task.taskIndex,
        !task.done,
        { refreshTasksAfter: true }
      );
    },
    [executeOptimisticTaskToggle]
  );

  const handleCaptureClipboardQuick = async () => {
    try {
      const captured = await window.kapsula.captureClipboard({
        orbitOverride: nav.type === 'orbit' ? nav.orbitId : undefined,
        focusBoardId: nav.type === 'board' ? nav.boardId : undefined,
      });
      if (captured) {
        toast.success(t('workspace.toast.pastedClipboard'));
      } else {
        toast(t('workspace.toast.clipboardEmpty'));
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  // Bulk actions
  const selectedItems = useMemo(() => {
    const set = new Set(selectedIds);
    return items.filter((i) => set.has(i.id));
  }, [items, selectedIds]);

  const handleBulkMoveOrbit = async (orbitId: string) => {
    setBulkOrbitMenuOpen(false);
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      const res = await window.kapsula.bulkUpdateItems(ids, { orbit: orbitId });
      if (res.items.length > 0) {
        applyBatchUpsertedRef.current?.(res.items);
        toast.success(t('workspace.toast.movedCount', { count: res.items.length }));
      }
      if (res.failedIds.length > 0) {
        toast.error(t('common.saveError'));
      }
      if (res.failedIds.length === 0) {
        setSelectedIds([]);
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleBulkPin = async (pin: boolean) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      const res = await window.kapsula.bulkUpdateItems(ids, { isPinned: pin });
      if (res.items.length > 0) {
        applyBatchUpsertedRef.current?.(res.items, { skipTaskRefresh: true });
        toast.success(
          pin
            ? t('workspace.toast.pinnedCount', { count: res.items.length })
            : t('workspace.toast.unpinnedCount', { count: res.items.length })
        );
      }
      if (res.failedIds.length > 0) {
        toast.error(t('common.saveError'));
      }
      if (res.failedIds.length === 0) {
        setSelectedIds([]);
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleBulkMute = async (mute: boolean) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      const res = await window.kapsula.bulkUpdateItems(ids, { isMuted: mute });
      if (res.items.length > 0) {
        applyBatchUpsertedRef.current?.(res.items, { skipTaskRefresh: true });
        toast.success(
          mute
            ? t('workspace.toast.mutedCount', { count: res.items.length })
            : t('workspace.toast.unmutedCount', { count: res.items.length })
        );
      }
      if (res.failedIds.length > 0) {
        toast.error(t('common.saveError'));
      }
      if (res.failedIds.length === 0) {
        setSelectedIds([]);
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleBulkDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      const res = await window.kapsula.bulkDeleteItems(ids);
      const removedIds = [...res.deletedIds, ...res.purgedIds];
      if (removedIds.length === 0) {
        toast.error(t('workspace.toast.trashBulkFailed'));
        return;
      }
      applyBatchDeletedRef.current?.(removedIds);
      if (res.failedIds.length > 0) {
        toast.error(t('common.saveError'));
      }
      const restorableIds = res.deletedIds;
      toast(t('workspace.toast.movedToTrashCount', { count: removedIds.length }), {
        ...(restorableIds.length > 0
          ? {
              action: {
                label: t('common.undo'),
                onClick: () => {
                  void window.kapsula
                    .bulkRestoreItems(restorableIds)
                    .then((restoreRes) => {
                      if (restoreRes.items.length > 0) {
                        applyBatchUpsertedRef.current?.(restoreRes.items);
                      }
                    })
                    .catch(() => {});
                },
              },
            }
          : {}),
      });
      if (res.failedIds.length === 0) {
        setSelectedIds([]);
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  // Orbits & Boards CRUD
  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionEditor) return;
    const trimmed = sectionEditor.name.trim();
    if (!trimmed) {
      toast.error(t('nav.enterName'));
      return;
    }
    setSectionSaving(true);
    try {
      if (sectionEditor.kind === 'orbit') {
        if (sectionEditor.mode === 'create') {
          const created = await window.kapsula.createOrbit({
            name: trimmed,
            description: sectionEditor.description.trim(),
            color: sectionEditor.color,
            icon: sectionEditor.icon,
          });
          setNav({ type: 'orbit', orbitId: created.id });
          toast.success(t('nav.sectionCreated', { name: created.name }));
        } else if (sectionEditor.id) {
          await window.kapsula.updateOrbit(sectionEditor.id, {
            name: trimmed,
            description: sectionEditor.description.trim(),
            color: sectionEditor.color,
            icon: sectionEditor.icon,
          });
          toast.success(t('nav.sectionUpdated'));
        }
      } else {
        if (sectionEditor.mode === 'create') {
          const created = await window.kapsula.createFocusBoard(
            trimmed,
            sectionEditor.color,
            sectionEditor.icon,
            sectionEditor.description.trim(),
          );
          setNav({ type: 'board', boardId: created.id });
          toast.success(t('nav.boardCreated', { name: created.name }));
        } else if (sectionEditor.id) {
          await window.kapsula.updateFocusBoard(sectionEditor.id, {
            name: trimmed,
            description: sectionEditor.description.trim(),
            color: sectionEditor.color,
            icon: sectionEditor.icon,
          });
          toast.success(t('nav.boardUpdated'));
        }
      }
      setSectionEditor(null);
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    } finally {
      setSectionSaving(false);
    }
  };

  const handleMoveOrbitByStep = async (orbitId: string, delta: -1 | 1) => {
    const idx = orbits.findIndex((o) => o.id === orbitId);
    if (idx === -1) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= orbits.length) return;
    const prevOrbits = orbits;
    const next = [...orbits];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(targetIdx, 0, moved);
    setOrbits(next);
    try {
      await window.kapsula.reorderOrbits(next.map((o) => o.id));
    } catch (err) {
      setOrbits(prevOrbits);
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleDeleteOrbit = async (orbit: OrbitDef) => {
    try {
      await window.kapsula.deleteOrbit(orbit.id);
      if (nav.type === 'orbit' && nav.orbitId === orbit.id) {
        setNav({ type: 'flow' });
      }
      toast.success(t('nav.sectionDeleted', { name: orbit.name }));
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleMoveBoardByStep = async (boardId: string, delta: -1 | 1) => {
    const idx = boards.findIndex((b) => b.id === boardId);
    if (idx === -1) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= boards.length) return;
    const prevBoards = boards;
    const next = [...boards];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(targetIdx, 0, moved);
    setBoards(next);
    try {
      await window.kapsula.reorderFocusBoards(next.map((b) => b.id));
    } catch (err) {
      setBoards(prevBoards);
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleDeleteBoard = async (board: FocusBoard) => {
    try {
      await window.kapsula.deleteFocusBoard(board.id);
      if (nav.type === 'board' && nav.boardId === board.id) {
        setNav({ type: 'flow' });
      }
      toast.success(t('nav.boardDeleted', { name: board.name }));
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const activeFiltersCount =
    (filterMediaOnly ? 1 : 0) +
    (filterPinnedOnly ? 1 : 0) +
    (filterUnsortedOnly ? 1 : 0) +
    (filterDnaQuick !== 'all' ? 1 : 0);

  const synthesizeItemsList = useMemo(() => {
    if (synthesizeSeedIds && synthesizeSeedIds.length > 0) {
      const set = new Set(synthesizeSeedIds);
      return items.filter((i) => set.has(i.id));
    }
    return selectedItems;
  }, [items, selectedItems, synthesizeSeedIds]);

  const activePrimaryMode: 'feed' | 'note' | 'task' =
    filterDnaQuick === 'note' ? 'note' : filterDnaQuick === 'task' ? 'task' : 'feed';

  const feedSecondaryFilterChips: Array<{
    id: string;
    testId?: string;
    label: string;
    badge?: number;
    active: boolean;
    onClick: () => void;
  }> = [
    ...(nav.type === 'flow' && counts.unsorted > 0
      ? [
          {
            id: 'unsorted',
            testId: 'quick-filter-unsorted',
            label: t('nav.noSection'),
            badge: counts.unsorted,
            active: filterUnsortedOnly,
            onClick: () => {
              if (filterDnaQuick === 'note' || filterDnaQuick === 'task') setFilterDnaQuick('all');
              setFilterUnsortedOnly((v) => !v);
            },
          },
        ]
      : []),
    {
      id: 'link',
      testId: 'quick-filter-link',
      label: t('workspace.filter.links'),
      active: filterDnaQuick === 'link',
      onClick: () => setFilterDnaQuick((v) => (v === 'link' ? 'all' : 'link')),
    },
    {
      id: 'voice',
      testId: 'quick-filter-voice',
      label: t('workspace.filter.voice'),
      active: filterDnaQuick === 'voice',
      onClick: () => setFilterDnaQuick((v) => (v === 'voice' ? 'all' : 'voice')),
    },
    {
      id: 'pinned',
      testId: 'quick-filter-pinned',
      label: t('workspace.filter.pinned'),
      active: filterPinnedOnly,
      onClick: () => {
        if (filterDnaQuick === 'note' || filterDnaQuick === 'task') setFilterDnaQuick('all');
        setFilterPinnedOnly((v) => !v);
      },
    },
  ];

  const primaryModeTabs: Array<{
    id: 'feed' | 'note' | 'task';
    testId?: string;
    label: string;
    badge?: number;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      id: 'feed',
      testId: 'quick-mode-feed',
      label: t('workspace.filter.feed'),
      icon: <Stack className="w-3.5 h-3.5 shrink-0" weight={activePrimaryMode === 'feed' ? 'fill' : 'regular'} />,
      onClick: () => {
        setFilterDnaQuick('all');
        setFilterUnsortedOnly(false);
        setFilterMediaOnly(false);
        setFilterPinnedOnly(false);
      },
    },
    {
      id: 'note',
      testId: 'quick-filter-note',
      label: t('workspace.filter.notes'),
      badge: scopedDedicatedNotesCount > 0 ? scopedDedicatedNotesCount : undefined,
      icon: <NotePencil className="w-3.5 h-3.5 shrink-0" weight={activePrimaryMode === 'note' ? 'fill' : 'regular'} />,
      onClick: () => {
        setFilterDnaQuick('note');
        setFilterPinnedOnly(false);
        setFilterUnsortedOnly(false);
        setFilterMediaOnly(false);
        setSelectedIds([]);
      },
    },
    {
      id: 'task',
      testId: 'quick-filter-task',
      label: t('workspace.filter.tasks'),
      badge: scopedOpenTasksCount > 0 ? scopedOpenTasksCount : undefined,
      icon: <ListBullets className="w-3.5 h-3.5 shrink-0" weight={activePrimaryMode === 'task' ? 'bold' : 'regular'} />,
      onClick: () => {
        setFilterDnaQuick('task');
        setFilterPinnedOnly(false);
        setFilterUnsortedOnly(false);
        setFilterMediaOnly(false);
        setSelectedIds([]);
        void window.kapsula
          .listTasks()
          .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
          .catch(() => {});
      },
    },
  ];

  const navPillScopeKey =
    nav.type === 'orbit'
      ? `orbit-${nav.orbitId}`
      : nav.type === 'board'
        ? `board-${nav.boardId}`
        : nav.type;

  const sceneKey = isInlineNotesMode ? `notes-${navPillScopeKey}`
    : isInlineTasksMode ? `tasks-${navPillScopeKey}` : navPillScopeKey;

  const navOrderIndex = useMemo(() => {
    if (nav.type === 'orbit') {
      const idx = orbits.findIndex((o) => o.id === nav.orbitId);
      return 20 + (idx >= 0 ? idx : 0);
    }
    if (nav.type === 'board') {
      const idx = boards.findIndex((b) => b.id === nav.boardId);
      return 60 + (idx >= 0 ? idx : 0);
    }
    if (nav.type === 'archive') return 90;
    if (nav.type === 'trash') return 91;
    const primaryIdx = visiblePrimaryNavSections.indexOf(nav.type);
    return primaryIdx >= 0 ? primaryIdx : 0;
  }, [nav, orbits, boards, visiblePrimaryNavSections]);

  const prevSceneMetaRef = useRef<{ key: string; order: number; dir: number }>({
    key: sceneKey,
    order: navOrderIndex,
    dir: 0,
  });
  if (prevSceneMetaRef.current.key !== sceneKey) {
    const nextDir =
      navOrderIndex === prevSceneMetaRef.current.order
        ? 0
        : navOrderIndex > prevSceneMetaRef.current.order
          ? 1
          : -1;
    prevSceneMetaRef.current = { key: sceneKey, order: navOrderIndex, dir: nextDir };
  }
  const navDir = prevSceneMetaRef.current.dir;
  const sceneScrollMapRef = useRef<Map<string, number>>(new Map());
  const attachSceneMainRef = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      const saved = sceneScrollMapRef.current.get(sceneKey) ?? 0;
      if (saved > 0) {
        el.scrollTop = saved;
      }
    },
    [sceneKey]
  );

  const renderPrimaryModeTabs = () => (
    <LayoutGroup id={`workspace-mode-${navPillScopeKey}`}>
      <div
        role="tablist"
        aria-label={t('workspace.filter.feed')}
        className="inline-flex items-center gap-0.5 shrink-0"
      >
        {primaryModeTabs.map((tab) => {
          const isActive = activePrimaryMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-pill-managed={!prefersReduced && isActive ? 'true' : undefined}
              data-no-press-scale="true"
              data-testid={tab.testId}
              aria-label={tab.label}
              title={tab.label}
              onClick={tab.onClick}
              className="k-sona-tab"
            >
              {isActive && !prefersReduced ? (
                <motion.span
                  layoutId={`workspace-mode-pill-${navPillScopeKey}`}
                  transition={SPRING_SONA}
                  aria-hidden="true"
                  className="k-nav-active-pill !rounded-[10px] pointer-events-none absolute inset-0"
                />
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <span>{tab.label}</span>
                {tab.badge !== undefined ? (
                  <span className="k-sona-tab-count">{tab.badge}</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );

  const renderQuickFilterChips = () => (
    <div className="inline-flex flex-nowrap items-center gap-0.5">
      {feedSecondaryFilterChips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={chip.active}
          data-no-press-scale="true"
          data-testid={chip.testId}
          onClick={chip.onClick}
          className="k-sona-tab !text-[12.5px]"
        >
          <span>{chip.label}</span>
          {chip.badge !== undefined ? (
            <span className="k-sona-tab-count">{chip.badge}</span>
          ) : null}
        </button>
      ))}
    </div>
  );

  const renderNotesHubView = ({
    viewKey,
    scopedItems,
    defaultOrbitId,
    defaultFocusBoardId,
  }: {
    viewKey: string;
    scopedItems: VaultItem[];
    defaultOrbitId?: string;
    defaultFocusBoardId?: string | null;
  }) => (
    <NotesHubView
      key={viewKey}
      items={scopedItems}
      allItemsForLinks={items}
      availableTags={allVaultTags}
      defaultOrbitId={defaultOrbitId}
      defaultFocusBoardId={defaultFocusBoardId}
      orbits={orbits}
      focusBoards={boards}
      globalSearchQuery={searchQuery}
      serverSearchIds={serverSearchIds}
      soundEnabled={soundEnabled}
      createDraftTrigger={notesDraftTrigger}
      onItemUpdated={handleNotesItemUpdated}
      onDraftPersisted={handleNotesDraftPersisted}
      onDeleteItem={handleDeleteItem}
      onTogglePin={handleTogglePin}
      onToggleMute={handleToggleMute}
      onToggleNotesHub={handleToggleNotesHub}
      onMoveToOrbit={handleMoveToOrbit}
      onMoveToBoard={handleMoveToBoard}
      onDuplicateItem={handleDuplicateItem}
      onExportMarkdown={handleExportMarkdown}
      onOpenExternalItem={handleOpenItem}
      onOpenShotLightbox={handleOpenShotLightbox}
    />
  );

  const hasSelectionActive = selectedIds.length > 0;
  const isFullHeightCanvas = nav.type === 'notes' || isInlineNotesMode;

  const feedBackgroundMenuEntries: ContextMenuEntry[] = useMemo(
    () => [
      {
        type: 'item',
        id: 'bg-new-note',
        label: t('workspace.newNote'),
        shortcut: isMac ? '⌘N' : 'Ctrl+N',
        icon: <NotePencil className="w-3.5 h-3.5" />,
        onSelect: () => handleOpenBlankDraft(),
      },
      {
        type: 'item',
        id: 'bg-paste',
        label: t('workspace.pasteClipboard'),
        icon: <ClipboardText className="w-3.5 h-3.5" />,
        onSelect: () => void handleCaptureClipboardQuick(),
      },
      { type: 'separator', id: 'bg-sep-1' },
      {
        type: 'item',
        id: 'bg-new-orbit',
        label: t('nav.createSection'),
        icon: <Plus className="w-3.5 h-3.5" />,
        onSelect: () =>
          setSectionEditor({
            kind: 'orbit',
            mode: 'create',
            name: '',
            description: '',
            color: SECTION_COLOR_PALETTE[0]!,
            icon: 'Folder',
          }),
      },
      {
        type: 'item',
        id: 'bg-triage',
        label: t('triage.title'),
        icon: <FunnelSimple className="w-3.5 h-3.5" />,
        onSelect: () => setTriageOpen(true),
      },
      {
        type: 'item',
        id: 'bg-hud',
        label: t('workspace.quickLaunchHint', {
          shortcut:
            formatShortcutCompact(settings.hudShortcut, platform, locale) ||
            formatShortcutCompact('Alt+Space', platform, locale),
        }),
        icon: <Sparkle className="w-3.5 h-3.5" />,
        onSelect: () => void window.kapsula.windowAction('open-hud'),
      },
    ],
    [handleOpenBlankDraft, isMac, platform, settings.hudShortcut, t, locale],
  );

  const glassEnabled = (appearanceConfig.glassPreset ?? 'off') !== 'off';
  const hasBlockingModalBackdrop =
    isNoteDocumentOpen ||
    isSecretSheetOpen ||
    Boolean(quickLookItem) ||
    settingsOpen ||
    newSecretOpen ||
    unlockOpen ||
    triageOpen ||
    synthesizeOpen ||
    Boolean(sectionEditor);

  return (
    <div
      data-testid="studio-workspace"
      data-frame="ledger"
      data-section={nav.type}
      style={atmosphere}
      data-modal-open={hasBlockingModalBackdrop ? 'true' : undefined}
      className="relative h-screen w-screen flex flex-row overflow-hidden bg-[var(--k-bg-canvas)] text-[var(--k-ink-primary)] select-none"
    >
      {glassEnabled ? <div aria-hidden="true" className="k-glass-mesh" /> : null}
      <div aria-hidden="true" className="top-aurora">
        <span className="aurora-lobe a" />
        <span className="aurora-lobe b" />
        <span className="aurora-lobe c" />
      </div>
      {/* Full-Height Animated Left Sidebar (Linear/Things split-shell: drag-resizable down to 64px Icon-Rail or full collapse) */}
      <WorkspaceSidebar
        sidebarRef={sidebarElRef}
        sidebarOpen={sidebarOpen}
        sidebarRail={sidebarRail}
        sidebarWidth={sidebarWidth}
        sidebarDragging={sidebarDragging}
        sidebarRailSnapping={sidebarRailSnapping}
        showTrafficLights={showTrafficLights}
        prefersReduced={Boolean(prefersReduced)}
        nav={nav}
        counts={counts}
        orbits={orbits}
        boards={boards}
        vaultLocked={vaultLocked}
        hasMasterPin={Boolean(settings.hasMasterPin)}
        theme={settings.theme}
        appearanceConfig={appearanceConfig}
        sectionAccentEnabled={sectionAccentEnabled}
        workspaceAccentStyle={workspaceAccentStyle}
        visiblePrimaryNavSections={visiblePrimaryNavSections}
        hiddenNavSections={hiddenNavSections}
        hiddenNavSet={hiddenNavSet}
        isDefaultPrimaryNavOrder={isDefaultPrimaryNavOrder}
        customizeSidebarOpen={customizeSidebarOpen}
        onCustomizeSidebarOpenChange={setCustomizeSidebarOpen}
        primaryNavSortable={primaryNavSortable}
        orbitSortable={orbitSortable}
        boardSortable={boardSortable}
        cardDropTargetId={cardDropTargetId}
        onCardDropTargetChange={setCardDropTargetId}
        onClearSidebarDragStates={clearSidebarDragStates}
        syncStatus={syncStatus}
        showSyncSpinner={showSyncSpinner}
        updaterState={updaterState}
        onUpdaterStateChange={setUpdaterState}
        onNavigate={navigateTo}
        onResetBoardViewOverride={() => setBoardViewOverride(null)}
        onCollapseSidebar={() => setSidebarOpen(false)}
        onSidebarResizePointerDown={handleSidebarResizePointerDown}
        onResetSidebarWidth={() => {
          setSidebarRail(false);
          setSidebarWidth(254);
        }}
        onMovePrimaryNavByStep={handleMovePrimaryNavByStep}
        onHideNavSection={handleHideNavSection}
        onShowAllNavSections={handleShowAllNavSections}
        onToggleHiddenNavSection={handleToggleHiddenNavSection}
        onResetPrimaryNavOrder={handleResetPrimaryNavOrder}
        onDropItemOnNotes={handleDropItemOnNotes}
        onMoveToOrbit={handleMoveToOrbit}
        onMoveToBoard={handleMoveToBoard}
        onMoveOrbitByStep={handleMoveOrbitByStep}
        onDeleteOrbit={handleDeleteOrbit}
        onMoveBoardByStep={handleMoveBoardByStep}
        onDeleteBoard={handleDeleteBoard}
        onOpenSectionEditor={setSectionEditor}
        onOpenSettingsAppearance={handleOpenSettingsAppearance}
        onOpenSettingsSync={handleOpenSettingsSync}
        onOpenUnlock={() => setUnlockOpen(true)}
        onToggleTheme={handleToggleTheme}
      />

      {/* Right Main Column: Seamless Slim Chrome + Smoothly Reflowing Workspace */}
      <div
        data-testid="workspace-main-column"
        className="relative z-[1] flex-1 min-w-0 h-full flex flex-col overflow-hidden"
      >
        {/* Integrated drag strip and search */}
        <WorkspaceHeader
          sidebarOpen={sidebarOpen}
          sidebarRail={sidebarRail}
          showTrafficLights={showTrafficLights}
          isMac={isMac}
          prefersReduced={Boolean(prefersReduced)}
          nav={nav}
          activeNavTitle={activeNavTitle}
          searchInputRef={searchInputRef}
          searchFocused={searchFocused}
          onSearchFocusedChange={setSearchFocused}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          items={items}
          calendarEvents={calendarEvents}
          tasks={tasks}
          orbits={orbits}
          serverSearchIds={serverSearchIds}
          unsortedCount={counts.unsorted}
          assistantOpen={assistantOpen}
          onExpandSidebar={() => {
            if (sidebarRail) {
              setSidebarRail(false);
            } else {
              setSidebarOpen(true);
            }
          }}
          onOpenItem={(it) => handleOpenItem(it)}
          onOpenEvent={(ev) => {
            navigateTo({ type: 'calendar' });
            setFocusCalendarEventId(ev.id);
          }}
          onToggleTask={(taskEntry) => {
            void handleToggleVaultTask(taskEntry).catch(() => {});
          }}
          onOpenNewNote={handleOpenBlankDraft}
          onOpenTriage={() => setTriageOpen(true)}
          onOpenAssistant={() => setAssistantOpen(true)}
          onOpenCalendarNew={() => {
            navigateTo({ type: 'calendar' });
            setCalendarCreateTrigger((n) => n + 1);
          }}
          onToggleAssistant={handleToggleAssistant}
        />

        {/* Main Scrollable Workspace Canvas + Seamless Full-Canvas Note Document View */}
        <ScopedAccentContext.Provider value={workspaceAccentStyle}>
        <div
          data-testid="workspace-accent-scope"
          data-scoped-accent={activeScopedAccent?.accentHex ?? ''}
          style={workspaceAccentStyle}
          className="flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden"
        >
          <div
            ref={feedCanvasRef}
            aria-hidden={isNoteDocumentOpen || searchFocused}
            className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden"
          >
            <ContextMenuSurface
              entries={feedBackgroundMenuEntries}
              className="flex-1 min-w-0 min-h-0 relative overflow-hidden"
            >
            <AnimatePresence initial={false} custom={navDir}>
            <motion.main
              ref={attachSceneMainRef}
              key={sceneKey}
              custom={navDir}
              initial={
                prefersReduced
                  ? { opacity: 0.92 }
                  : { opacity: 0, y: navDir === 0 ? 6 : navDir * 14 }
              }
              animate={{
                opacity: 1,
                y: 0,
                transition: prefersReduced
                  ? { duration: 0.06 }
                  : {
                      y: SPRING_SONA,
                      opacity: { duration: 0.19, delay: 0.025, ease: [0.23, 1, 0.32, 1] },
                    },
              }}
              exit={
                prefersReduced
                  ? { opacity: 0, pointerEvents: 'none', transition: { duration: 0.04 } }
                  : {
                      opacity: 0,
                      y: navDir === 0 ? -4 : navDir * -10,
                      pointerEvents: 'none',
                      transition: { duration: 0.08, ease: [0.32, 0, 0.67, 0] },
                    }
              }
              onScroll={(e) => {
                sceneScrollMapRef.current.set(sceneKey, e.currentTarget.scrollTop);
              }}
              className={`absolute inset-0 min-h-0 ${
                isFullHeightCanvas
                  ? 'flex flex-col overflow-hidden pr-[6px]'
                  : isInlineTasksMode
                    ? 'flex flex-col overflow-hidden'
                    : 'overflow-y-auto k-scroll-stable k-scroll-fade'
              } ${hasSelectionActive ? 'pb-24' : ''}`}
            >
            {nav.type === 'notes' ? (
              <div
                className="flex-1 min-h-0 h-full flex overflow-hidden"
              >
                {renderNotesHubView({
                  viewKey: 'nav-notes-all',
                  scopedItems: items,
                })}
              </div>
            ) : nav.type === 'media' ? (
              <div
                style={{ paddingLeft: 'var(--k-page-px)', paddingRight: 'var(--k-page-px)', paddingTop: '10px', paddingBottom: 'var(--k-page-py)' }}
                className="max-w-[1360px] mx-auto"
              >
                <MediaHubView
                  items={items}
                  orbits={orbits}
                  focusBoards={boards}
                  searchQuery={searchQuery}
                  serverSearchIds={serverSearchIds}
                  soundEnabled={soundEnabled}
                  onOpenStudio={handleOpenItem}
                  onOpenLightbox={handleOpenShotLightbox}
                  onQuickLook={handleQuickLook}
                  onHoverItem={handleHoverItem}
                  onTogglePin={handleTogglePin}
                  onMoveToOrbit={handleMoveToOrbit}
                  onMoveToBoard={handleMoveToBoard}
                  onDelete={handleDeleteItem}
                  onUpdateCanvasPosition={handleUpdateCanvasPosition}
                />
              </div>
            ) : nav.type === 'tasks' ? (
              <div
                style={{ paddingLeft: 'var(--k-page-px)', paddingRight: 'var(--k-page-px)', paddingTop: '10px', paddingBottom: 'var(--k-page-py)' }}
                className={`${tasksViewMode === 'board' ? 'max-w-[1520px]' : 'max-w-[1260px]'} mx-auto transition-[max-width] duration-180`}
              >
                <TasksHubView
                  tasks={tasks}
                  orbits={orbits}
                  viewMode={tasksViewMode}
                  initialShowColumnIcons={settings.showBoardColumnIcons}
                  onViewModeChange={setTasksViewMode}
                  onToggleTask={handleToggleVaultTask}
                  onOpenItem={handleOpenItemById}
                  onTasksChanged={(nextTasks, updatedItems, deletedItemIds) => {
                    if (updatedItems && updatedItems.length > 0) {
                      applyBatchUpsertedRef.current?.(updatedItems, { skipTaskRefresh: true });
                    }
                    if (deletedItemIds && deletedItemIds.length > 0) {
                      applyBatchDeletedRef.current?.(deletedItemIds, { skipTaskRefresh: true });
                    }
                    if (nextTasks) {
                      setTasks(applyPendingTaskTogglesToTasks(nextTasks));
                      return;
                    }
                    void window.kapsula
                      .listTasks()
                      .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                      .catch(() => {});
                  }}
                  onCreateTask={async (input: CreateTaskInput) => {
                    await window.kapsula.createTask(input);
                    void window.kapsula
                      .listTasks()
                      .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                      .catch(() => {});
                  }}
                  onAddQuickTask={async (text, columnId) => {
                    await window.kapsula.createTask({
                      text,
                      columnId,
                    });
                    void window.kapsula
                      .listTasks()
                      .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                      .catch(() => {});
                  }}
                />
              </div>
            ) : nav.type === 'calendar' ? (
              <div
                style={{ paddingLeft: 'var(--k-page-px)', paddingRight: 'var(--k-page-px)', paddingTop: '10px', paddingBottom: 'var(--k-page-py)' }}
                className="max-w-[1280px] mx-auto"
              >
                <CalendarHubView
                  tasks={tasks}
                  items={items}
                  initialEvents={calendarEvents}
                  focusEventId={focusCalendarEventId}
                  openCreateTrigger={calendarCreateTrigger}
                  onFocusEventHandled={() => setFocusCalendarEventId(null)}
                  onOpenItem={handleOpenItemById}
                  onOpenIntegrations={() => {
                    setSettingsInitialTab('integrations');
                    setSettingsOpen(true);
                  }}
                  onTasksChanged={() => {
                    void window.kapsula
                      .listTasks()
                      .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                      .catch(() => {});
                  }}
                />
              </div>
            ) : isInlineNotesMode ? (
              <div
                className="h-full min-h-0 flex-1 flex flex-col overflow-hidden"
              >
                <div
                  data-testid="workspace-mode-bar"
                  style={{ paddingLeft: 'var(--k-page-px)', paddingRight: 'var(--k-page-px)' }}
                  className="shrink-0 w-full pt-2 pb-1 flex items-center"
                >
                  {renderPrimaryModeTabs()}
                </div>
                <div className="flex-1 min-h-0 flex overflow-hidden">
                  {renderNotesHubView({
                    viewKey:
                      nav.type === 'orbit'
                        ? `inline-notes-orbit-${nav.orbitId}`
                        : nav.type === 'board'
                          ? `inline-notes-board-${nav.boardId}`
                          : 'inline-notes-flow',
                    scopedItems: inlineNotesItems,
                    defaultOrbitId: nav.type === 'orbit' ? nav.orbitId : undefined,
                    defaultFocusBoardId: nav.type === 'board' ? nav.boardId : null,
                  })}
                </div>
              </div>
            ) : isInlineTasksMode ? (
              <div
                className="h-full min-h-0 flex-1 flex flex-col overflow-hidden"
              >
                <div
                  data-testid="workspace-mode-bar"
                  style={{ paddingLeft: 'var(--k-page-px)', paddingRight: 'var(--k-page-px)' }}
                  className="shrink-0 w-full pt-2 pb-1 flex items-center"
                >
                  {renderPrimaryModeTabs()}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto k-scroll-stable k-scroll-fade">
                  <div
                    style={{
                      paddingLeft: 'var(--k-page-px)',
                      paddingRight: 'var(--k-page-px)',
                      paddingTop: '10px',
                      paddingBottom: 'var(--k-page-py)',
                    }}
                    className={`${tasksViewMode === 'board' ? 'max-w-[1520px]' : 'max-w-[1260px]'} mx-auto transition-[max-width] duration-180`}
                  >
                    <TasksHubView
                      tasks={tasks}
                      orbits={orbits}
                      scopedOrbitId={nav.type === 'orbit' ? nav.orbitId : null}
                      scopedBoardId={nav.type === 'board' ? nav.boardId : null}
                      viewMode={tasksViewMode}
                      initialShowColumnIcons={settings.showBoardColumnIcons}
                      onViewModeChange={setTasksViewMode}
                      onToggleTask={handleToggleVaultTask}
                      onOpenItem={handleOpenItemById}
                      onTasksChanged={(nextTasks, updatedItems, deletedItemIds) => {
                        if (updatedItems && updatedItems.length > 0) {
                          applyBatchUpsertedRef.current?.(updatedItems, { skipTaskRefresh: true });
                        }
                        if (deletedItemIds && deletedItemIds.length > 0) {
                          applyBatchDeletedRef.current?.(deletedItemIds, { skipTaskRefresh: true });
                        }
                        if (nextTasks) {
                          setTasks(applyPendingTaskTogglesToTasks(nextTasks));
                          return;
                        }
                        void window.kapsula
                          .listTasks()
                          .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                          .catch(() => {});
                      }}
                      onCreateTask={async (input: CreateTaskInput) => {
                        await window.kapsula.createTask({
                          ...input,
                          orbit: nav.type === 'orbit' ? nav.orbitId : input.orbit,
                          focusBoardId: nav.type === 'board' ? nav.boardId : input.focusBoardId,
                        });
                        void window.kapsula
                          .listTasks()
                          .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                          .catch(() => {});
                      }}
                      onAddQuickTask={async (text, columnId) => {
                        await window.kapsula.createTask({
                          text,
                          columnId,
                          orbit: nav.type === 'orbit' ? nav.orbitId : '',
                          focusBoardId: nav.type === 'board' ? nav.boardId : null,
                        });
                        void window.kapsula
                          .listTasks()
                          .then((rows) => setTasks(applyPendingTaskTogglesToTasks(rows)))
                          .catch(() => {});
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{
                  paddingLeft: 'var(--k-page-px)',
                  paddingRight: 'var(--k-page-px)',
                  paddingTop: '10px',
                  paddingBottom: 'var(--k-page-py)',
                }}
                className="max-w-[1280px] mx-auto space-y-4 @container"
              >
                {/* Streamlined Single-Row Secrets Header */}
                {nav.type === 'secrets' ? (
                  vaultLocked ? (
                    <div className="k-card-surface flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl k-well text-[var(--k-accent)] flex items-center justify-center shrink-0">
                          <LockKey size={18} />
                        </div>
                        <div>
                          <div className="text-[14.5px] font-semibold">{t('vault.lockedTitle')}</div>
                          <div className="text-[12.5px] text-[var(--k-ink-muted)]">
                            {t('vault.lockedDesc')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="unlock-vault-btn"
                        onClick={() => setUnlockOpen(true)}
                        className="k-cta-primary h-9 px-4 text-[13.5px] font-semibold cursor-pointer"
                      >
                        {t('vault.openButton')}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <SegmentedControl<SecretKindFilter>
                          size="sm"
                          value={secretKindFilter}
                          onChange={setSecretKindFilter}
                          options={[
                            { value: 'all', label: t('vault.filter.all') },
                            { value: 'bank_card', label: t('vault.filter.cards') },
                            { value: 'password', label: t('vault.filter.passwords') },
                            { value: 'api_key', label: t('vault.filter.keys') },
                            { value: 'note', label: t('vault.filter.notes') },
                          ]}
                        />
                        <span className="text-[12px] text-[var(--k-ink-muted)] k-tabular hidden sm:inline">
                          {wipeSeconds > 0
                            ? t('vault.wipePill', { seconds: wipeSeconds })
                            : t('vault.wipeLocalPill')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <PopoverSurface
                          open={addSecretMenuOpen}
                          onOpenChange={setAddSecretMenuOpen}
                          align="end"
                          widthClass="w-48 !p-1.5"
                          trigger={
                            <button
                              type="button"
                              data-testid="new-secret-btn"
                              className="k-cta-primary h-9 px-4 text-[13.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus size={13} weight="bold" />
                              <span>{t('vault.addButton')}</span>
                            </button>
                          }
                        >
                          <div className="space-y-0.5 text-[12.5px]">
                            {(
                              [
                                ['bank_card', t('vault.type.bank_card')],
                                ['password', t('vault.type.password')],
                                ['api_key', t('vault.type.api_key')],
                                ['note', t('vault.type.note')],
                              ] as const
                            ).map(([kindKey, label]) => (
                              <button
                                key={kindKey}
                                type="button"
                                data-testid={`new-secret-${kindKey}-btn`}
                                onClick={() => {
                                  setAddSecretMenuOpen(false);
                                  setNewSecretKind(kindKey);
                                  setNewSecretOpen(true);
                                }}
                                className="k-interactive w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--k-bg-surface-2)] font-medium cursor-pointer"
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </PopoverSurface>

                        {settings.hasMasterPin ? (
                          <button
                            type="button"
                            onClick={() => void window.kapsula.lockVaultPin()}
                            className="k-pill-raised k-interactive h-9 px-3 text-[12px] font-medium cursor-pointer"
                          >
                            {t('vault.lockButton')}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )
                ) : null}

                {/* Archive vs Trash Dedicated Status Banners */}
                {nav.type === 'archive' ? (
                  <div
                    data-testid="archive-banner"
                    className="k-card-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex items-center gap-2.5 text-[12.5px] text-[var(--k-ink-secondary)]">
                      <Archive weight="duotone" className="w-4.5 h-4.5 text-[var(--k-accent)] shrink-0" />
                      <span>
                        {t('workspace.archiveBanner')}
                      </span>
                    </div>
                  </div>
                ) : null}

                {nav.type === 'trash' ? (
                  <div
                    data-testid="trash-banner"
                    className="k-card-surface flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 text-[12.5px] text-[var(--k-ink-secondary)]">
                      <Info weight="duotone" className="w-4.5 h-4.5 text-[var(--k-accent)] shrink-0" />
                      <span className="leading-snug">
                        {t('workspace.trashBanner')}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="empty-trash-btn"
                      disabled={trashedItems.length === 0 || trashActionBusy}
                      onClick={() => setConfirmEmptyTrashOpen(true)}
                      className="k-interactive inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-full bg-[var(--k-danger-soft)] text-[var(--k-danger)] hover:bg-[var(--k-danger)] hover:text-white text-[12px] font-medium whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-45 disabled:pointer-events-none"
                    >
                      <Trash className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('workspace.emptyTrashButton')}</span>
                    </button>
                  </div>
                ) : null}

                {/* Collapsible Compact OmniComposer (hidden in Board mode so Canvas owns the single primary CTA) */}
                {nav.type !== 'archive' && nav.type !== 'trash' && nav.type !== 'secrets' && effectiveLayoutMode !== 'board' ? (
                  <OmniComposer
                    orbits={orbits}
                    activeOrbitId={nav.type === 'orbit' ? nav.orbitId : null}
                    activeFocusBoardId={nav.type === 'board' ? nav.boardId : null}
                    soundEnabled={soundEnabled}
                    onCaptured={(created, openInStudio) => {
                      if (openInStudio) {
                        handleOpenItem(created);
                      }
                    }}
                    onOpenBlankDraft={handleOpenBlankDraft}
                  />
                ) : null}

                {/* Unified Single-Row Feed Controls — mode switcher + quick filters + right-anchored view controls on one clean Sona line */}
                {showFeedToolbar ? (
                  <FeedToolbar
                    primaryModeTabs={renderPrimaryModeTabs()}
                    quickFilterChips={renderQuickFilterChips()}
                    selectableVisibleIds={selectableVisibleIds}
                    selectedIds={selectedIds}
                    onSelectedIdsChange={setSelectedIds}
                    assistantOpen={assistantOpen}
                    visibleCount={visibleItems.length}
                    filterMuteMode={filterMuteMode}
                    onFilterMuteModeChange={setFilterMuteMode}
                    scopedMutedCount={scopedMutedCount}
                    sortOrder={sortOrder}
                    onSortOrderChange={setSortOrder}
                    effectiveLayoutMode={effectiveLayoutMode}
                    onLayoutChange={handleLayoutChange}
                  />
                ) : null}

                <motion.div
                  key={
                    loading
                      ? 'feed-loading'
                      : effectiveLayoutMode === 'board' && showFeedToolbar
                        ? 'feed-board'
                        : visibleItems.length === 0
                          ? 'feed-empty'
                          : nav.type === 'trash'
                            ? 'feed-trash'
                            : nav.type === 'archive'
                              ? 'feed-archive'
                              : effectiveLayoutMode === 'list' && showFeedToolbar
                                ? 'feed-list'
                                : nav.type === 'secrets'
                                  ? 'feed-secrets'
                                  : 'feed-grid'
                  }
                  initial={prefersReduced ? { opacity: 0.94 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={prefersReduced ? { duration: 0.06 } : SECTION_ENTER_TRANSITION}
                >
                {loading ? (
                  <div key="feed-loading" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <div
                        key={i}
                        className="h-36 rounded-[14px] bg-[var(--k-bg-surface-1)] border border-[var(--k-border-hairline)] animate-pulse"
                      />
                    ))}
                  </div>
                ) : effectiveLayoutMode === 'board' && showFeedToolbar ? (
                  <ReferenceBoardCanvas
                    boardKey={nav.type === 'board' ? nav.boardId : nav.type === 'orbit' ? `orbit-${nav.orbitId}` : 'flow'}
                    items={visibleItems}
                    orbits={orbits}
                    focusBoards={boards}
                    onOpenItem={handleOpenItem}
                    onQuickLook={setQuickLookItem}
                    onUpdatePosition={async (itemId, x, y) => {
                      await window.kapsula.updateItem(itemId, { canvasX: x, canvasY: y });
                    }}
                    onUpdateSize={async (itemId, w) => {
                      await window.kapsula.updateItem(itemId, { canvasW: w });
                    }}
                    onUpdateLinks={async (itemId, linksOut) => {
                      await window.kapsula.updateItem(itemId, { linksOut });
                    }}
                    onTogglePin={handleTogglePin}
                    onMoveToOrbit={handleMoveToOrbit}
                    onMoveToBoard={handleMoveToBoard}
                    onDelete={handleDeleteItem}
                    onCreateBoardNote={handleOpenBlankDraft}
                  />
                ) : visibleItems.length === 0 ? (
                  <div key="feed-empty" className="k-empty-stage">
                    <div className="k-well size-14 mx-auto rounded-[18px] flex items-center justify-center text-[var(--k-accent)]">
                      {nav.type === 'secrets' ? (
                        <LockKey size={22} />
                      ) : nav.type === 'trash' ? (
                        <Trash size={22} />
                      ) : nav.type === 'archive' ? (
                        <Archive size={22} />
                      ) : (
                        <Stack size={22} />
                      )}
                    </div>
                    <div className="text-[14.5px] font-medium">
                      {searchQuery.trim()
                        ? t('workspace.empty.searchTitle')
                        : nav.type === 'secrets'
                          ? t('workspace.empty.vaultTitle')
                          : nav.type === 'archive'
                            ? t('workspace.empty.archiveTitle')
                            : nav.type === 'trash'
                              ? t('workspace.empty.trashTitle')
                              : t('workspace.empty.defaultTitle')}
                    </div>
                    <div className="text-[12.5px] text-[var(--k-ink-muted)] max-w-[440px] mx-auto">
                      {searchQuery.trim()
                        ? t('workspace.empty.searchDesc')
                        : nav.type === 'secrets'
                          ? t('workspace.empty.vaultDesc')
                          : nav.type === 'archive'
                            ? t('workspace.empty.archiveDesc')
                            : nav.type === 'trash'
                              ? t('workspace.empty.trashDesc')
                              : t('workspace.empty.defaultDesc')}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {filterMuteMode !== 'all' ? (
                        <button
                          type="button"
                          onClick={() => setFilterMuteMode('all')}
                          className="k-btn-subtle h-9 px-3.5 text-[13px] font-medium cursor-pointer"
                        >
                          {t('workspace.filter.muteAll')}
                        </button>
                      ) : null}
                      {searchQuery.trim() ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="k-btn-subtle h-9 px-3.5 text-[13px] font-medium cursor-pointer"
                        >
                          {t('workspace.resetSearch')}
                        </button>
                      ) : nav.type !== 'archive' && nav.type !== 'trash' && nav.type !== 'secrets' ? (
                        <>
                          <button
                            type="button"
                            onClick={handleOpenBlankDraft}
                            className="k-cta-primary inline-flex items-center gap-1.5 h-9 px-4 text-[13.5px] font-semibold cursor-pointer"
                          >
                            <NotePencil size={14} />
                            <span>{t('workspace.createNote')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCaptureClipboardQuick()}
                            className="k-btn-subtle h-9 px-3.5 text-[13px] font-medium cursor-pointer"
                          >
                            <ClipboardText size={14} />
                            <span>{t('workspace.pasteFromClipboardShort')}</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : nav.type === 'trash' ? (
                  <div
                    key="feed-trash"
                    data-testid="trash-list-container"
                    className="flex flex-col gap-1"
                  >
                    {visibleItems.map((item) => {
                      const orbit = item.orbit ? orbitMap.get(item.orbit) : undefined;
                      const preview =
                        item.dna === 'secret'
                          ? t('dna.encryptedVaultRecord')
                          : stripMarkdownPreview(item.summary || item.body);
                      return (
                        <ContextMenuSurface
                          key={item.id}
                          entries={() => [
                            {
                              type: 'item',
                              id: 'trash-restore',
                              label: t('common.restore'),
                              icon: <ArrowCounterClockwise className="w-3.5 h-3.5" />,
                              onSelect: () => void handleRestoreItem(item.id),
                            },
                            { type: 'separator', id: 'trash-sep' },
                            {
                              type: 'item',
                              id: 'trash-purge',
                              label: t('common.deleteForever'),
                              icon: <Trash className="w-3.5 h-3.5" />,
                              danger: true,
                              onSelect: () => setConfirmPurgeItem(item),
                            },
                          ]}
                        >
                          <div
                            data-testid={`trash-row-${item.id}`}
                            className="k-list-row flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 min-w-0">
                                {item.dna === 'secret' ? (
                                  <LockKey className="w-3.5 h-3.5 text-[var(--k-amber)] shrink-0" />
                                ) : (
                                  <NotePencil className="w-3.5 h-3.5 text-[var(--k-ink-muted)] shrink-0" />
                                )}
                                <span className="text-[13.5px] font-medium text-[var(--k-ink-primary)] truncate">
                                  {item.title || t('common.noTitle')}
                                </span>
                                {orbit ? (
                                  <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--k-ink-muted)] shrink-0">
                                    <SectionIcon name={orbit.icon} className="w-3 h-3 opacity-80" color={orbit.color} />
                                    <span>{orbit.name}</span>
                                  </span>
                                ) : null}
                              </div>
                              {preview ? (
                                <div className="text-[12px] text-[var(--k-ink-secondary)] truncate">
                                  {preview}
                                </div>
                              ) : null}
                              <div className="text-[11px] text-[var(--k-ink-muted)] k-tabular">
                                {t('date.deletedWhen', {
                                  when: formatRelativeDate(item.deletedAt ?? item.updatedAt, locale),
                                })}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                data-testid={`trash-restore-${item.id}`}
                                disabled={trashActionBusy}
                                onClick={() => void handleRestoreItem(item.id)}
                                className="k-btn-subtle h-8 px-3 text-[12px] font-medium text-[var(--k-ink-primary)] cursor-pointer disabled:opacity-50"
                              >
                                <ArrowCounterClockwise className="w-3.5 h-3.5 text-[var(--k-accent)]" />
                                <span>{t('common.restore')}</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`trash-purge-${item.id}`}
                                disabled={trashActionBusy}
                                onClick={() => setConfirmPurgeItem(item)}
                                className="k-interactive inline-flex items-center gap-1.5 h-8 px-3 rounded-[10px] bg-[var(--k-danger-soft)] hover:bg-[var(--k-danger)] hover:text-white text-[12px] font-medium text-[var(--k-danger)] cursor-pointer disabled:opacity-50"
                              >
                                <Trash className="w-3.5 h-3.5" />
                                <span>{t('common.deleteForever')}</span>
                              </button>
                            </div>
                          </div>
                        </ContextMenuSurface>
                      );
                    })}
                  </div>
                ) : nav.type === 'archive' ? (
                  <div
                    key="feed-archive"
                    data-testid="archive-list-container"
                    className="flex flex-col gap-1"
                  >
                    {visibleItems.map((item) => {
                      const orbit = item.orbit ? orbitMap.get(item.orbit) : undefined;
                      const preview =
                        item.dna === 'secret'
                          ? t('dna.encryptedVaultRecord')
                          : stripMarkdownPreview(item.summary || item.body);
                      return (
                        <ContextMenuSurface
                          key={item.id}
                          entries={() => [
                            {
                              type: 'item',
                              id: 'arch-open',
                              label: t('common.open'),
                              icon: <PencilSimple className="w-3.5 h-3.5" />,
                              onSelect: () => handleOpenItem(item),
                            },
                            {
                              type: 'item',
                              id: 'arch-unarchive',
                              label: t('workspace.returnFromArchive'),
                              icon: <ArrowCounterClockwise className="w-3.5 h-3.5" />,
                              onSelect: () => void handleUnarchiveItem(item.id),
                            },
                            { type: 'separator', id: 'arch-sep' },
                            {
                              type: 'item',
                              id: 'arch-trash',
                              label: t('workspace.moveToTrash'),
                              icon: <Trash className="w-3.5 h-3.5" />,
                              danger: true,
                              onSelect: () => void handleDeleteItem(item.id),
                            },
                          ]}
                        >
                          <div
                            data-testid={`archive-row-${item.id}`}
                            onClick={() => handleOpenItem(item)}
                            className="k-list-row flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <Archive className="w-3.5 h-3.5 text-[var(--k-ink-muted)] shrink-0" />
                                <span className="text-[13.5px] font-medium text-[var(--k-ink-primary)] truncate">
                                  {item.title || t('common.noTitle')}
                                </span>
                                {orbit ? (
                                  <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--k-ink-muted)] shrink-0">
                                    <SectionIcon name={orbit.icon} className="w-3 h-3 opacity-80" color={orbit.color} />
                                    <span>{orbit.name}</span>
                                  </span>
                                ) : null}
                              </div>
                              {preview ? (
                                <div className="text-[12px] text-[var(--k-ink-secondary)] truncate">
                                  {preview}
                                </div>
                              ) : null}
                            </div>

                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1.5 shrink-0"
                            >
                              <button
                                type="button"
                                data-testid={`archive-restore-${item.id}`}
                                onClick={() => void handleUnarchiveItem(item.id)}
                                className="k-btn-subtle h-8 px-3 text-[12px] font-medium text-[var(--k-ink-primary)] cursor-pointer"
                              >
                                <ArrowCounterClockwise className="w-3.5 h-3.5 text-[var(--k-accent)]" />
                                <span>{t('workspace.returnFromArchive')}</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`archive-trash-${item.id}`}
                                onClick={() => void handleDeleteItem(item.id)}
                                className="k-btn-subtle h-8 px-2.5 text-[12px] hover:!bg-[var(--k-danger-soft)] hover:!text-[var(--k-danger)] cursor-pointer"
                              >
                                <Trash className="w-3.5 h-3.5" />
                                <span>{t('workspace.toTrashShort')}</span>
                              </button>
                            </div>
                          </div>
                        </ContextMenuSurface>
                      );
                    })}
                  </div>
                ) : effectiveLayoutMode === 'list' && showFeedToolbar ? (
                  <div
                    key="feed-list"
                    ref={feedListAnimRef}
                    data-testid="feed-list-container"
                    className="flex flex-col gap-0.5"
                  >
                    {renderedItems.map((item) => (
                      <div key={item.id}>
                        <MemoryCardRouter
                          item={item}
                          orbit={item.orbit ? orbitMap.get(item.orbit) : undefined}
                          orbits={orbits}
                          focusBoards={boards}
                          compactList
                          vaultLocked={vaultLocked}
                          wipeSeconds={wipeSeconds}
                          selected={selectedIdSet.has(item.id)}
                          selectionMode={hasSelectionActive}
                          onToggleSelect={handleToggleSelect}
                          onOpenStudio={handleOpenItem}
                          onQuickLook={handleQuickLook}
                          onHoverItem={handleHoverItem}
                          onOpenSecretSheet={handleOpenItem}
                          onOpenShotLightbox={handleOpenShotLightbox}
                          onDelete={handleDeleteItem}
                          onTogglePin={handleTogglePin}
                          onToggleMute={handleToggleMute}
                          onToggleNotesHub={handleToggleNotesHub}
                          onMoveToOrbit={handleMoveToOrbit}
                          onMoveToBoard={handleMoveToBoard}
                          onDuplicate={handleDuplicateItem}
                          onExportMarkdown={handleExportMarkdown}
                          onUnlockVaultRequest={handleUnlockVaultRequest}
                          onToggleMarkdownTask={handleToggleMarkdownTask}
                          onToggleVoiceAction={handleToggleVoiceAction}
                        />
                      </div>
                    ))}
                  </div>
                ) : nav.type === 'secrets' ? (
                  <div
                    key="feed-secrets"
                    data-testid="vault-grid-container"
                    style={{ gap: 'var(--k-grid-gap)' }}
                    className="k-masonry grid grid-cols-1 @[560px]:grid-cols-2 @[880px]:grid-cols-3 items-start"
                  >
                    {renderedItems.map((item) => (
                      <MemoryCardRouter
                        key={item.id}
                        item={item}
                        orbit={item.orbit ? orbitMap.get(item.orbit) : undefined}
                        orbits={orbits}
                        focusBoards={boards}
                        vaultLocked={vaultLocked}
                        wipeSeconds={wipeSeconds}
                        selected={selectedIdSet.has(item.id)}
                        selectionMode={hasSelectionActive}
                        onToggleSelect={handleToggleSelect}
                        onOpenStudio={handleOpenItem}
                        onQuickLook={handleQuickLook}
                        onHoverItem={handleHoverItem}
                        onOpenSecretSheet={handleOpenItem}
                        onOpenShotLightbox={handleOpenShotLightbox}
                        onDelete={handleDeleteItem}
                        onTogglePin={handleTogglePin}
                        onToggleNotesHub={handleToggleNotesHub}
                        onMoveToOrbit={handleMoveToOrbit}
                        onMoveToBoard={handleMoveToBoard}
                        onDuplicate={handleDuplicateItem}
                        onExportMarkdown={handleExportMarkdown}
                        onUnlockVaultRequest={handleUnlockVaultRequest}
                        onToggleMarkdownTask={handleToggleMarkdownTask}
                        onToggleVoiceAction={handleToggleVoiceAction}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    key="feed-grid"
                    data-testid="feed-grid-container"
                    style={{ gridAutoRows: `${MASONRY_ROW_UNIT_PX}px`, columnGap: 'var(--k-grid-gap)' }}
                    className="k-masonry grid grid-cols-1 @[560px]:grid-cols-2 @[880px]:grid-cols-3 items-start"
                  >
                    {renderedItems.map((item) => (
                      <MasonryCardCell key={item.id}>
                        <MemoryCardRouter
                          item={item}
                          orbit={item.orbit ? orbitMap.get(item.orbit) : undefined}
                          orbits={orbits}
                          focusBoards={boards}
                          vaultLocked={vaultLocked}
                          wipeSeconds={wipeSeconds}
                          selected={selectedIdSet.has(item.id)}
                          selectionMode={hasSelectionActive}
                          onToggleSelect={handleToggleSelect}
                          onOpenStudio={handleOpenItem}
                          onQuickLook={handleQuickLook}
                          onHoverItem={handleHoverItem}
                          onOpenSecretSheet={handleOpenItem}
                          onOpenShotLightbox={handleOpenShotLightbox}
                          onDelete={handleDeleteItem}
                          onTogglePin={handleTogglePin}
                          onToggleMute={handleToggleMute}
                          onToggleNotesHub={handleToggleNotesHub}
                          onMoveToOrbit={handleMoveToOrbit}
                          onMoveToBoard={handleMoveToBoard}
                          onDuplicate={handleDuplicateItem}
                          onExportMarkdown={handleExportMarkdown}
                          onUnlockVaultRequest={handleUnlockVaultRequest}
                          onToggleMarkdownTask={handleToggleMarkdownTask}
                          onToggleVoiceAction={handleToggleVoiceAction}
                        />
                      </MasonryCardCell>
                    ))}
                  </div>
                )}
                {showFeedPaginationSentinel ? (
                  <div ref={setFeedSentinel} aria-hidden="true" className="h-4 w-full" />
                ) : null}
                </motion.div>
              </div>
            )}
            </motion.main>
            </AnimatePresence>
            </ContextMenuSurface>
            {/* Anchor to the workspace, outside the masked scroller. */}
            <BulkActionDock
              selectedIds={selectedIds}
              items={items}
              orbits={orbits}
              prefersReduced={Boolean(prefersReduced)}
              bulkOrbitMenuOpen={bulkOrbitMenuOpen}
              onBulkOrbitMenuOpenChange={setBulkOrbitMenuOpen}
              onOpenSynthesize={() => {
                setSynthesizeSeedIds(null);
                setSynthesizeOpen(true);
              }}
              onBulkMoveOrbit={handleBulkMoveOrbit}
              onBulkPin={handleBulkPin}
              onBulkMute={handleBulkMute}
              onBulkDelete={handleBulkDelete}
              onClearSelection={() => setSelectedIds([])}
            />
          </div>
        </div>
        </ScopedAccentContext.Provider>

        {mountAssistant ? (
          <MemoryAssistantDrawer
            open={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            onOpenCitation={(itemId, opts) => {
              if (!opts?.keepAssistantOpen) setAssistantOpen(false);
              void handleOpenItemById(itemId);
            }}
            onSynthesizeFound={(itemIds) => {
              setAssistantOpen(false);
              setSynthesizeSeedIds(itemIds);
              setSynthesizeOpen(true);
            }}
          />
        ) : null}
      </div>

      {/* Variant B — Serene Centered Wide Peek Modal rendered at top z-50 over full window (never clipped by sidebar) */}
      <ScopedAccentContext.Provider value={workspaceAccentStyle}>
        <AnimatePresence>
          {isNoteDocumentOpen && activeItem ? (
            <motion.div
              key="studio-document-modal-root"
              data-testid="studio-document-modal-root"
              style={workspaceAccentStyle}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 1 }}
              transition={{ duration: 0.17 }}
              className="k-no-drag fixed inset-0 z-50 flex items-center justify-center p-5 sm:p-6"
            >
              <motion.div
                data-testid="studio-document-backdrop"
                onClick={closeStudioCleanly}
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  transition: prefersReduced
                    ? { duration: 0.1 }
                    : { duration: 0.13, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  transition: prefersReduced
                    ? { duration: 0.08 }
                    : { duration: 0.16, ease: [0.36, 0, 0.55, 1] },
                }}
                style={{ transform: 'translateZ(0)' }}
                className={`k-modal-backdrop fixed inset-0 bg-[var(--k-bg-backdrop)] will-change-[opacity] ${
                  prefersReduced ? 'backdrop-blur-[4px]' : 'backdrop-blur-[10px]'
                }`}
              />

              <motion.div
                key="studio-document-canvas"
                data-testid="studio-document-canvas"
                role="dialog"
                aria-modal="true"
                aria-label={activeItem.title || t('dna.note')}
                initial={
                  prefersReduced
                    ? { opacity: 0 }
                    : { opacity: 0, y: 16, scale: 0.955 }
                }
                animate={
                  prefersReduced
                    ? { opacity: 1, transition: { duration: 0.12 } }
                    : {
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        transition: {
                          type: 'spring',
                          duration: 0.42,
                          bounce: 0.14,
                          opacity: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
                        },
                      }
                }
                exit={
                  prefersReduced
                    ? { opacity: 0, transition: { duration: 0.1 } }
                    : {
                        opacity: 0,
                        y: 8,
                        scale: 0.975,
                        transition: { duration: 0.16, ease: [0.36, 0, 0.55, 1] },
                      }
                }
                onClick={(e) => e.stopPropagation()}
                style={{ transformOrigin: '50% 44%' }}
                className={`k-sheet-surface relative z-10 overflow-hidden flex flex-col will-change-transform ${
                  studioExpandedModal
                    ? 'w-[min(1180px,96vw)] h-[min(93vh,960px)]'
                    : 'w-[min(860px,93vw)] h-[min(86vh,860px)]'
                }`}
              >
                <NoteStudio
                  item={activeItem}
                  isDraft={studioDraftMode}
                  orbits={orbits}
                  focusBoards={boards}
                  allItemsForLinks={items}
                  availableTags={allVaultTags}
                  soundEnabled={soundEnabled}
                  layoutMode="center"
                  presentation="modal"
                  expandedModal={studioExpandedModal}
                  onToggleExpandedModal={() => setStudioExpandedModal((v) => !v)}
                  onItemUpdated={handleStudioItemUpdated}
                  onDraftPersisted={handleStudioDraftPersisted}
                  onCancelDraft={handleStudioCancelDraft}
                  onSelectRelatedItem={handleStudioSelectRelated}
                  onDelete={async (id) => {
                    openItemReqRef.current += 1;
                    await handleDeleteItem(id);
                    setStudioOpen(false);
                  }}
                  onOpenShotLightbox={(shot) => setLightboxItem(shot)}
                  onRegisterClose={handleRegisterStudioClose}
                  onClose={handleStudioClose}
                />
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </ScopedAccentContext.Provider>

      {/* Right Inspector Sheet for Vault Secrets only */}
      <ScopedAccentContext.Provider value={workspaceAccentStyle}>
        <AnimatePresence>
          {isSecretSheetOpen && activeItem ? (
            <motion.div
              key="studio-secret-sheet-root"
              style={workspaceAccentStyle}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 z-50 flex justify-end"
            >
              <motion.div
                onClick={closeStudioCleanly}
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  transition: prefersReduced
                    ? { duration: 0.1 }
                    : { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  transition: prefersReduced
                    ? { duration: 0.08 }
                    : { duration: 0.13, ease: [0.32, 0.72, 0, 1] },
                }}
                style={{ transform: 'translateZ(0)' }}
                className={`k-modal-backdrop fixed inset-0 bg-[var(--k-bg-backdrop)] will-change-[opacity] ${
                  prefersReduced ? 'backdrop-blur-[2px]' : 'backdrop-blur-[6px]'
                }`}
              />

              <motion.div
                key="studio-secret-sheet"
                data-testid="studio-side-sheet"
                initial={
                  prefersReduced
                    ? { opacity: 0 }
                    : { opacity: 0, x: 32 }
                }
                animate={
                  prefersReduced
                    ? { opacity: 1 }
                    : {
                        opacity: 1,
                        x: 0,
                        transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                      }
                }
                exit={
                  prefersReduced
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        x: 24,
                        transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
                      }
                }
                style={{ width: '560px', maxWidth: '92vw' }}
                className="relative z-10 h-full bg-[var(--k-bg-surface-1)] border-l border-[var(--k-border-strong)] shadow-[var(--k-shadow-sheet)] flex flex-col overflow-hidden will-change-transform"
              >
                <SecretStudioSheet
                  item={activeItem}
                  orbits={orbits}
                  vaultLocked={vaultLocked}
                  wipeSeconds={wipeSeconds}
                  onUnlockRequest={() => setUnlockOpen(true)}
                  onUpdated={(updated) => setActiveItem(updated)}
                  onDelete={async (id) => {
                    openItemReqRef.current += 1;
                    await handleDeleteItem(id);
                    setStudioOpen(false);
                  }}
                  onClose={() => {
                    openItemReqRef.current += 1;
                    setStudioOpen(false);
                  }}
                />
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </ScopedAccentContext.Provider>

      {/* Section (Orbit / Board) Create & Customize Modal */}
      <ModalDialog
        open={Boolean(sectionEditor)}
        onOpenChange={(open) => {
          if (!open) setSectionEditor(null);
        }}
        title={
          sectionEditor
            ? sectionEditor.kind === 'orbit'
              ? sectionEditor.mode === 'create'
                ? t('nav.newSection')
                : t('nav.configureSection')
              : sectionEditor.mode === 'create'
                ? t('nav.newBoard')
                : t('nav.configureBoard')
            : ''
        }
        maxWidthClass="max-w-[500px]"
        topAligned
      >
        {sectionEditor ? (
          <form onSubmit={handleSaveSection} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-[var(--k-ink-secondary)]">
                {t('nav.sectionNameLabel')}
              </label>
              <input
                type="text"
                autoFocus
                data-testid="section-name-input"
                value={sectionEditor.name}
                onChange={(e) =>
                  setSectionEditor((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                placeholder={
                  sectionEditor.kind === 'orbit'
                    ? t('nav.sectionNamePlaceholder')
                    : t('nav.boardNamePlaceholder')
                }
                className="w-full h-9 px-3 rounded-[9px] bg-[var(--k-bg-surface-2)] border border-[var(--k-border-hairline)] focus:border-[var(--k-border-focus)] text-[13.5px] outline-none select-text"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-[var(--k-ink-secondary)]">
                {t('nav.sectionTriageHintLabel')}
              </label>
              <input
                type="text"
                value={sectionEditor.description}
                onChange={(e) =>
                  setSectionEditor((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev,
                  )
                }
                placeholder={t('nav.sectionTriageHintPlaceholder')}
                className="w-full h-9 px-3 rounded-[9px] bg-[var(--k-bg-surface-2)] border border-[var(--k-border-hairline)] focus:border-[var(--k-border-focus)] text-[13px] outline-none select-text"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[12px] font-medium text-[var(--k-ink-secondary)]">
                {t('nav.color')}
              </label>
              <div className="grid grid-cols-14 gap-2 py-0.5">
                {SECTION_COLOR_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      setSectionEditor((prev) => (prev ? { ...prev, color: hex } : prev))
                    }
                    className={`w-[22px] h-[22px] rounded-full transition-[scale,transform] duration-140 cursor-pointer flex items-center justify-center ${
                      sectionEditor.color === hex
                        ? 'ring-[1.5px] ring-[var(--k-ink-primary)] ring-offset-[1.5px] ring-offset-[var(--k-bg-surface-1)]'
                        : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={t('nav.pickColor', { hex })}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[12px] font-medium text-[var(--k-ink-secondary)]">
                {t('nav.icon')}
              </label>
              <div className="grid grid-cols-8 gap-1.5 max-h-[144px] overflow-y-auto p-1.5 rounded-[10px] bg-[var(--k-bg-surface-2)] border border-[var(--k-border-hairline)]">
                {SECTION_ICON_CHOICES.map((iconKey) => {
                  const selected = sectionEditor.icon === iconKey;
                  const iconLabels = getSectionIconLabels(locale);
                  const title = iconLabels[iconKey] ?? iconKey;
                  return (
                    <button
                      key={iconKey}
                      type="button"
                      title={title}
                      onClick={() =>
                        setSectionEditor((prev) => (prev ? { ...prev, icon: iconKey } : prev))
                      }
                      className={`h-9 rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--k-accent-soft)] ring-1 ring-[var(--k-accent)]'
                          : 'hover:bg-[var(--k-bg-surface-3)]'
                      }`}
                    >
                      <SectionIcon
                        name={iconKey}
                        color={selected ? sectionEditor.color : undefined}
                        className="w-[18px] h-[18px]"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSectionEditor(null)}
                className="k-interactive h-9 px-3.5 rounded-[9px] border border-[var(--k-border-hairline)] text-[13px] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={sectionSaving}
                data-testid="section-save-btn"
                className="k-interactive h-9 px-4 rounded-[9px] bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[13px] font-medium hover:bg-[var(--k-accent-hover)] cursor-pointer disabled:bg-[var(--k-bg-surface-3)] disabled:text-[var(--k-ink-muted)] disabled:hover:bg-[var(--k-bg-surface-3)] disabled:opacity-100 disabled:cursor-default"
              >
                {sectionEditor.mode === 'create' ? t('common.create') : t('common.save')}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Modals & Drawers */}
      <ScopedAccentContext.Provider value={workspaceAccentStyle}>
        {mountQuickLook ? (
          <QuickLookModal
            item={quickLookItem}
            itemsList={visibleItems}
            orbit={quickLookItem?.orbit ? orbitMap.get(quickLookItem.orbit) : undefined}
            onSelectItem={setQuickLookItem}
            onClose={() => setQuickLookItem(null)}
            onEditInStudio={(item) => handleOpenItem(item)}
            onTogglePin={(item) => void handleTogglePin(item)}
          />
        ) : null}

        {mountLightbox ? (
          <ShotLightbox
            item={lightboxItem}
            onClose={() => setLightboxItem(null)}
            onEditInStudio={(item) => {
              setLightboxItem(null);
              handleOpenItem(item);
            }}
            onSaveAnnotations={async (itemId, annotations) => {
              await window.kapsula.updateItem(itemId, { annotations });
            }}
          />
        ) : null}
      </ScopedAccentContext.Provider>

      {mountNewSecret ? (
        <Suspense fallback={null}>
          <NewSecretModal
            open={newSecretOpen}
            initialKind={newSecretKind}
            onOpenChange={setNewSecretOpen}
            onCreated={(created) => {
              setNewSecretOpen(false);
              handleOpenItem(created);
            }}
          />
        </Suspense>
      ) : null}

      {mountUnlock ? (
        <Suspense fallback={null}>
          <UnlockPinDialog
            open={unlockOpen}
            biometricAvailable={settings.biometricUnlockAvailable}
            biometricEnabled={settings.biometricUnlockEnabled}
            initialLockoutSec={settings.pinLockoutRemainingSec ?? 0}
            onOpenChange={(open) => {
              setUnlockOpen(open);
              if (!open) setPendingOpenNewSecretAfterUnlock(false);
            }}
            onUnlocked={() => {
              setUnlockOpen(false);
              void window.kapsula.getSettings().then(onSettingsUpdated);
              if (pendingOpenNewSecretAfterUnlock) {
                setPendingOpenNewSecretAfterUnlock(false);
                setNewSecretOpen(true);
              }
            }}
          />
        </Suspense>
      ) : null}

      {/* Permanent Purge Single Item Confirmation */}
      <ModalDialog
        open={Boolean(confirmPurgeItem)}
        onOpenChange={(open) => {
          if (!open && !trashActionBusy) setConfirmPurgeItem(null);
        }}
        title={t('workspace.confirmPurge.title')}
        subtitle={t('workspace.confirmPurge.subtitle')}
        maxWidthClass="max-w-[440px]"
      >
        <div className="p-5 flex flex-col gap-4">
          {confirmPurgeItem ? (
            <div className="rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--k-ink-primary)] truncate">
              {confirmPurgeItem.title || t('common.noTitle')}
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={() => setConfirmPurgeItem(null)}
              className="k-interactive h-9 px-3.5 rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] text-[13px] cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              data-testid="confirm-purge-item-btn"
              disabled={trashActionBusy}
              onClick={() => {
                if (confirmPurgeItem) void handlePurgeItem(confirmPurgeItem.id);
              }}
              className="k-interactive h-9 px-4 rounded-xl bg-[var(--k-danger)] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60"
            >
              {trashActionBusy ? t('common.deleting') : t('common.deleteForever')}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Empty Trash Confirmation */}
      <ModalDialog
        open={confirmEmptyTrashOpen}
        onOpenChange={(open) => {
          if (!open && !trashActionBusy) setConfirmEmptyTrashOpen(false);
        }}
        title={t('workspace.confirmEmptyTrash.title')}
        subtitle={t('workspace.confirmEmptyTrash.subtitle', { count: trashedItems.length })}
        maxWidthClass="max-w-[440px]"
      >
        <div className="p-5 flex flex-col gap-4">
          <div className="text-[12.5px] text-[var(--k-ink-secondary)] leading-relaxed">
            {t('workspace.confirmEmptyTrash.body')}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={trashActionBusy}
              onClick={() => setConfirmEmptyTrashOpen(false)}
              className="k-interactive h-9 px-3.5 rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] text-[13px] cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              data-testid="confirm-empty-trash-btn"
              disabled={trashActionBusy}
              onClick={() => void handleEmptyTrash()}
              className="k-interactive h-9 px-4 rounded-xl bg-[var(--k-danger)] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60"
            >
              {trashActionBusy ? t('workspace.confirmEmptyTrash.busy') : t('workspace.emptyTrashButton')}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Universal First-Run Onboarding (shown once on genuinely empty vault) */}
      {mountOnboarding ? (
        <Suspense fallback={null}>
          <OnboardingModal
            open={onboardingShouldOpen}
            settings={settings}
            onSettingsUpdated={onSettingsUpdated}
            onCompleted={({ openSync }) => {
              setOnboardingDismissed(true);
              void refreshAll();
              if (openSync) {
                setSettingsInitialTab('sync');
                setSettingsOpen(true);
              }
            }}
          />
        </Suspense>
      ) : null}

      {mountSettings ? (
        <SettingsModal
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          initialTab={settingsInitialTab}
          settings={settings}
          onSettingsUpdated={onSettingsUpdated}
          onRecoveryKeyVisibleChange={setRecoveryKeyVisible}
          onVaultChanged={() => {
            void refreshAll();
          }}
        />
      ) : null}

      {mountSynthesize ? (
        <ScopedAccentContext.Provider value={workspaceAccentStyle}>
          <Suspense fallback={null}>
            <SynthesizeNotesModal
              open={synthesizeOpen}
              onOpenChange={(open) => {
                setSynthesizeOpen(open);
                if (!open) setSynthesizeSeedIds(null);
              }}
              items={synthesizeItemsList}
              orbits={orbits}
              activeOrbitId={nav.type === 'orbit' ? nav.orbitId : null}
              activeFocusBoardId={nav.type === 'board' ? nav.boardId : null}
              onCreated={(created) => {
                setSelectedIds([]);
                setSynthesizeSeedIds(null);
                handleOpenItem(created);
              }}
            />
          </Suspense>
        </ScopedAccentContext.Provider>
      ) : null}

      {mountTriage ? (
        <Suspense fallback={null}>
          <SmartTriageModal
            open={triageOpen}
            onOpenChange={setTriageOpen}
            orbits={orbits}
            onApplied={() => {
              void refreshAll();
            }}
            onOpenAiSettings={() => {
              setTriageOpen(false);
              setSettingsInitialTab('ai');
              setSettingsOpen(true);
            }}
            onRequestMergeGroup={(group) => {
              setTriageOpen(false);
              setSynthesizeSeedIds(group.itemIds);
              setSynthesizeOpen(true);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
};
