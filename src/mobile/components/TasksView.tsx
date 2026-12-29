import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowSquareOut,
  Bell,
  BookmarkSimple,
  CalendarBlank,
  Check,
  CheckCircle,
  CheckSquare,
  Clock,
  Columns,
  DotsThree,
  FadersHorizontal,
  File,
  Flag,
  Flame,
  FolderOpen,
  FolderSimple,
  GlobeSimple,
  Hash,
  Lightning,
  LinkSimple,
  ListBullets,
  Microphone,
  NotePencil,
  Paperclip,
  PencilSimple,
  Plus,
  SquaresFour,
  Star,
  Tag,
  Target,
  Trash,
  Tray,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { SECTION_COLOR_PALETTE } from '@shared/constants';
import { matchesBilingualHaystack } from '@shared/bilingual-search';
import {
  TASK_FOLDER_COLOR_SWATCHES,
  TASK_LABEL_COLOR_SWATCHES,
  extractDomainFromUrl,
  formatTaskAttachmentSize,
  getScopedTaskLabels,
  isDoneColumn,
  normalizeTaskLinkUrl,
  normalizeTaskTag,
  sortColumnTasks,
} from '@shared/task-helpers';
import type {
  OrbitDef,
  TaskAttachment,
  TaskBoardColumn,
  TaskFolder,
  TaskLabel,
  TaskLink,
  TaskPriority,
  VaultItem,
  VaultTaskEntry,
} from '@shared/types';
import type { MobileDictKey } from '@shared/i18n/mobile-dict';
import { useMobileI18n } from '../lib/mobile-i18n';
import { unfurlMobileLink } from '../lib/mobile-link-unfurl';
import { mobileBridge } from '../native/bridge';
import { MobileVaultStore } from '../storage/mobile-store';
import { QUICK_SONA, SLIDE_SONA, SPRING_SOFT, SPRING_SONA } from './motion-primitives';
import { BottomSheet } from './BottomSheet';
import { ItemActionSheet, type ActionSheetEntry } from './ItemActionSheet';
import { MobileMediaImage } from './MobileMediaImage';
import { MobilePickerSheet, PickerTriggerChip } from './MobilePickerSheet';
import { SwipeableRow } from './SwipeableRow';

interface TasksViewProps {
  tasks: VaultTaskEntry[];
  items: VaultItem[];
  orbits: OrbitDef[];
  columns: TaskBoardColumn[];
  store?: MobileVaultStore | null;
  isExpanded: boolean;
  hingeRightOffsetPx?: number;
  searchQuery: string;
  selectedTaskId: string | null;
  onSelectTask: (id: string | null) => void;
  onToggleTask: (task: VaultTaskEntry) => Promise<void>;
  onAddQuickTask: (
    text: string,
    orbit?: string,
    dueAt?: number | null,
    columnId?: string,
    priority?: TaskPriority
  ) => Promise<void>;
  onEditTaskText: (task: VaultTaskEntry, nextText: string) => Promise<void>;
  onDeleteTask: (task: VaultTaskEntry) => Promise<void>;
  onMoveTaskOnBoard: (input: {
    itemId: string;
    taskKey: string;
    columnId: string;
    boardOrder: number;
  }) => Promise<void>;
  onUpdateTaskMeta: (input: {
    itemId: string;
    taskKey: string;
    priority?: TaskPriority;
    dueAt?: number | null;
    columnId?: string;
    orbit?: string | null;
    folderId?: string | null;
    notes?: string | null;
    attachments?: TaskAttachment[];
    links?: TaskLink[];
    tags?: string[];
    labelIds?: string[];
  }) => Promise<void>;
  onSaveColumns: (columns: TaskBoardColumn[]) => Promise<void>;
  onOpenNote: (itemId: string) => void;
  onCreateOrbit?: (name: string, color: string) => Promise<string>;
}

const TASKS_VIEW_MODE_KEY = 'kapsula_mobile_tasks_mode';
const BOARD_COL_ICONS_KEY = 'kapsula_mobile_board_col_icons';
const CHECK_CONFIRM_MS = 130;

type ColumnWithIcon = TaskBoardColumn & { icon?: string };

const COLUMN_ICON_MAP: Record<
  string,
  React.ComponentType<{
    className?: string;
    weight?: 'regular' | 'duotone' | 'bold' | 'fill';
    style?: React.CSSProperties;
  }>
> = {
  tray: Tray,
  flame: Flame,
  clock: Clock,
  check: CheckCircle,
  star: Star,
  flag: Flag,
  lightning: Lightning,
  folder: FolderSimple,
  bookmark: BookmarkSimple,
  sparkles: Target,
};

const COLUMN_ICON_OPTIONS: Array<{ id: string; labelKey: MobileDictKey }> = [
  { id: 'tray', labelKey: 'tasks.colIconInbox' },
  { id: 'flame', labelKey: 'tasks.colIconInProgress' },
  { id: 'clock', labelKey: 'tasks.colIconWaiting' },
  { id: 'check', labelKey: 'tasks.colIconDone' },
  { id: 'star', labelKey: 'tasks.colIconStar' },
  { id: 'flag', labelKey: 'tasks.colIconFlag' },
  { id: 'lightning', labelKey: 'tasks.colIconUrgent' },
  { id: 'folder', labelKey: 'tasks.colIconProject' },
  { id: 'bookmark', labelKey: 'tasks.colIconIdea' },
  { id: 'sparkles', labelKey: 'tasks.colIconFocus' },
  { id: 'none', labelKey: 'tasks.colIconDot' },
];

function readInitialViewMode(): 'list' | 'board' {
  try {
    return localStorage.getItem(TASKS_VIEW_MODE_KEY) === 'board' ? 'board' : 'list';
  } catch {
    return 'list';
  }
}

function readInitialShowColumnIcons(): boolean {
  try {
    return localStorage.getItem(BOARD_COL_ICONS_KEY) !== '0';
  } catch {
    return true;
  }
}

function resolveColumnIconId(col: ColumnWithIcon): string {
  const explicit = typeof col.icon === 'string' ? col.icon.trim() : '';
  if (explicit) return explicit;
  if (col.id === 'inbox') return 'tray';
  if (col.id === 'in_progress') return 'flame';
  if (col.id === 'waiting') return 'clock';
  if (col.id === 'done' || col.isDone) return 'check';
  return 'folder';
}

function normalizeTaskCompare(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/^[-*•]\s+\[[ xX]\]\s+/, '')
    .replace(/[«»"'`.,!?;:()\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PRIORITY_META: Record<
  TaskPriority,
  { labelKey: MobileDictKey; shortKey: MobileDictKey | null; color: string; bg: string }
> = {
  none: { labelKey: 'tasks.prioNone', shortKey: null, color: 'var(--k-ink-muted)', bg: 'transparent' },
  low: {
    labelKey: 'tasks.prioLow',
    shortKey: 'tasks.prioLow',
    color: 'var(--k-ink-secondary)',
    bg: 'color-mix(in srgb, var(--k-ink-secondary) 13%, transparent)',
  },
  medium: {
    labelKey: 'tasks.prioMedium',
    shortKey: 'tasks.prioMedium',
    color: 'var(--k-info)',
    bg: 'var(--k-info-soft)',
  },
  high: {
    labelKey: 'tasks.prioHigh',
    shortKey: 'tasks.prioHigh',
    color: 'var(--k-amber)',
    bg: 'var(--k-amber-soft)',
  },
  urgent: {
    labelKey: 'tasks.prioUrgent',
    shortKey: 'tasks.prioUrgent',
    color: 'var(--k-danger)',
    bg: 'var(--k-danger-soft)',
  },
};

const PRIORITY_OPTIONS: TaskPriority[] = ['none', 'low', 'medium', 'high', 'urgent'];

function getTaskKey(task: VaultTaskEntry): string {
  return task.taskKey ?? (task.sourceType === 'markdown' ? `md:${task.taskIndex}` : `va:${task.taskIndex}`);
}

function getEffectiveDueAt(task: VaultTaskEntry): number | null {
  return task.dueAt ?? task.remindAt ?? null;
}

function startOfTodayMs(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function buildPresetReminder(preset: 'none' | 'today' | 'tomorrow' | 'week'): number | null {
  if (preset === 'none') return null;
  const d = new Date();
  if (preset === 'today') {
    d.setHours(Math.max(d.getHours() + 2, 18), 0, 0, 0);
  } else if (preset === 'tomorrow') {
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
  } else {
    d.setDate(d.getDate() + 3);
    d.setHours(10, 0, 0, 0);
  }
  return d.getTime();
}

const AnimatedTaskCheck: React.FC<{ done: boolean; compact?: boolean }> = ({
  done,
  compact = false,
}) => {
  return (
    <motion.span
      animate={{ scale: done ? [1, 1.12, 1] : 1 }}
      transition={QUICK_SONA}
      className={`${
        compact ? 'w-5 h-5 rounded-[7px]' : 'w-[22px] h-[22px] rounded-[8px]'
      } flex items-center justify-center shrink-0 transition-[background-color,box-shadow,color] duration-[100ms] ease-out ${
        done
          ? 'bg-[var(--k-emerald)] text-white shadow-none'
          : 'bg-[var(--k-bg-surface-2)] shadow-[inset_0_0_0_1.5px_var(--k-border-strong)]'
      }`}
    >
      <svg viewBox="0 0 16 16" className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} fill="none">
        <motion.path
          d="M3.2 8.4L6.6 11.6L12.8 4.6"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }}
          transition={{ duration: 0.13, ease: [0.23, 1, 0.32, 1] }}
        />
      </svg>
    </motion.span>
  );
};

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  items,
  orbits,
  columns,
  store: storeProp,
  isExpanded,
  hingeRightOffsetPx = 0,
  searchQuery,
  selectedTaskId,
  onSelectTask,
  onToggleTask,
  onAddQuickTask,
  onEditTaskText,
  onDeleteTask,
  onMoveTaskOnBoard,
  onUpdateTaskMeta,
  onSaveColumns,
  onOpenNote,
  onCreateOrbit,
}) => {
  const { t, locale, formatReminderStamp, getColumnTitle } = useMobileI18n();
  const activeStore = storeProp ?? MobileVaultStore.getActiveInstance();

  const [viewMode, setViewMode] = useState<'list' | 'board'>(readInitialViewMode);
  const [filter, setFilter] = useState<'active' | 'all' | 'done'>('active');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [newTaskText, setNewTaskText] = useState('');
  const [composerFocused, setComposerFocused] = useState(false);
  const [quickDue, setQuickDue] = useState<'none' | 'today' | 'tomorrow'>('none');
  const [quickOrbit, setQuickOrbit] = useState('');
  const [orbitPickerOpen, setOrbitPickerOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  // Brief ~130ms in-place check confirmation before smooth height collapse
  const [confirmingDoneIds, setConfirmingDoneIds] = useState<Set<string>>(() => new Set());
  const confirmTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Tasks 2.5 mobile folders, labels, attachments, links & notes state
  const [taskFolders, setTaskFolders] = useState<TaskFolder[]>(() =>
    activeStore ? activeStore.listTaskFolders() : []
  );
  const [taskLabels, setTaskLabels] = useState<TaskLabel[]>(() =>
    activeStore ? activeStore.listTaskLabels() : []
  );
  const [folderFilter, setFolderFilter] = useState<'all' | 'inbox' | 'today' | `folder:${string}`>('all');
  const [labelFilterId, setLabelFilterId] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [folderSheetOpen, setFolderSheetOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<TaskFolder | null>(null);
  const [folderNameDraft, setFolderNameDraft] = useState('');
  const [folderColorDraft, setFolderColorDraft] = useState<string>(TASK_FOLDER_COLOR_SWATCHES[0]);

  const [notesDraft, setNotesDraft] = useState('');
  const [linkDraft, setLinkDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [newLabelOpen, setNewLabelOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState<string>(TASK_LABEL_COLOR_SWATCHES[5]!);
  const [previewImgSrc, setPreviewImgSrc] = useState<string | null>(null);
  const mobileAttachInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeStore) return;
    const syncLists = () => {
      setTaskFolders(activeStore.listTaskFolders());
      setTaskLabels(activeStore.listTaskLabels());
    };
    syncLists();
    return activeStore.subscribe(syncLists);
  }, [activeStore]);

  useEffect(() => {
    return () => {
      confirmTimersRef.current.forEach((tm) => clearTimeout(tm));
      confirmTimersRef.current.clear();
    };
  }, []);

  // Board state
  const [showColumnIcons, setShowColumnIcons] = useState<boolean>(readInitialShowColumnIcons);
  const [activeBoardColId, setActiveBoardColId] = useState<string>(columns[0]?.id ?? 'inbox');
  const [inlineAddColId, setInlineAddColId] = useState<string | null>(null);
  const [inlineAddText, setInlineAddText] = useState('');
  const [moveColumnTask, setMoveColumnTask] = useState<VaultTaskEntry | null>(null);
  const [columnSheetOpen, setColumnSheetOpen] = useState(false);
  const [editingColumn, setEditingColumn] = useState<ColumnWithIcon | null>(null);
  const [colTitleDraft, setColTitleDraft] = useState('');
  const [colColorDraft, setColColorDraft] = useState(SECTION_COLOR_PALETTE[0]!);
  const [colIconDraft, setColIconDraft] = useState<string>('folder');

  // Expanded long-press pointer drag state
  const [draggingTask, setDraggingTask] = useState<{
    task: VaultTaskEntry;
    x: number;
    y: number;
    overColumnId: string | null;
  } | null>(null);
  const dragStateRef = useRef<{
    task: VaultTaskEntry;
    x: number;
    y: number;
    overColumnId: string | null;
  } | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const dragTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const columnRefs = useRef<Map<string, HTMLElement>>(new Map());
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const [actionTask, setActionTask] = useState<VaultTaskEntry | null>(null);
  const [editingText, setEditingText] = useState(false);
  const [editDraft, setEditDraft] = useState('');

  const orbitMap = useMemo(() => new Map(orbits.map((o) => [o.id, o])), [orbits]);
  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const colMap = useMemo(() => new Map(columns.map((c) => [c.id, c as ColumnWithIcon])), [columns]);
  const taskCountByItemId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tk of tasks) {
      counts.set(tk.itemId, (counts.get(tk.itemId) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);
  const selectedQuickOrbit = quickOrbit ? orbitMap.get(quickOrbit) ?? null : null;

  const isStandaloneSelfTask = (task: VaultTaskEntry): boolean => {
    if (task.sourceType !== 'markdown') return false;
    if ((taskCountByItemId.get(task.itemId) ?? 1) > 1) return false;
    const normTitle = normalizeTaskCompare(task.itemTitle || '');
    const normText = normalizeTaskCompare(task.text || '');
    if (!normTitle) return true;
    if (normTitle === normText) return true;
    if (normTitle.length >= 16 && normText.startsWith(normTitle)) return true;
    if (normText.length >= 16 && normTitle.startsWith(normText)) return true;
    if (
      normTitle.length >= 24 &&
      normText.length >= 24 &&
      normTitle.slice(0, 24) === normText.slice(0, 24)
    ) {
      return true;
    }
    const parent = itemMap.get(task.itemId);
    if (parent?.body) {
      const nonEmptyLines = parent.body
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (nonEmptyLines.length === 1 && /^[-*•]\s+\[[ xX]\]\s+/.test(nonEmptyLines[0]!)) {
        return true;
      }
    }
    return false;
  };

  const toggleShowColumnIcons = () => {
    setShowColumnIcons((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(BOARD_COL_ICONS_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const renderColumnGlyph = (col: ColumnWithIcon, sizeClass = 'w-4 h-4') => {
    const iconId = resolveColumnIconId(col);
    const IconComp = showColumnIcons && iconId !== 'none' ? COLUMN_ICON_MAP[iconId] : undefined;
    if (IconComp) {
      return (
        <IconComp
          weight="duotone"
          className={`${sizeClass} shrink-0`}
          style={{ color: col.color }}
        />
      );
    }
    return (
      <span
        className="w-2.5 h-2.5 rounded-full shrink-0"
        style={{ background: col.color }}
      />
    );
  };

  const setPersistedViewMode = (next: 'list' | 'board') => {
    toast.dismiss();
    setViewMode(next);
    try {
      localStorage.setItem(TASKS_VIEW_MODE_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    toast.dismiss();
  }, [folderFilter, filter]);

  useEffect(() => {
    if (columns.length > 0 && !columns.some((c) => c.id === activeBoardColId)) {
      setActiveBoardColId(columns[0]!.id);
    }
  }, [columns, activeBoardColId]);

  useEffect(() => {
    return () => {
      if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    };
  }, []);

  const [optimisticToggleMap, setOptimisticToggleMap] = useState<
    Record<string, { done: boolean; columnId?: string }>
  >({});
  const inFlightToggleSeqRef = useRef<Map<string, number>>(new Map());
  const toggleSeqCounterRef = useRef(0);

  useEffect(() => {
    setOptimisticToggleMap((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      let changed = false;
      const next: Record<string, { done: boolean; columnId?: string }> = {};
      for (const id of keys) {
        if (inFlightToggleSeqRef.current.has(id)) {
          next[id] = prev[id]!;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [tasks]);

  const effectiveTasks = useMemo(() => {
    if (Object.keys(optimisticToggleMap).length === 0) return tasks;
    return tasks.map((tk) => {
      const patch = optimisticToggleMap[tk.id];
      return patch ? { ...tk, ...patch } : tk;
    });
  }, [tasks, optimisticToggleMap]);

  const tasksRef = useRef<VaultTaskEntry[]>(effectiveTasks);
  tasksRef.current = effectiveTasks;

  const activeCustomFolderId = folderFilter.startsWith('folder:')
    ? folderFilter.slice('folder:'.length)
    : null;
  const folderMap = useMemo(() => new Map(taskFolders.map((f) => [f.id, f])), [taskFolders]);
  const labelMap = useMemo(() => new Map(taskLabels.map((l) => [l.id, l])), [taskLabels]);

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tk of effectiveTasks) {
      if (!tk.done && tk.folderId) {
        map.set(tk.folderId, (map.get(tk.folderId) ?? 0) + 1);
      }
    }
    return map;
  }, [effectiveTasks]);

  const scopedMobileLabels = useMemo(
    () =>
      getScopedTaskLabels(taskLabels, {
        orbitId: sectionFilter !== 'all' && sectionFilter !== '__none__' ? sectionFilter : null,
        folderId: activeCustomFolderId,
      }),
    [taskLabels, sectionFilter, activeCustomFolderId]
  );

  const visibleMobileTags = useMemo(() => {
    const set = new Set<string>();
    for (const tk of effectiveTasks) {
      if (activeCustomFolderId && tk.folderId !== activeCustomFolderId) continue;
      for (const tg of tk.tags ?? []) set.add(tg);
    }
    return Array.from(set).sort();
  }, [effectiveTasks, activeCustomFolderId]);

  const searchFilteredTasks = useMemo(() => {
    const q = searchQuery.trim();
    const todayEnd = startOfTodayMs() + 86_400_000;
    return effectiveTasks.filter((tItem) => {
      if (folderFilter === 'inbox' && tItem.folderId) return false;
      if (folderFilter === 'today') {
        const due = getEffectiveDueAt(tItem);
        if (tItem.done || due === null || due >= todayEnd) return false;
      }
      if (activeCustomFolderId && tItem.folderId !== activeCustomFolderId) return false;
      if (labelFilterId && !(tItem.labelIds ?? []).includes(labelFilterId)) return false;
      if (tagFilter && !(tItem.tags ?? []).includes(tagFilter)) return false;
      if (sectionFilter === '__none__' && tItem.orbit) return false;
      if (sectionFilter !== 'all' && sectionFilter !== '__none__' && tItem.orbit !== sectionFilter) {
        return false;
      }
      if (priorityFilter !== 'all' && (tItem.priority ?? 'none') !== priorityFilter) {
        return false;
      }
      if (q) {
        const extra = [
          tItem.notes ?? '',
          ...(tItem.tags ?? []),
          ...(tItem.attachments ?? []).map((a) => a.originalName),
          ...(tItem.links ?? []).map((l) => `${l.title ?? ''} ${l.domain ?? ''}`),
        ].join(' ');
        if (!matchesBilingualHaystack(`${tItem.text} ${tItem.itemTitle} ${extra}`, q)) {
          return false;
        }
      }
      return true;
    });
  }, [
    effectiveTasks,
    searchQuery,
    folderFilter,
    activeCustomFolderId,
    labelFilterId,
    tagFilter,
    sectionFilter,
    priorityFilter,
  ]);

  const filteredTasks = useMemo(() => {
    return searchFilteredTasks.filter((tk) => {
      if (confirmingDoneIds.has(tk.id)) return true;
      if (filter === 'active' && tk.done) return false;
      if (filter === 'done' && !tk.done) return false;
      return true;
    });
  }, [searchFilteredTasks, filter, confirmingDoneIds]);

  const tasksByColumn = useMemo(() => {
    const map = new Map<string, VaultTaskEntry[]>();
    for (const col of columns) {
      map.set(col.id, []);
    }
    const defaultColId =
      columns.find((c) => !c.isDone && c.id !== 'done')?.id ?? columns[0]?.id ?? 'inbox';
    const doneColId = columns.find((c) => c.isDone || c.id === 'done')?.id ?? 'done';

    for (const task of searchFilteredTasks) {
      let colId = task.columnId;
      if (!colId || !map.has(colId)) {
        colId = task.done ? doneColId : defaultColId;
      }
      if (!map.has(colId)) {
        map.set(colId, []);
      }
      map.get(colId)!.push(task);
    }

    map.forEach((arr, colId) => {
      map.set(colId, sortColumnTasks(arr));
    });
    return map;
  }, [searchFilteredTasks, columns]);

  const groups = useMemo(() => {
    if (filter === 'done') {
      return filteredTasks.length > 0
        ? [{ key: 'done', label: t('tasks.groupDone'), color: 'var(--k-emerald)', items: filteredTasks }]
        : [];
    }
    const todayStart = startOfTodayMs();
    const tomorrowStart = todayStart + 86_400_000;
    const overdue: VaultTaskEntry[] = [];
    const today: VaultTaskEntry[] = [];
    const upcoming: VaultTaskEntry[] = [];
    const nodate: VaultTaskEntry[] = [];

    for (const itemTask of filteredTasks) {
      const due = getEffectiveDueAt(itemTask);
      if (!due) nodate.push(itemTask);
      else if (due < todayStart && !itemTask.done) overdue.push(itemTask);
      else if (due < tomorrowStart) today.push(itemTask);
      else upcoming.push(itemTask);
    }

    const out: Array<{ key: string; label: string; color?: string; items: VaultTaskEntry[] }> = [];
    if (overdue.length > 0)
      out.push({ key: 'overdue', label: t('tasks.groupOverdue'), color: 'var(--k-danger)', items: overdue });
    if (today.length > 0)
      out.push({ key: 'today', label: t('tasks.groupToday'), color: 'var(--k-accent)', items: today });
    if (upcoming.length > 0)
      out.push({ key: 'upcoming', label: t('tasks.groupUpcoming'), color: 'var(--k-amber)', items: upcoming });
    if (nodate.length > 0) out.push({ key: 'nodate', label: t('tasks.groupNoDate'), items: nodate });
    return out;
  }, [filteredTasks, filter, t]);

  // Never auto-select a task on Fold: show full spacious list/board at rest!
  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return null;
    return effectiveTasks.find((tk) => tk.id === selectedTaskId) ?? null;
  }, [effectiveTasks, selectedTaskId]);

  useEffect(() => {
    setEditingText(false);
    setEditDraft(selectedTask?.text ?? '');
    setNotesDraft(selectedTask?.notes ?? '');
    setLinkDraft('');
    setTagDraft('');
  }, [selectedTask?.id, selectedTask?.text, selectedTask?.notes]);

  const hasExtraFilters = Boolean(
    sectionFilter !== 'all' || priorityFilter !== 'all' || labelFilterId || tagFilter
  );

  const resetExtraFilters = () => {
    setSectionFilter('all');
    setPriorityFilter('all');
    setLabelFilterId(null);
    setTagFilter(null);
    setFilter('active');
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTaskText.trim();
    if (!clean || adding) return;
    setAdding(true);
    try {
      const targetDue = buildPresetReminder(quickDue);
      const targetCol = viewMode === 'board' ? activeBoardColId : undefined;
      if (activeCustomFolderId && activeStore) {
        await activeStore.addQuickTask(clean, quickOrbit, targetDue, targetCol, 'none', activeCustomFolderId);
      } else {
        await onAddQuickTask(clean, quickOrbit, targetDue, targetCol);
      }
      setNewTaskText('');
      mobileBridge.haptic('success');
      toast.success(t('tasks.added'));
    } finally {
      setAdding(false);
    }
  };

  const handleInlineAddInColumn = async (e: React.FormEvent, colId: string) => {
    e.preventDefault();
    const clean = inlineAddText.trim();
    if (!clean || adding) return;
    setAdding(true);
    try {
      if (activeCustomFolderId && activeStore) {
        await activeStore.addQuickTask(clean, quickOrbit, null, colId, 'none', activeCustomFolderId);
      } else {
        await onAddQuickTask(clean, quickOrbit, null, colId);
      }
      setInlineAddText('');
      setInlineAddColId(null);
      mobileBridge.haptic('success');
      toast.success(t('tasks.addedToCol'));
    } finally {
      setAdding(false);
    }
  };

  const openFolderCreate = () => {
    setEditingFolder(null);
    setFolderNameDraft('');
    setFolderColorDraft(TASK_FOLDER_COLOR_SWATCHES[taskFolders.length % TASK_FOLDER_COLOR_SWATCHES.length]!);
    setFolderSheetOpen(true);
  };

  const openFolderEdit = (folder: TaskFolder) => {
    setEditingFolder(folder);
    setFolderNameDraft(folder.name);
    setFolderColorDraft(folder.color);
    setFolderSheetOpen(true);
  };

  const handleSaveFolderForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = folderNameDraft.trim();
    if (!clean || !activeStore) return;
    if (editingFolder) {
      await activeStore.updateTaskFolder(editingFolder.id, { name: clean, color: folderColorDraft });
      toast.success(t('tasks.foldersUpdatedToast'));
    } else {
      const created = await activeStore.createTaskFolder({
        name: clean,
        color: folderColorDraft,
        icon: 'folder',
      });
      setFolderFilter(`folder:${created.id}`);
      toast.success(t('tasks.foldersCreatedToast'));
    }
    setFolderSheetOpen(false);
  };

  const handleDeleteFolder = async (folder: TaskFolder) => {
    if (!activeStore) return;
    await activeStore.deleteTaskFolder(folder.id);
    if (folderFilter === `folder:${folder.id}`) setFolderFilter('all');
    setFolderSheetOpen(false);
    toast(t('tasks.foldersDeletedToast'));
  };

  const handleMobileAttachFiles = async (task: VaultTaskEntry, filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const MAX_MOBILE_TASK_ATTACHMENT_BYTES = 48 * 1024 * 1024;
    const files = Array.from(filesList);
    try {
      const added: TaskAttachment[] = [];
      for (const file of files) {
        if (file.size > MAX_MOBILE_TASK_ATTACHMENT_BYTES) {
          toast.error(t('tasks.attachmentsTooLarge'));
          continue;
        }
        const buf = new Uint8Array(await file.arrayBuffer());
        if (buf.byteLength === 0) continue;
        if (buf.byteLength > MAX_MOBILE_TASK_ATTACHMENT_BYTES) {
          toast.error(t('tasks.attachmentsTooLarge'));
          continue;
        }
        if (activeStore) {
          const saved = await activeStore.saveTaskAttachment({
            fileName: file.name || 'file.bin',
            mimeType: file.type || 'application/octet-stream',
            bytes: buf,
          });
          added.push(saved);
        } else {
          const lowerMime = (file.type || '').toLowerCase();
          const lowerName = (file.name || '').toLowerCase();
          const isImg =
            lowerMime.startsWith('image/') && !lowerMime.includes('svg') && !lowerName.endsWith('.svg');
          added.push({
            id: `att_${Date.now().toString(36)}`,
            filename: file.name || 'file.bin',
            originalName: file.name || 'file.bin',
            mimeType: file.type || 'application/octet-stream',
            size: buf.byteLength,
            kind: isImg ? 'image' : 'file',
            addedAt: Date.now(),
          });
        }
      }
      if (added.length > 0) {
        const latestTask =
          activeStore
            ?.listVaultTasks()
            .find((x) => x.itemId === task.itemId && getTaskKey(x) === getTaskKey(task)) ??
          tasksRef.current.find((x) => x.id === task.id) ??
          task;
        await onUpdateTaskMeta({
          itemId: task.itemId,
          taskKey: getTaskKey(task),
          attachments: [...(latestTask.attachments ?? []), ...added],
        });
        mobileBridge.haptic('success');
        toast.success(t('tasks.attachmentsAddedToast'));
      }
    } catch {
      toast.error(t('tasks.attachmentsErr'));
    }
  };

  const handleMobileAddLink = async (task: VaultTaskEntry) => {
    const normalized = normalizeTaskLinkUrl(linkDraft);
    if (!normalized) {
      toast.error(t('tasks.linksInvalidUrl'));
      return;
    }
    const taskKey = getTaskKey(task);
    const prev = task.links ?? [];
    if (prev.some((l) => l.url === normalized)) {
      setLinkDraft('');
      return;
    }
    const domain = extractDomainFromUrl(normalized);
    const id = `lnk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const initial: TaskLink = { id, url: normalized, title: domain, domain, addedAt: Date.now() };
    setLinkDraft('');
    const nextLinks = [...prev, initial];
    await onUpdateTaskMeta({
      itemId: task.itemId,
      taskKey,
      links: nextLinks,
    });
    mobileBridge.haptic('light');
    toast.success(t('tasks.linksAddedToast'));

    void unfurlMobileLink(normalized, locale)
      .then((res) => {
        if (!res?.title) return;
        const latestTask =
          activeStore
            ?.listVaultTasks()
            .find((x) => x.itemId === task.itemId && getTaskKey(x) === taskKey) ??
          tasksRef.current.find((x) => x.id === task.id);
        const latestLinks = latestTask?.links ?? nextLinks;
        if (!latestLinks.some((l) => l.id === id)) return;
        const enriched = latestLinks.map((l) =>
          l.id === id ? { ...l, title: res.title, domain: res.domain || l.domain } : l
        );
        return onUpdateTaskMeta({
          itemId: task.itemId,
          taskKey,
          links: enriched,
        });
      })
      .catch(() => {});
  };

  const renderMobileRichBadges = (task: VaultTaskEntry) => {
    const folder =
      task.folderId && task.folderId !== activeCustomFolderId ? folderMap.get(task.folderId) : null;
    const lbls = (task.labelIds ?? [])
      .map((id) => labelMap.get(id))
      .filter((l): l is TaskLabel => Boolean(l));
    const tags = task.tags ?? [];
    const attCount = task.attachments?.length ?? 0;
    const linkCount = task.links?.length ?? 0;
    if (!folder && lbls.length === 0 && tags.length === 0 && attCount === 0 && linkCount === 0) {
      return null;
    }
    return (
      <>
        {folder ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-[var(--ink)]"
            style={{ background: `color-mix(in srgb, ${folder.color} 15%, transparent)` }}
          >
            <FolderOpen className="w-3 h-3 shrink-0" style={{ color: folder.color }} />
            <span className="truncate max-w-[96px]">{folder.name}</span>
          </span>
        ) : null}
        {lbls.slice(0, 2).map((lbl) => (
          <span
            key={lbl.id}
            style={{ backgroundColor: `${lbl.color}20`, color: lbl.color }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: lbl.color }} />
            <span>{lbl.name}</span>
          </span>
        ))}
        {tags.slice(0, 2).map((tg) => (
          <span
            key={tg}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] text-[11px] text-[var(--ink-2)]"
          >
            <Hash className="w-2.5 h-2.5 opacity-70" />
            {tg}
          </span>
        ))}
        {attCount > 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] text-[11px] text-[var(--ink-2)] tabular-nums">
            <Paperclip className="w-3 h-3 text-[var(--k-accent)]" />
            {attCount}
          </span>
        ) : null}
        {linkCount > 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] text-[11px] text-[var(--ink-2)] tabular-nums">
            <LinkSimple className="w-3 h-3 text-[var(--k-info)]" />
            {linkCount}
          </span>
        ) : null}
      </>
    );
  };

  const scheduleConfirmHold = (taskId: string) => {
    const existing = confirmTimersRef.current.get(taskId);
    if (existing) clearTimeout(existing);
    setConfirmingDoneIds((prev) => {
      const next = new Set(prev);
      next.add(taskId);
      return next;
    });
    const timer = setTimeout(() => {
      confirmTimersRef.current.delete(taskId);
      setConfirmingDoneIds((prev) => {
        if (!prev.has(taskId)) return prev;
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }, CHECK_CONFIRM_MS);
    confirmTimersRef.current.set(taskId, timer);
  };

  const clearConfirmHold = (taskId: string) => {
    const existing = confirmTimersRef.current.get(taskId);
    if (existing) {
      clearTimeout(existing);
      confirmTimersRef.current.delete(taskId);
    }
    setConfirmingDoneIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
  };

  const handleToggleWithToast = (task: VaultTaskEntry) => {
    const wasDone = task.done;
    const nextDone = !wasDone;
    const doneColId = columns.find((c) => c.isDone || c.id === 'done')?.id ?? 'done';
    const defaultColId =
      columns.find((c) => !c.isDone && c.id !== 'done')?.id ?? columns[0]?.id ?? 'inbox';
    const prevColId =
      task.columnId && task.columnId !== doneColId ? task.columnId : defaultColId;
    const seq = ++toggleSeqCounterRef.current;

    if (nextDone && viewMode === 'list' && filter === 'active') {
      scheduleConfirmHold(task.id);
    } else if (!nextDone) {
      clearConfirmHold(task.id);
    }

    inFlightToggleSeqRef.current.set(task.id, seq);
    setOptimisticToggleMap((prev) => ({
      ...prev,
      [task.id]: {
        done: nextDone,
        columnId: nextDone ? doneColId : prevColId,
      },
    }));

    mobileBridge.haptic(wasDone ? 'light' : 'success');
    void onToggleTask(task)
      .then(() => {
        if (inFlightToggleSeqRef.current.get(task.id) === seq) {
          inFlightToggleSeqRef.current.delete(task.id);
        }
      })
      .catch(() => {
        clearConfirmHold(task.id);
        if (inFlightToggleSeqRef.current.get(task.id) === seq) {
          inFlightToggleSeqRef.current.delete(task.id);
          setOptimisticToggleMap((prev) => {
            const next = { ...prev };
            delete next[task.id];
            return next;
          });
        }
      });

    if (!wasDone) {
      toast(t('tasks.completedToast'), {
        duration: 4500,
        action: {
          label: t('common.undo'),
          onClick: () => {
            clearConfirmHold(task.id);
            const undoSeq = ++toggleSeqCounterRef.current;
            inFlightToggleSeqRef.current.set(task.id, undoSeq);
            setOptimisticToggleMap((prev) => ({
              ...prev,
              [task.id]: {
                done: false,
                columnId: prevColId,
              },
            }));
            void onToggleTask({ ...task, done: true })
              .then(() => {
                if (inFlightToggleSeqRef.current.get(task.id) === undoSeq) {
                  inFlightToggleSeqRef.current.delete(task.id);
                }
              })
              .catch(() => {
                if (inFlightToggleSeqRef.current.get(task.id) === undoSeq) {
                  inFlightToggleSeqRef.current.delete(task.id);
                  setOptimisticToggleMap((prev) => {
                    const next = { ...prev };
                    delete next[task.id];
                    return next;
                  });
                }
              });
          },
        },
      });
    }
  };

  const handleQuickSchedule = async (
    task: VaultTaskEntry,
    preset: 'today' | 'tomorrow' | 'week' | 'clear'
  ) => {
    const nextDue = preset === 'clear' ? null : buildPresetReminder(preset);
    await onUpdateTaskMeta({
      itemId: task.itemId,
      taskKey: getTaskKey(task),
      dueAt: nextDue,
    });
    mobileBridge.haptic('light');
    toast(nextDue ? t('tasks.dueUpdated') : t('tasks.dueCleared'));
  };

  const handleMoveToColumn = async (task: VaultTaskEntry, targetColId: string) => {
    const colTasks = tasksByColumn.get(targetColId) ?? [];
    const maxOrder = colTasks.reduce((m, itemTask) => Math.max(m, itemTask.boardOrder ?? 0), 0);
    await onMoveTaskOnBoard({
      itemId: task.itemId,
      taskKey: getTaskKey(task),
      columnId: targetColId,
      boardOrder: maxOrder + 1000,
    });
    mobileBridge.haptic('success');
    const colObj = colMap.get(targetColId);
    const colName = colObj ? getColumnTitle(colObj) : t('tasks.colFallback');
    toast.success(t('tasks.movedToCol', { title: colName }));
  };

  const getNextColumnId = (currentColId?: string): string | null => {
    if (columns.length <= 1) return null;
    const idx = columns.findIndex((c) => c.id === currentColId);
    const nextIdx = idx < 0 ? 1 : (idx + 1) % columns.length;
    return columns[nextIdx]?.id ?? null;
  };

  const scrollToBoardColumn = (colId: string) => {
    setActiveBoardColId(colId);
    const el = columnRefs.current.get(colId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
    }
  };

  const handleMoveToColumnRef = useRef(handleMoveToColumn);
  handleMoveToColumnRef.current = handleMoveToColumn;

  // Expanded Fold pointer long-press drag & drop
  const startBoardCardPointerDown = (e: React.PointerEvent, task: VaultTaskEntry) => {
    if (!isExpanded || e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('button, input')) return;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    const startX = e.clientX;
    const startY = e.clientY;
    dragTimerRef.current = setTimeout(() => {
      mobileBridge.haptic('medium');
      const nextDrag = {
        task,
        x: startX,
        y: startY,
        overColumnId: task.columnId ?? columns[0]?.id ?? null,
      };
      dragStateRef.current = nextDrag;
      setDraggingTask(nextDrag);
    }, 260);
  };

  const isDraggingTask = Boolean(draggingTask);

  useEffect(() => {
    if (!isDraggingTask) return;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.touchAction = 'none';
    const onTouchMove = (ev: TouchEvent) => {
      ev.preventDefault();
    };
    const onMove = (ev: PointerEvent) => {
      const current = dragStateRef.current;
      if (!current) return;
      let overId: string | null = null;
      columnRefs.current.forEach((el, colId) => {
        const rect = el.getBoundingClientRect();
        if (
          ev.clientX >= rect.left &&
          ev.clientX <= rect.right &&
          ev.clientY >= rect.top &&
          ev.clientY <= rect.bottom
        ) {
          overId = colId;
        }
      });
      current.x = ev.clientX;
      current.y = ev.clientY;
      if (dragGhostRef.current) {
        dragGhostRef.current.style.transform = `translate3d(${ev.clientX - 120}px, ${ev.clientY - 24}px, 0) scale(1.02)`;
      }
      if (current.overColumnId !== overId) {
        current.overColumnId = overId;
        setDraggingTask({ ...current });
      }
    };
    const onUp = () => {
      const currentDrag = dragStateRef.current;
      dragStateRef.current = null;
      setDraggingTask(null);
      if (currentDrag?.overColumnId && currentDrag.overColumnId !== currentDrag.task.columnId) {
        void handleMoveToColumnRef.current(currentDrag.task, currentDrag.overColumnId);
      }
    };
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      document.body.style.touchAction = prevTouchAction;
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDraggingTask]);

  const cancelPendingDrag = (e?: React.PointerEvent) => {
    if (!dragTimerRef.current) return;
    if (e && dragOriginRef.current) {
      const dx = Math.abs(e.clientX - dragOriginRef.current.x);
      const dy = Math.abs(e.clientY - dragOriginRef.current.y);
      if (dx < 8 && dy < 8) return;
    }
    clearTimeout(dragTimerRef.current);
    dragTimerRef.current = null;
  };

  const openColumnCreate = () => {
    setEditingColumn(null);
    setColTitleDraft('');
    setColColorDraft(SECTION_COLOR_PALETTE[columns.length % SECTION_COLOR_PALETTE.length]!);
    setColIconDraft('folder');
    setColumnSheetOpen(true);
  };

  const openColumnEdit = (col: ColumnWithIcon) => {
    setEditingColumn(col);
    setColTitleDraft(getColumnTitle(col));
    setColColorDraft(col.color);
    setColIconDraft(resolveColumnIconId(col));
    setColumnSheetOpen(true);
  };

  const handleSaveColumnForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = colTitleDraft.trim();
    if (!clean) return;
    if (editingColumn) {
      const next = columns.map((c) =>
        c.id === editingColumn.id
          ? ({ ...c, title: clean, color: colColorDraft, icon: colIconDraft } as TaskBoardColumn)
          : c
      );
      await onSaveColumns(next);
      toast.success(t('tasks.colUpdated'));
    } else {
      const id = `col_${Date.now().toString(36)}`;
      const doneIdx = columns.findIndex((c) => c.isDone || c.id === 'done');
      const newCol: ColumnWithIcon = {
        id,
        title: clean,
        color: colColorDraft,
        icon: colIconDraft,
        order: doneIdx >= 0 ? doneIdx : columns.length,
      };
      const next = [...columns];
      if (doneIdx >= 0) next.splice(doneIdx, 0, newCol as TaskBoardColumn);
      else next.push(newCol as TaskBoardColumn);
      await onSaveColumns(next.map((c, idx) => ({ ...c, order: idx })));
      setActiveBoardColId(id);
      toast.success(t('tasks.colAdded'));
    }
    setColumnSheetOpen(false);
  };

  const handleDeleteColumn = async (col: TaskBoardColumn) => {
    if (col.isDone || col.id === 'done' || columns.length <= 2) {
      toast.error(t('tasks.colProtectedErr'));
      return;
    }
    const next = columns.filter((c) => c.id !== col.id).map((c, idx) => ({ ...c, order: idx }));
    await onSaveColumns(next);
    setColumnSheetOpen(false);
    toast(t('tasks.colDeletedToast'));
  };

  const buildTaskActions = (task: VaultTaskEntry): ActionSheetEntry[] => {
    const taskCol = colMap.get(task.columnId ?? '');
    return [
      {
        id: 'toggle',
        label: task.done ? t('tasks.actionReopen') : t('tasks.actionDone'),
        icon: <Check weight="bold" className="w-5 h-5" />,
        accent: !task.done,
        onSelect: () => handleToggleWithToast(task),
      },
      {
        id: 'move-column',
        label: t('tasks.actionMoveCol'),
        subtitle: taskCol ? getColumnTitle(taskCol) : t('tasks.colDefaultInbox'),
        icon: <Columns className="w-5 h-5" />,
        onSelect: () => setMoveColumnTask(task),
      },
      {
        id: 'edit',
        label: t('tasks.actionEditText'),
        icon: <PencilSimple className="w-5 h-5" />,
        onSelect: () => {
          onSelectTask(task.id);
          setEditDraft(task.text);
          setEditingText(true);
        },
      },
      {
        id: 'today',
        label: t('tasks.actionDueToday'),
        icon: <CalendarBlank className="w-5 h-5" />,
        onSelect: () => void handleQuickSchedule(task, 'today'),
      },
      {
        id: 'tomorrow',
        label: t('tasks.actionDueTomorrow'),
        icon: <Bell className="w-5 h-5" />,
        onSelect: () => void handleQuickSchedule(task, 'tomorrow'),
      },
      {
        id: 'open-note',
        label: t('tasks.actionOpenNote'),
        subtitle: task.itemTitle,
        icon: <ArrowSquareOut className="w-5 h-5" />,
        onSelect: () => onOpenNote(task.itemId),
      },
      {
        id: 'delete',
        label: t('tasks.actionDelete'),
        icon: <Trash className="w-5 h-5" />,
        danger: true,
        onSelect: () => {
          if (selectedTaskId === task.id) onSelectTask(null);
          void onDeleteTask(task);
        },
      },
    ];
  };

  const renderTaskDetail = (task: VaultTaskEntry) => {
    const parentItem = itemMap.get(task.itemId);
    const orbit = task.orbit ? orbitMap.get(task.orbit) : null;
    const due = getEffectiveDueAt(task);
    const currentCol = colMap.get(task.columnId ?? '') ?? columns[0];
    const priority = task.priority ?? 'none';

    return (
      <div className="p-4 space-y-3.5">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => handleToggleWithToast(task)}
            className="inline-flex items-center justify-center w-11 h-11 -ml-2 -mt-2 shrink-0 rounded-full"
            aria-label={task.done ? t('tasks.actionUncheck') : t('tasks.actionDone')}
          >
            <AnimatedTaskCheck done={task.done} />
          </button>
          <div className="min-w-0 flex-1">
            {editingText ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const clean = editDraft.trim();
                  if (!clean) return;
                  await onEditTaskText(task, clean);
                  setEditingText(false);
                  toast.success(t('tasks.updated'));
                }}
                className="space-y-2"
              >
                <input
                  type="text"
                  autoFocus
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  className="k-well w-full h-11 px-3.5 rounded-[14px] outline-none text-[16px] text-[var(--ink)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="k-cta-primary px-4 min-h-[40px] text-[13px] font-bold"
                  >
                    {t('common.save')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditDraft(task.text);
                      setEditingText(false);
                    }}
                    className="k-tap px-3.5 min-h-[40px] rounded-[13px] bg-[var(--well)] text-[13px] font-medium text-[var(--ink-2)]"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-start justify-between gap-1.5">
                <h3
                  className={`text-[17px] font-bold leading-snug pt-0.5 ${
                    task.done
                      ? 'line-through text-[var(--ink-3)]'
                      : 'text-[var(--ink)]'
                  }`}
                >
                  {task.text}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditDraft(task.text);
                    setEditingText(true);
                  }}
                  aria-label={t('tasks.editTextAria')}
                  className="k-tap inline-flex items-center justify-center w-11 h-11 -mr-2 -mt-2 rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] shrink-0"
                >
                  <PencilSimple className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 mt-1.5 flex-wrap min-w-0">
              {!isStandaloneSelfTask(task) ? (
                <button
                  type="button"
                  onClick={() => onOpenNote(task.itemId)}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--k-accent)] max-w-full min-w-0 overflow-hidden"
                >
                  {task.sourceType === 'voice_action' ? (
                    <Microphone className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <NotePencil className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{task.itemTitle}</span>
                </button>
              ) : null}
              {orbit ? (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium text-[var(--ink)]"
                  style={{ background: `color-mix(in srgb, ${orbit.color} 15%, transparent)` }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: orbit.color }}
                  />
                  {orbit.name}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Column Selector (flattened directly on detail pane surface — zero 4-layer box matryoshka) */}
        <div className="pt-3.5 border-t border-[var(--line)] space-y-2.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
              <Columns className="w-4 h-4 text-[var(--k-accent)]" />
              {t('tasks.boardColumnLabel')}
            </span>
            <span className="text-[var(--ink)] font-semibold">
              {currentCol ? getColumnTitle(currentCol) : t('tasks.colDefaultInbox')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {columns.map((col) => {
              const active = (task.columnId ?? columns[0]?.id) === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => void handleMoveToColumn(task, col.id)}
                  className={`k-tap inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[12px] text-[12.5px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--k-accent-soft)] text-[var(--ink)] font-semibold'
                      : 'bg-[var(--well)] text-[var(--ink-2)]'
                  }`}
                >
                  {renderColumnGlyph(col as ColumnWithIcon, 'w-3.5 h-3.5')}
                  {getColumnTitle(col)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Priority Picker */}
        <div className="pt-3.5 border-t border-[var(--line)] space-y-2.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
              <Flag className="w-4 h-4 text-[var(--k-accent)]" />
              {t('tasks.priorityLabel')}
            </span>
            <span className="text-[var(--ink)] font-semibold">
              {t(PRIORITY_META[priority].labelKey)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PRIORITY_OPTIONS.map((p) => {
              const meta = PRIORITY_META[p];
              const active = priority === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={async () => {
                    await onUpdateTaskMeta({
                      itemId: task.itemId,
                      taskKey: getTaskKey(task),
                      priority: p,
                    });
                    mobileBridge.haptic('light');
                  }}
                  className={`k-tap px-3 min-h-[38px] rounded-[12px] text-[12.5px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--k-accent-soft)] text-[var(--ink)] font-semibold'
                      : 'bg-[var(--well)] text-[var(--ink-2)]'
                  }`}
                  style={active && p !== 'none' ? { background: meta.bg, color: meta.color } : undefined}
                >
                  {p === 'none' || !meta.shortKey ? t('tasks.prioNoneShort') : t(meta.shortKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Per-Task Due Date Controls */}
        <div className="pt-3.5 border-t border-[var(--line)] space-y-2.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[var(--k-accent)]" />
              {t('tasks.dueLabel')}
            </span>
            <span className="text-[var(--ink)] font-semibold">
              {due ? formatReminderStamp(due) : t('tasks.dueNotSet')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'today', label: t('tasks.duePresetToday') },
                { id: 'tomorrow', label: t('tasks.duePresetTomorrow') },
                { id: 'week', label: t('tasks.duePresetIn3Days') },
                { id: 'clear', label: t('tasks.duePresetClear') },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => void handleQuickSchedule(task, btn.id)}
                className="k-tap min-h-[42px] rounded-[12px] bg-[var(--well)] text-[13px] font-medium text-[var(--ink)] hover:brightness-105"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Task Folder Selector */}
        {taskFolders.length > 0 ? (
          <div className="k-well rounded-[18px] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-[var(--k-accent)]" />
                {t('tasks.foldersLabel')}
              </span>
              <span className="text-[var(--ink)] font-semibold">
                {task.folderId
                  ? folderMap.get(task.folderId)?.name ?? t('tasks.foldersNoFolder')
                  : t('tasks.foldersNoFolder')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  await onUpdateTaskMeta({
                    itemId: task.itemId,
                    taskKey: getTaskKey(task),
                    folderId: null,
                  });
                  mobileBridge.haptic('light');
                }}
                className={`k-tap px-3 min-h-[38px] rounded-[12px] text-[12.5px] font-medium ${
                  !task.folderId
                    ? 'bg-[var(--k-accent-soft)] text-[var(--ink)] font-semibold'
                    : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                }`}
              >
                {t('tasks.foldersNoFolder')}
              </button>
              {taskFolders.map((fld) => {
                const active = task.folderId === fld.id;
                return (
                  <button
                    key={fld.id}
                    type="button"
                    onClick={async () => {
                      await onUpdateTaskMeta({
                        itemId: task.itemId,
                        taskKey: getTaskKey(task),
                        folderId: fld.id,
                      });
                      mobileBridge.haptic('light');
                    }}
                    className={`k-tap inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[12px] text-[12.5px] font-medium ${
                      active
                        ? 'bg-[var(--k-accent-soft)] text-[var(--ink)] font-semibold'
                        : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: fld.color }} />
                    <span>{fld.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Task Notes */}
        <div className="k-well rounded-[18px] p-3.5 space-y-2">
          <div className="text-[12.5px] font-medium text-[var(--ink-2)]">
            {t('tasks.notesLabel')}
          </div>
          <textarea
            data-testid="mobile-task-notes"
            value={notesDraft}
            rows={3}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={() => {
              const clean = notesDraft.trim();
              if (clean !== (task.notes ?? '').trim()) {
                void onUpdateTaskMeta({
                  itemId: task.itemId,
                  taskKey: getTaskKey(task),
                  notes: clean || null,
                });
              }
            }}
            placeholder={t('tasks.notesPlaceholder')}
            className="w-full rounded-[12px] px-3 py-2.5 bg-[var(--k-bg-surface-2)] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)] resize-none"
          />
        </div>

        {/* Scoped Labels & #Tags */}
        <div className="k-well rounded-[18px] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-[var(--k-accent)]" />
              {t('tasks.labelsTagsLabel')}
            </span>
            {activeStore ? (
              <button
                type="button"
                onClick={() => setNewLabelOpen((v) => !v)}
                className="k-tap px-2.5 min-h-[34px] rounded-[10px] bg-[var(--k-bg-surface-2)] text-[12px] font-medium text-[var(--ink)] inline-flex items-center gap-1"
              >
                <Plus weight="bold" className="w-3 h-3 text-[var(--k-accent)]" />
                {t('tasks.labelsAddBtn')}
              </button>
            ) : null}
          </div>

          {scopedMobileLabels.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {scopedMobileLabels.map((lbl) => {
                const active = (task.labelIds ?? []).includes(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={async () => {
                      const prev = task.labelIds ?? [];
                      const next = active ? prev.filter((id) => id !== lbl.id) : [...prev, lbl.id];
                      await onUpdateTaskMeta({
                        itemId: task.itemId,
                        taskKey: getTaskKey(task),
                        labelIds: next,
                      });
                      mobileBridge.haptic('light');
                    }}
                    style={
                      active
                        ? { backgroundColor: `${lbl.color}24`, color: lbl.color }
                        : undefined
                    }
                    className={`k-tap inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-full text-[12px] font-medium ${
                      active ? 'font-semibold' : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: lbl.color }} />
                    <span>{lbl.name}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {newLabelOpen && activeStore ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = newLabelName.trim();
                if (!clean) return;
                const created = await activeStore.createTaskLabel({
                  name: clean,
                  color: newLabelColor,
                  scopeOrbitId: task.orbit ?? null,
                  scopeFolderId: task.folderId ?? null,
                });
                setNewLabelName('');
                setNewLabelOpen(false);
                await onUpdateTaskMeta({
                  itemId: task.itemId,
                  taskKey: getTaskKey(task),
                  labelIds: [...(task.labelIds ?? []), created.id],
                });
                toast.success(t('tasks.labelsCreatedToast'));
              }}
              className="p-3 rounded-[14px] bg-[var(--k-bg-surface-2)] space-y-2.5"
            >
              <input
                type="text"
                value={newLabelName}
                onChange={(e) => setNewLabelName(e.target.value)}
                placeholder={t('tasks.labelsNamePlaceholder')}
                className="w-full h-10 px-3 rounded-[10px] bg-[var(--well)] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TASK_LABEL_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={hex}
                      onClick={() => setNewLabelColor(hex)}
                      style={{ background: hex }}
                      className={`w-6 h-6 rounded-full ${
                        newLabelColor === hex ? 'ring-2 ring-[var(--ink)] scale-110' : 'opacity-80'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={!newLabelName.trim()}
                  className="k-pill-raised px-3.5 min-h-[36px] text-[12.5px] font-semibold text-[var(--ink)] disabled:opacity-40 shrink-0"
                >
                  {t('tasks.labelsCreateBtn')}
                </button>
              </div>
            </form>
          ) : null}

          <div className="flex items-center gap-1.5 flex-wrap">
            {(task.tags ?? []).map((tg) => (
              <span
                key={tg}
                className="inline-flex items-center gap-1 h-8 pl-2.5 pr-1 rounded-full bg-[var(--k-bg-surface-2)] text-[12px] text-[var(--ink-2)]"
              >
                <Hash className="w-3 h-3 opacity-60" />
                <span>{tg}</span>
                <button
                  type="button"
                  aria-label={t('common.delete')}
                  onClick={() =>
                    void onUpdateTaskMeta({
                      itemId: task.itemId,
                      taskKey: getTaskKey(task),
                      tags: (task.tags ?? []).filter((x) => x !== tg),
                    })
                  }
                  className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--ink-3)]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = normalizeTaskTag(tagDraft);
                setTagDraft('');
                if (!clean || (task.tags ?? []).includes(clean)) return;
                void onUpdateTaskMeta({
                  itemId: task.itemId,
                  taskKey: getTaskKey(task),
                  tags: [...(task.tags ?? []), clean],
                });
              }}
            >
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                placeholder={t('tasks.tagsPlaceholder')}
                className="h-9 w-28 px-3 rounded-full bg-[var(--k-bg-surface-2)] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
              />
            </form>
          </div>
        </div>

        {/* File & Image Attachments */}
        <div className="k-well rounded-[18px] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5 min-w-0 truncate">
              <Paperclip className="w-4 h-4 text-[var(--k-accent)] shrink-0" />
              <span className="truncate">{t('tasks.attachmentsLabel')}</span>
            </span>
            <button
              type="button"
              data-testid="mobile-task-attach-btn"
              onClick={() => mobileAttachInputRef.current?.click()}
              className="k-tap px-2.5 min-h-[36px] rounded-[11px] bg-[var(--k-bg-surface-2)] text-[12px] font-medium text-[var(--ink)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UploadSimple className="w-3.5 h-3.5 text-[var(--k-accent)] shrink-0" />
              <span>{t('tasks.attachmentsAddBtn')}</span>
            </button>
          </div>
          <input
            ref={mobileAttachInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleMobileAttachFiles(task, e.target.files);
              e.currentTarget.value = '';
            }}
          />

          {(task.attachments ?? []).length === 0 ? (
            <div className="text-[12.5px] text-[var(--ink-3)]">{t('tasks.attachmentsEmpty')}</div>
          ) : (
            <div className="space-y-2">
              {(task.attachments ?? []).some((a) => a.kind === 'image') ? (
                <div className="flex flex-wrap gap-2">
                  {(task.attachments ?? [])
                    .filter((a) => a.kind === 'image')
                    .map((att) => (
                      <div
                        key={att.id}
                        className="relative w-[88px] h-[70px] rounded-xl overflow-hidden bg-[var(--k-bg-surface-2)]"
                      >
                        {activeStore ? (
                          <MobileMediaImage
                            localName={att.thumbFilename || att.filename}
                            ensureMediaUrl={(name) => activeStore.ensureMediaUrl(name)}
                            alt={att.originalName}
                            className="w-full h-full object-cover"
                            wrapperClassName="w-full h-full"
                            onImageClick={(src) => setPreviewImgSrc(src)}
                          />
                        ) : null}
                        <button
                          type="button"
                          aria-label={t('common.delete')}
                          onClick={async () => {
                            await onUpdateTaskMeta({
                              itemId: task.itemId,
                              taskKey: getTaskKey(task),
                              attachments: (task.attachments ?? []).filter((a) => a.id !== att.id),
                            });
                            toast(t('tasks.attachmentsRemovedToast'));
                          }}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white inline-flex items-center justify-center"
                        >
                          <X weight="bold" className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                </div>
              ) : null}

              {(task.attachments ?? [])
                .filter((a) => a.kind !== 'image')
                .map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-[var(--k-bg-surface-2)]"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        if (!activeStore) return;
                        const url = await activeStore.ensureMediaUrl(att.filename);
                        if (url) {
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = att.originalName;
                          a.click();
                        }
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <File className="w-4 h-4 text-[var(--k-accent)] shrink-0" />
                      <span className="text-[13px] font-medium text-[var(--ink)] truncate">
                        {att.originalName}
                      </span>
                      <span className="text-[11px] text-[var(--ink-3)] shrink-0 tabular-nums">
                        {formatTaskAttachmentSize(att.size, locale)}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={t('common.delete')}
                      onClick={async () => {
                        await onUpdateTaskMeta({
                          itemId: task.itemId,
                          taskKey: getTaskKey(task),
                          attachments: (task.attachments ?? []).filter((a) => a.id !== att.id),
                        });
                        toast(t('tasks.attachmentsRemovedToast'));
                      }}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ink-3)] shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Rich Links */}
        <div className="k-well rounded-[18px] p-3.5 space-y-2.5">
          <div className="text-[12.5px] font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
            <LinkSimple className="w-4 h-4 text-[var(--k-accent)]" />
            {t('tasks.linksLabel')}
          </div>
          {(task.links ?? []).map((lnk) => (
            <div
              key={lnk.id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-[var(--k-bg-surface-2)]"
            >
              <button
                type="button"
                onClick={() => void mobileBridge.openExternalUrl(lnk.url)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left"
              >
                <GlobeSimple className="w-4 h-4 text-[var(--k-accent)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-[var(--ink)] truncate">
                    {lnk.title || lnk.domain || lnk.url}
                  </div>
                  <div className="text-[11px] text-[var(--ink-3)] truncate">
                    {lnk.domain || extractDomainFromUrl(lnk.url)}
                  </div>
                </div>
              </button>
              <button
                type="button"
                aria-label={t('common.delete')}
                onClick={() =>
                  void onUpdateTaskMeta({
                    itemId: task.itemId,
                    taskKey: getTaskKey(task),
                    links: (task.links ?? []).filter((l) => l.id !== lnk.id),
                  })
                }
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ink-3)] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleMobileAddLink(task);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              data-testid="mobile-task-link-input"
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.target.value)}
              placeholder={t('tasks.linksPlaceholder')}
              className="flex-1 min-w-0 h-10 px-3 rounded-[12px] bg-[var(--k-bg-surface-2)] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
            />
            <button
              type="submit"
              disabled={!linkDraft.trim()}
              className="k-pill-raised px-3.5 min-h-[40px] rounded-[12px] text-[12.5px] font-semibold text-[var(--ink)] disabled:opacity-40 shrink-0"
            >
              {t('tasks.linksAddBtn')}
            </button>
          </form>
        </div>

        {parentItem?.body ? (
          <div className="k-well rounded-[18px] p-3.5 space-y-1.5">
            <div className="text-[12px] font-medium text-[var(--ink-3)]">
              {t('tasks.noteContextLabel')}
            </div>
            <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)] whitespace-pre-wrap line-clamp-6">
              {parentItem.body
                .replace(/^#{1,6}\s+/gm, '')
                .replace(/^(\s*)[-*•]\s+\[x\]\s+/gim, '$1☑ ')
                .replace(/^(\s*)[-*•]\s+\[\s\]\s+/gim, '$1☐ ')
                .trim()}
            </p>
          </div>
        ) : null}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenNote(task.itemId)}
            className="k-pill-raised flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-[14px] text-[14px] font-semibold text-[var(--ink)]"
          >
            <ArrowSquareOut className="w-4 h-4 text-[var(--k-accent)]" />
            {t('tasks.actionOpenNote')}
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectTask(null);
              void onDeleteTask(task);
            }}
            aria-label={t('tasks.actionDelete')}
            className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[14px] bg-[var(--well)] text-[var(--k-danger)]"
          >
            <Trash className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderBoardCard = (task: VaultTaskEntry, col: TaskBoardColumn) => {
    const orbit = task.orbit ? orbitMap.get(task.orbit) : null;
    const due = getEffectiveDueAt(task);
    const priority = task.priority ?? 'none';
    const priMeta = PRIORITY_META[priority];
    const nextColId = getNextColumnId(col.id);
    const nextCol = nextColId ? colMap.get(nextColId) : null;
    const isDraggingThis = draggingTask?.task.id === task.id;
    const isSelected = selectedTask?.id === task.id;

    return (
      <SwipeableRow
        key={task.id}
        disabled={Boolean(draggingTask)}
        onLongPress={isExpanded ? undefined : () => setActionTask(task)}
        leftAction={
          nextCol
            ? {
                label: getColumnTitle(nextCol),
                icon: <ArrowRight weight="bold" className="w-4 h-4" />,
                bgClass: 'bg-[var(--k-accent)]',
                tone: 'accent',
                onTrigger: () => void handleMoveToColumn(task, nextCol.id),
              }
            : undefined
        }
        rightAction={{
          label: t('common.delete'),
          icon: <Trash weight="fill" className="w-4 h-4" />,
          bgClass: 'bg-[var(--k-danger)]',
          tone: 'danger',
          onTrigger: () => {
            if (selectedTaskId === task.id) onSelectTask(null);
            void onDeleteTask(task);
          },
        }}
      >
        <div
          data-testid={`kanban-card-${task.id}`}
          onPointerDown={(e) => startBoardCardPointerDown(e, task)}
          onPointerMove={(e) => cancelPendingDrag(e)}
          onPointerUp={() => cancelPendingDrag()}
          onPointerCancel={() => cancelPendingDrag()}
          onClick={() => onSelectTask(task.id)}
          style={{
            background: 'var(--k-bg-surface-1)',
            boxShadow:
              isSelected && isExpanded
                ? 'var(--carve), 0 0 0 1.5px var(--k-accent)'
                : 'inset 0 1px 0 var(--line)',
          }}
          className={`rounded-2xl p-3 space-y-2 cursor-pointer transition-opacity ${
            isDraggingThis ? 'opacity-40' : 'opacity-100'
          }`}
        >
          <div className="flex items-start gap-1">
            <button
              type="button"
              role="checkbox"
              aria-checked={task.done}
              data-testid={`task-check-${task.id}`}
              onClick={(e) => {
                e.stopPropagation();
                handleToggleWithToast(task);
              }}
              aria-label={task.done ? t('tasks.actionUncheck') : t('tasks.actionDone')}
              className="inline-flex items-center justify-center w-11 h-11 -ml-2.5 -my-2.5 shrink-0 rounded-full"
            >
              <AnimatedTaskCheck done={task.done} compact />
            </button>
            <div
              className={`flex-1 min-w-0 text-[14px] leading-snug pt-0.5 ${
                task.done
                  ? 'line-through text-[var(--ink-3)]'
                  : 'text-[var(--ink)] font-medium'
              }`}
            >
              {task.text}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                mobileBridge.haptic('light');
                setActionTask(task);
              }}
              aria-label={t('tasks.actionsAria')}
              className="inline-flex items-center justify-center w-11 h-11 -mr-2.5 -my-2.5 rounded-full text-[var(--ink-3)] hover:text-[var(--ink)] shrink-0"
            >
              <DotsThree weight="bold" className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px] pl-7">
            {priority !== 'none' ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold"
                style={{ background: priMeta.bg, color: priMeta.color }}
              >
                <Flag weight="fill" className="w-2.5 h-2.5" />
                {priMeta.shortKey ? t(priMeta.shortKey) : ''}
              </span>
            ) : null}

            {due ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-medium">
                <CalendarBlank className="w-3 h-3" />
                {formatReminderStamp(due)}
              </span>
            ) : null}

            {orbit ? (
              <span
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-medium text-[var(--ink)]"
                style={{ background: `color-mix(in srgb, ${orbit.color} 15%, transparent)` }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: orbit.color }}
                />
                {orbit.name}
              </span>
            ) : null}

            {renderMobileRichBadges(task)}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 pl-7 min-w-0">
            {!isStandaloneSelfTask(task) ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenNote(task.itemId);
                }}
                className="flex-1 min-w-0 max-w-full inline-flex items-center gap-1 text-[11.5px] text-[var(--ink-3)] hover:text-[var(--k-accent)] overflow-hidden text-left"
              >
                <NotePencil className="w-3 h-3 shrink-0" />
                <span className="truncate">{task.itemTitle}</span>
              </button>
            ) : (
              <span className="flex-1 min-w-0" />
            )}

            <button
              type="button"
              data-testid={`kanban-move-chip-${task.id}`}
              onClick={(e) => {
                e.stopPropagation();
                mobileBridge.haptic('light');
                setMoveColumnTask(task);
              }}
              className="k-tap inline-flex items-center gap-1 px-2 min-h-[32px] rounded-lg text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] shrink-0"
            >
              <ArrowRight className="w-3 h-3 opacity-75 shrink-0" />
              <span>{t('tasks.moveShort')}</span>
            </button>
          </div>
        </div>
      </SwipeableRow>
    );
  };

  const activeCount = tasks.filter((itemTask) => !itemTask.done).length;
  const doneCount = tasks.length - activeCount;
  const showComposerExtras = composerFocused || newTaskText.trim().length > 0 || orbitPickerOpen;

  return (
    <div data-testid="mobile-tasks-view" className="flex h-full min-h-0">
      <div className="flex-1 min-w-0 flex flex-col h-full min-h-0">
        {/* Clean Sona Header: Row 1 (View + Status + Filter) & Row 2 (Folders) & Slim Composer */}
        <div className="px-3.5 pt-1.5 pb-2 space-y-2 shrink-0">
          {/* Row 1: Single slim borderless bar */}
          <div className="flex items-center justify-between gap-2">
            <LayoutGroup id="k-tasks-viewmode-toggle">
              <div className="inline-flex items-center gap-0.5 shrink-0">
                {(
                  [
                    { id: 'list', label: t('tasks.modeList'), icon: ListBullets, testId: 'tasks-view-list' },
                    { id: 'board', label: t('tasks.modeBoard'), icon: Columns, testId: 'tasks-view-board' },
                  ] as const
                ).map((m) => {
                  const active = viewMode === m.id;
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={m.testId}
                      aria-pressed={active}
                      onClick={() => {
                        mobileBridge.haptic('light');
                        setPersistedViewMode(m.id);
                      }}
                      className={`relative inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-[14px] text-[13.5px] font-semibold transition-colors ${
                        active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="k-tasks-viewmode-pill"
                          transition={SPRING_SONA}
                          style={{
                            background: 'var(--well)',
                            boxShadow: 'var(--carve)',
                          }}
                          className="pointer-events-none absolute inset-0 rounded-[14px]"
                        />
                      ) : null}
                      <Icon
                        weight={active ? 'bold' : 'regular'}
                        className={`w-4 h-4 relative z-10 ${active ? 'text-[var(--k-accent)]' : ''}`}
                      />
                      <span className="relative z-10">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>

            <div className="flex items-center gap-1 shrink-0">
              {viewMode === 'list' ? (
                <button
                  type="button"
                  onClick={() => {
                    mobileBridge.haptic('light');
                    setFilter((prev) => (prev === 'done' ? 'active' : 'done'));
                  }}
                  className={`k-tap inline-flex items-center px-3 min-h-[40px] rounded-[14px] text-[13px] font-semibold tabular-nums transition-colors ${
                    filter === 'done'
                      ? 'k-well text-[var(--k-emerald)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {filter === 'done'
                    ? t('tasks.filterDoneCount', { count: doneCount })
                    : filter === 'all'
                      ? t('tasks.filterAllCount', { count: tasks.length })
                      : t('tasks.filterActiveCount', { count: activeCount })}
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="kanban-toggle-icons-btn"
                  onClick={() => {
                    mobileBridge.haptic('light');
                    toggleShowColumnIcons();
                  }}
                  aria-pressed={showColumnIcons}
                  aria-label={t('tasks.iconsAria')}
                  title={t('tasks.iconsAria')}
                  className={`k-tap inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
                    showColumnIcons
                      ? 'k-well text-[var(--k-accent)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <SquaresFour weight={showColumnIcons ? 'duotone' : 'regular'} className="w-[18px] h-[18px]" />
                </button>
              )}

              <button
                type="button"
                data-testid="tasks-filter-toggle-btn"
                aria-pressed={filtersOpen || hasExtraFilters}
                aria-label={t('tasks.filterSectionAll')}
                onClick={() => {
                  mobileBridge.haptic('light');
                  setFiltersOpen((v) => !v);
                }}
                className={`k-tap relative inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
                  filtersOpen || hasExtraFilters
                    ? 'k-well text-[var(--ink)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                <FadersHorizontal className="w-[18px] h-[18px]" />
                {hasExtraFilters ? (
                  <span className="absolute top-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-[var(--k-accent)]" />
                ) : null}
              </button>
            </div>
          </div>

          {/* Row 2: Borderless Folders Strip in List View (Board uses Column Jump Strip as Row 2!) */}
          {viewMode === 'list' ? (
            <div
              data-testid="mobile-task-folders-strip"
              className="flex items-center gap-1 overflow-x-auto k-no-scrollbar k-scroll-fade-r pr-10"
            >
            {(
              [
                { id: 'all', label: t('tasks.foldersAll') },
                { id: 'inbox', label: t('tasks.foldersInbox') },
                { id: 'today', label: t('tasks.foldersToday') },
              ] as const
            ).map((smart) => {
              const active = folderFilter === smart.id;
              return (
                <button
                  key={smart.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    mobileBridge.haptic('light');
                    setFolderFilter(smart.id);
                  }}
                  className={`k-tap h-[38px] px-3.5 rounded-[14px] text-[13.5px] font-semibold shrink-0 transition-colors ${
                    active
                      ? 'k-well text-[var(--ink)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {smart.label}
                </button>
              );
            })}

            {taskFolders.map((fld) => {
              const key = `folder:${fld.id}` as const;
              const active = folderFilter === key;
              const cnt = folderCounts.get(fld.id) ?? 0;
              return (
                <button
                  key={fld.id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`mobile-task-folder-${fld.id}`}
                  onClick={() => {
                    mobileBridge.haptic('light');
                    setFolderFilter((prev) => (prev === key ? 'all' : key));
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openFolderEdit(fld);
                  }}
                  className={`k-tap h-[38px] px-3.5 rounded-[14px] text-[13.5px] font-semibold shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'k-well text-[var(--ink)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <FolderOpen weight="fill" className="w-3.5 h-3.5 shrink-0" style={{ color: fld.color }} />
                  <span className="max-w-[116px] truncate">{fld.name}</span>
                  <span className="text-[12px] opacity-65 tabular-nums">{cnt}</span>
                </button>
              );
            })}

            {activeStore ? (
              <button
                type="button"
                data-testid="mobile-task-folder-add-btn"
                onClick={openFolderCreate}
                className="k-tap h-[38px] px-3 rounded-[14px] bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] text-[13px] font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] inline-flex items-center gap-1 shrink-0"
              >
                <Plus weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" />
                <span>{t('tasks.foldersNewBtn')}</span>
              </button>
            ) : null}
          </div>
          ) : null}

          {/* Collapsible Filter Strip (hidden at rest!) */}
          <AnimatePresence initial={false}>
            {filtersOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={SLIDE_SONA}
                className="overflow-hidden"
              >
                <div className="k-well rounded-[18px] p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { id: 'active', label: t('tasks.filterActiveCount', { count: activeCount }) },
                        { id: 'all', label: t('tasks.filterAllCount', { count: tasks.length }) },
                        { id: 'done', label: t('tasks.filterDoneCount', { count: doneCount }) },
                      ] as const
                    ).map((tab) => {
                      const active = filter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            mobileBridge.haptic('light');
                            setFilter(tab.id);
                          }}
                          className={`k-tap px-3 min-h-[36px] rounded-[11px] text-[12.5px] font-semibold tabular-nums transition-colors ${
                            active
                              ? 'bg-[var(--k-bg-surface-2)] text-[var(--ink)]'
                              : 'text-[var(--ink-2)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                    {hasExtraFilters ? (
                      <button
                        type="button"
                        onClick={resetExtraFilters}
                        className="k-tap ml-auto px-2.5 min-h-[36px] rounded-[11px] text-[12px] font-semibold text-[var(--k-accent)]"
                      >
                        {t('common.reset')}
                      </button>
                    ) : null}
                  </div>

                  {orbits.length > 0 ? (
                    <div className="flex items-center gap-1.5 overflow-x-auto k-no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setSectionFilter('all')}
                        className={`k-tap min-h-[34px] px-2.5 rounded-full text-[12px] font-medium shrink-0 ${
                          sectionFilter === 'all'
                            ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-semibold'
                            : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                        }`}
                      >
                        {t('tasks.filterSectionAll')}
                      </button>
                      {orbits.map((orb) => (
                        <button
                          key={orb.id}
                          type="button"
                          onClick={() => setSectionFilter((prev) => (prev === orb.id ? 'all' : orb.id))}
                          className={`k-tap min-h-[34px] px-2.5 rounded-full text-[12px] font-medium shrink-0 inline-flex items-center gap-1.5 ${
                            sectionFilter === orb.id
                              ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-semibold'
                              : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: orb.color }}
                          />
                          <span>{orb.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex items-center gap-1.5 overflow-x-auto k-no-scrollbar">
                    {(['urgent', 'high', 'medium'] as const).map((prio) => (
                      <button
                        key={prio}
                        type="button"
                        onClick={() => setPriorityFilter((prev) => (prev === prio ? 'all' : prio))}
                        className={`k-tap min-h-[34px] px-2.5 rounded-full text-[12px] font-medium shrink-0 ${
                          priorityFilter === prio
                            ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-semibold'
                            : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                        }`}
                      >
                        {t(PRIORITY_META[prio].labelKey)}
                      </button>
                    ))}
                    {scopedMobileLabels.map((lbl) => {
                      const active = labelFilterId === lbl.id;
                      return (
                        <button
                          key={lbl.id}
                          type="button"
                          onClick={() => setLabelFilterId((prev) => (prev === lbl.id ? null : lbl.id))}
                          style={
                            active
                              ? { backgroundColor: `${lbl.color}24`, color: lbl.color }
                              : undefined
                          }
                          className={`k-tap min-h-[34px] px-2.5 rounded-full text-[12px] font-medium shrink-0 inline-flex items-center gap-1.5 ${
                            active ? 'font-semibold' : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: lbl.color }} />
                          <span>{lbl.name}</span>
                        </button>
                      );
                    })}
                    {visibleMobileTags.map((tg) => (
                      <button
                        key={tg}
                        type="button"
                        onClick={() => setTagFilter((prev) => (prev === tg ? null : tg))}
                        className={`k-tap min-h-[34px] px-2.5 rounded-full text-[12px] font-medium shrink-0 inline-flex items-center gap-0.5 ${
                          tagFilter === tg
                            ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-semibold'
                            : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                        }`}
                      >
                        <Hash className="w-3 h-3 opacity-60" />
                        <span>{tg}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Sleek Carved Quick-Add Composer in List View (Board columns have inline + & FAB) */}
          {viewMode === 'list' ? (
            <div
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !orbitPickerOpen) {
                  setComposerFocused(false);
                }
              }}
              className="space-y-1.5"
            >
              <form onSubmit={(e) => void handleAdd(e)} className="k-well rounded-[18px] flex items-center pl-4 pr-1 py-1 gap-1.5">
                <input
                  type="text"
                  data-testid="tasks-quick-add-input"
                  value={newTaskText}
                  onFocus={() => setComposerFocused(true)}
                  onChange={(e) => setNewTaskText(e.target.value)}
                  placeholder={t('tasks.newTaskPlaceholder')}
                  className="flex-1 min-w-0 h-10 bg-transparent outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                <button
                  type="submit"
                  data-testid="tasks-quick-add-submit"
                  disabled={!newTaskText.trim() || adding}
                  aria-label={t('tasks.addTaskAria')}
                  className="k-cta-primary inline-flex items-center justify-center w-11 h-11 shrink-0"
                >
                  <Plus weight="bold" className="w-[18px] h-[18px]" />
                </button>
              </form>

              <AnimatePresence initial={false}>
                {showComposerExtras ? (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={SLIDE_SONA}
                    className="overflow-hidden"
                  >
                    <div
                      onMouseDown={(e) => {
                        if ((e.target as HTMLElement).closest('button')) e.preventDefault();
                      }}
                      className="flex items-center gap-1.5 pt-1 pb-0.5 overflow-x-auto k-no-scrollbar"
                    >
                      {(
                        [
                          { id: 'none', label: t('tasks.groupNoDate') },
                          { id: 'today', label: t('tasks.groupToday') },
                          { id: 'tomorrow', label: t('tasks.duePresetTomorrow') },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQuickDue(opt.id)}
                          className={`k-tap px-3 min-h-[36px] rounded-[12px] text-[12.5px] font-semibold shrink-0 transition-colors ${
                            quickDue === opt.id
                              ? 'k-well text-[var(--k-accent)]'
                              : 'bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] text-[var(--ink-2)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}

                      <PickerTriggerChip
                        compact
                        colorDot={selectedQuickOrbit?.color}
                        icon={<FolderSimple className="w-3.5 h-3.5 text-[var(--k-accent)] shrink-0" />}
                        label={selectedQuickOrbit?.name || t('tasks.orbitBtnFallback')}
                        placeholder={!selectedQuickOrbit}
                        onClick={() => setOrbitPickerOpen(true)}
                        className="shrink-0 max-w-[140px] !min-h-[36px] !h-[36px] !px-3 !rounded-[12px] !border-0 !bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]"
                      />
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          ) : null}

          {/* Board Column Jump Strip (single clean Row 2 in Board mode with smooth right fade) */}
          {viewMode === 'board' ? (
            <div className="flex items-center gap-1 overflow-x-auto k-no-scrollbar k-scroll-fade-r pr-10">
              {columns.map((col) => {
                const count = tasksByColumn.get(col.id)?.length ?? 0;
                const active = activeBoardColId === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    data-testid={`kanban-col-chip-${col.id}`}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      scrollToBoardColumn(col.id);
                    }}
                    className={`k-tap inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-[12px] text-[12.5px] font-semibold shrink-0 transition-colors ${
                      active
                        ? 'k-well text-[var(--ink)]'
                        : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {renderColumnGlyph(col as ColumnWithIcon, 'w-3.5 h-3.5')}
                    <span>{getColumnTitle(col)}</span>
                    <span className="text-[11.5px] text-[var(--ink-3)] tabular-nums">{count}</span>
                  </button>
                );
              })}
              <button
                type="button"
                data-testid="kanban-add-column-btn"
                onClick={openColumnCreate}
                aria-label={t('tasks.newColSheetTitle')}
                className="k-tap inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-[12px] text-[12.5px] font-semibold text-[var(--ink-3)] hover:text-[var(--ink)] shrink-0"
              >
                <Plus weight="bold" className="w-3.5 h-3.5" />
                <span>{t('tasks.columnShort')}</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* ==================== BOARD VIEW (COMPACT SNAP CAROUSEL / EXPANDED MULTI-COLUMN) ==================== */}
        {viewMode === 'board' ? (
          <div
            ref={carouselRef}
            data-testid="mobile-kanban-board"
            style={draggingTask ? { touchAction: 'none' } : undefined}
            className={`flex-1 min-h-0 flex gap-3 overflow-x-auto overflow-y-hidden px-3.5 pt-1 pb-28 k-no-scrollbar ${
              draggingTask ? 'touch-none select-none' : ''
            } ${isExpanded ? '' : 'snap-x snap-mandatory scroll-px-3.5'}`}
          >
            {columns.map((col) => {
              const colTasks = tasksByColumn.get(col.id) ?? [];
              const isDropTarget = draggingTask?.overColumnId === col.id;
              return (
                <section
                  key={col.id}
                  ref={(node) => {
                    if (node) columnRefs.current.set(col.id, node);
                    else columnRefs.current.delete(col.id);
                  }}
                  data-testid={`kanban-column-${col.id}`}
                  style={{
                    background: isDropTarget
                      ? 'var(--k-accent-soft)'
                      : 'color-mix(in srgb, var(--well) 52%, transparent)',
                    boxShadow: isDropTarget
                      ? '0 0 0 2px var(--k-accent)'
                      : 'inset 0 1px 0 var(--line)',
                  }}
                  className={`flex flex-col h-full min-h-0 rounded-[20px] transition-[background-color,box-shadow] shrink-0 overflow-hidden ${
                    isExpanded ? 'w-[288px] lg:w-[308px]' : 'w-[88vw] snap-start'
                  }`}
                >
                  {/* Column Header */}
                  <div className="pl-4 pr-1.5 py-1.5 flex items-center justify-between gap-1 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      {renderColumnGlyph(col as ColumnWithIcon, 'w-4 h-4')}
                      <h3 className="text-[14.5px] font-bold text-[var(--ink)] truncate">
                        {getColumnTitle(col)}
                      </h3>
                      <span className="text-[12.5px] font-semibold text-[var(--ink-3)] tabular-nums">
                        {colTasks.length}
                      </span>
                    </div>
                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setInlineAddColId(col.id);
                          setInlineAddText('');
                        }}
                        aria-label={t('tasks.addToColAria', { title: getColumnTitle(col) })}
                        className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-full text-[var(--ink-2)] hover:text-[var(--k-accent)]"
                      >
                        <Plus weight="bold" className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openColumnEdit(col)}
                        aria-label={t('tasks.editColAria', { title: getColumnTitle(col) })}
                        className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-full text-[var(--ink-3)] hover:text-[var(--ink)]"
                      >
                        <DotsThree weight="bold" className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {/* Column Cards */}
                  <div className="flex-1 min-h-0 k-scroll px-2.5 pt-0.5 pb-3 space-y-2">
                    {inlineAddColId === col.id ? (
                      <form
                        onSubmit={(e) => void handleInlineAddInColumn(e, col.id)}
                        className="k-well p-2.5 rounded-2xl space-y-2"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={inlineAddText}
                          onChange={(e) => setInlineAddText(e.target.value)}
                          placeholder={t('tasks.taskTextPlaceholder')}
                          className="w-full h-10 px-3 rounded-[12px] bg-[var(--k-bg-surface-2)] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="submit"
                            disabled={!inlineAddText.trim() || adding}
                            className="k-cta-primary px-3.5 min-h-[38px] text-[12.5px] font-bold"
                          >
                            {t('common.add')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlineAddColId(null)}
                            className="k-tap px-3 min-h-[38px] rounded-[12px] bg-[var(--k-bg-surface-2)] text-[12.5px] font-medium text-[var(--ink-2)]"
                          >
                            {t('common.cancel')}
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {colTasks.length === 0 && inlineAddColId !== col.id ? (
                      <div className="py-12 px-4 text-center text-[13px] text-[var(--ink-3)]">
                        {isDoneColumn(col.id, columns)
                          ? t('tasks.emptyDoneCol')
                          : t('tasks.emptyCol')}
                      </div>
                    ) : (
                      colTasks.map((task) => renderBoardCard(task, col))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          /* ==================== LIST VIEW (Flat Sona Matte Rows) ==================== */
          <div className="flex-1 min-h-0 k-scroll px-3.5 pt-1 pb-28 space-y-5">
            {groups.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-14 px-6">
                <div className="k-m-empty grid place-items-center size-14 mb-4">
                  <CheckSquare weight="duotone" className="w-7 h-7" />
                </div>
                <div className="text-[17px] font-bold text-[var(--ink)]">
                  {filter === 'done' ? t('tasks.emptyDoneTitle') : t('tasks.emptyAllDoneTitle')}
                </div>
                <p className="text-[13.5px] text-[var(--ink-2)] mt-1.5 max-w-[280px]">
                  {t('tasks.emptyHint')}
                </p>
              </div>
            ) : (
              groups.map((group) => (
                <section key={group.key} className="space-y-1.5">
                  <div className="flex items-center gap-2 px-1.5 pb-0.5">
                    {group.color ? (
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: group.color }}
                      />
                    ) : null}
                    <h3 className="text-[13px] font-bold text-[var(--ink-2)]">
                      {group.label}
                    </h3>
                    <span className="text-[12px] font-medium text-[var(--ink-3)] tabular-nums">
                      {group.items.length}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1">
                    <AnimatePresence initial={false}>
                      {group.items.map((task) => {
                        const orbit = task.orbit ? orbitMap.get(task.orbit) : null;
                        const col = colMap.get(task.columnId ?? '');
                        const due = getEffectiveDueAt(task);
                        const priority = task.priority ?? 'none';
                        const priMeta = PRIORITY_META[priority];
                        const selected = selectedTask?.id === task.id;
                        return (
                          <motion.div
                            key={task.id}
                            layout="position"
                            initial={{ opacity: 0.7, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, height: 0, scale: 0.985, marginBottom: 0 }}
                            transition={SLIDE_SONA}
                            className="overflow-hidden"
                          >
                            <SwipeableRow
                              onLongPress={() => setActionTask(task)}
                              leftAction={{
                                label: task.done ? t('tasks.swipeReopen') : t('tasks.swipeDone'),
                                icon: <Check weight="bold" className="w-4 h-4" />,
                                bgClass: 'bg-[var(--k-emerald)]',
                                tone: 'success',
                                onTrigger: () => handleToggleWithToast(task),
                              }}
                              rightAction={{
                                label: t('common.delete'),
                                icon: <Trash weight="fill" className="w-4 h-4" />,
                                bgClass: 'bg-[var(--k-danger)]',
                                tone: 'danger',
                                onTrigger: () => {
                                  if (selectedTaskId === task.id) onSelectTask(null);
                                  void onDeleteTask(task);
                                },
                              }}
                            >
                              <div
                                data-testid={`task-row-${task.id}`}
                                onClick={() => onSelectTask(task.id)}
                                style={
                                  selected && isExpanded
                                    ? { background: 'var(--well)', boxShadow: 'var(--carve)' }
                                    : undefined
                                }
                                className={`flex items-start gap-1 py-2.5 px-1.5 rounded-2xl cursor-pointer transition-[background-color,box-shadow] duration-150 ${
                                  selected && isExpanded
                                    ? ''
                                    : 'bg-[color-mix(in_srgb,var(--k-bg-surface-1)_52%,transparent)] hover:bg-[var(--k-bg-surface-1)]'
                                }`}
                              >
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={task.done}
                                  data-testid={`task-check-${task.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleWithToast(task);
                                  }}
                                  aria-label={task.done ? t('tasks.actionUncheck') : t('tasks.actionDone')}
                                  className="inline-flex items-center justify-center w-11 h-11 -ml-1 -my-2 shrink-0 rounded-full"
                                >
                                  <AnimatedTaskCheck done={task.done} />
                                </button>

                                <div className="flex-1 min-w-0 pt-0.5">
                                  <div
                                    className={`text-[15px] leading-snug transition-colors ${
                                      task.done
                                        ? 'line-through text-[var(--ink-3)]'
                                        : 'text-[var(--ink)] font-medium'
                                    }`}
                                  >
                                    {task.text}
                                  </div>
                                  {(!isStandaloneSelfTask(task) ||
                                    col ||
                                    priority !== 'none' ||
                                    due ||
                                    orbit ||
                                    task.folderId ||
                                    (task.labelIds?.length ?? 0) > 0 ||
                                    (task.tags?.length ?? 0) > 0 ||
                                    (task.attachments?.length ?? 0) > 0 ||
                                    (task.links?.length ?? 0) > 0) ? (
                                    <div className="flex items-center gap-1.5 mt-1 text-[12px] text-[var(--ink-3)] flex-wrap min-w-0">
                                      {!isStandaloneSelfTask(task) ? (
                                        <span className="max-w-full truncate">{task.itemTitle}</span>
                                      ) : null}
                                      {col ? (
                                        <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ink-2)]">
                                          <span
                                            className="w-1.5 h-1.5 rounded-full"
                                            style={{ background: col.color }}
                                          />
                                          {getColumnTitle(col)}
                                        </span>
                                      ) : null}
                                      {priority !== 'none' ? (
                                        <span
                                          className="px-2 py-0.5 rounded-full font-semibold text-[11px]"
                                          style={{ background: priMeta.bg, color: priMeta.color }}
                                        >
                                          {priMeta.shortKey ? t(priMeta.shortKey) : ''}
                                        </span>
                                      ) : null}
                                      {due ? (
                                        <span className="inline-flex items-center gap-1 text-[var(--k-accent)] font-medium tabular-nums">
                                          <CalendarBlank className="w-3 h-3" />
                                          {formatReminderStamp(due)}
                                        </span>
                                      ) : null}
                                      {orbit ? (
                                        <span
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium text-[var(--ink)] text-[11px]"
                                          style={{
                                            background: `color-mix(in srgb, ${orbit.color} 15%, transparent)`,
                                          }}
                                        >
                                          <span
                                            className="w-1.5 h-1.5 rounded-full shrink-0"
                                            style={{ background: orbit.color }}
                                          />
                                          {orbit.name}
                                        </span>
                                      ) : null}
                                      {renderMobileRichBadges(task)}
                                    </div>
                                  ) : null}
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    mobileBridge.haptic('light');
                                    setActionTask(task);
                                  }}
                                  aria-label={t('tasks.actionsAria')}
                                  className="inline-flex items-center justify-center w-11 h-11 -mr-1 -my-2 rounded-full text-[var(--ink-3)] hover:text-[var(--ink)] shrink-0"
                                >
                                  <DotsThree weight="bold" className="w-5 h-5" />
                                </button>
                              </div>
                            </SwipeableRow>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </section>
              ))
            )}
          </div>
        )}
      </div>

      {/* Expanded Fold Floating Drag Ghost */}
      {draggingTask ? (
        <div
          ref={dragGhostRef}
          style={{
            position: 'fixed',
            left: 0,
            top: 0,
            transform: `translate3d(${draggingTask.x - 120}px, ${draggingTask.y - 24}px, 0) scale(1.02)`,
            width: 240,
            zIndex: 80,
            pointerEvents: 'none',
            willChange: 'transform',
            background: 'var(--face)',
            boxShadow: 'var(--k-shadow-popover), 0 0 0 1.5px var(--k-accent)',
          }}
          className="rounded-2xl p-3"
        >
          <div className="text-[14px] font-semibold text-[var(--ink)] line-clamp-2">
            {draggingTask.task.text}
          </div>
          {draggingTask.overColumnId ? (
            <div className="text-[11.5px] font-medium text-[var(--k-accent)] mt-1">
              → {colMap.get(draggingTask.overColumnId)
                ? getColumnTitle(colMap.get(draggingTask.overColumnId)!)
                : ''}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Expanded Fold Right Details Pane — ONLY when a task is actually selected! */}
      <AnimatePresence>
        {isExpanded && selectedTask ? (
          <motion.aside
            key={selectedTask.id}
            data-testid="tasks-detail-pane"
            initial={{ x: 24, opacity: 0.25 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={SPRING_SOFT}
            style={{ background: 'var(--face)', boxShadow: 'var(--rise)' }}
            className="w-[320px] lg:w-[360px] shrink-0 my-2 mr-3 rounded-[22px] overflow-hidden flex flex-col min-h-0"
          >
            <div className="flex items-center justify-between pl-4 pr-1.5 py-1.5 shrink-0">
              <span className="text-[13px] font-semibold text-[var(--ink-2)]">
                {t('tasks.detailsTitle')}
              </span>
              <button
                type="button"
                onClick={() => onSelectTask(null)}
                aria-label={t('common.closePanel')}
                className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--well)] text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 k-scroll k-scroll-fade-b pb-8">{renderTaskDetail(selectedTask)}</div>
          </motion.aside>
        ) : null}
      </AnimatePresence>

      {!isExpanded ? (
        <BottomSheet
          open={Boolean(selectedTaskId && selectedTask)}
          title={t('tasks.detailsTitle')}
          isExpanded={false}
          onClose={() => onSelectTask(null)}
        >
          {selectedTask ? renderTaskDetail(selectedTask) : null}
        </BottomSheet>
      ) : null}

      {/* Move to Column Picker Sheet */}
      <MobilePickerSheet
        open={Boolean(moveColumnTask)}
        title={t('tasks.actionMoveCol')}
        value={moveColumnTask?.columnId || columns[0]?.id || 'inbox'}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        options={columns.map((c) => ({
          value: c.id,
          label: getColumnTitle(c),
          color: c.color,
          count: tasksByColumn.get(c.id)?.length ?? 0,
        }))}
        onSelect={(colId) => {
          if (moveColumnTask) {
            void handleMoveToColumn(moveColumnTask, colId);
          }
        }}
        onClose={() => setMoveColumnTask(null)}
      />

      {/* Create / Edit Column Sheet */}
      <BottomSheet
        open={columnSheetOpen}
        title={editingColumn ? t('tasks.editColSheetTitle') : t('tasks.newColSheetTitle')}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        maxWidthClass="max-w-sm"
        onClose={() => setColumnSheetOpen(false)}
      >
        <form onSubmit={(e) => void handleSaveColumnForm(e)} className="p-4 space-y-4">
          <input
            type="text"
            autoFocus
            required
            data-testid="kanban-column-title-input"
            value={colTitleDraft}
            onChange={(e) => setColTitleDraft(e.target.value)}
            placeholder={t('tasks.colNamePlaceholder')}
            className="k-well w-full h-12 px-4 rounded-[16px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
          />

          <div className="grid grid-cols-8 gap-2 justify-items-center">
            {SECTION_COLOR_PALETTE.slice(0, 16).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColColorDraft(c)}
                style={{ background: c }}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                  colColorDraft === c
                    ? 'ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--k-bg-surface-2)] scale-110'
                    : 'opacity-80'
                }`}
              >
                {colColorDraft === c ? <Check weight="bold" className="w-3.5 h-3.5 text-white" /> : null}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-[12.5px] font-medium text-[var(--ink-2)]">
              {t('tasks.colIconLabel')}
            </div>
            <div className="grid grid-cols-6 gap-1.5" data-testid="kanban-column-icon-picker">
              {COLUMN_ICON_OPTIONS.map((opt) => {
                const active = colIconDraft === opt.id;
                const IconComp = opt.id !== 'none' ? COLUMN_ICON_MAP[opt.id] : undefined;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={t(opt.labelKey)}
                    aria-label={t(opt.labelKey)}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setColIconDraft(opt.id);
                    }}
                    className={`k-tap h-11 rounded-[12px] flex items-center justify-center transition-colors ${
                      active ? 'k-well' : 'bg-[var(--k-bg-surface-2)]'
                    }`}
                  >
                    {IconComp ? (
                      <IconComp
                        weight="duotone"
                        className="w-5 h-5"
                        style={{ color: active ? colColorDraft : 'var(--ink-2)' }}
                      />
                    ) : (
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ background: colColorDraft }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="k-cta-primary flex-1 h-12 text-[15px] font-bold"
            >
              {editingColumn ? t('common.save') : t('tasks.createColBtn')}
            </button>
            {editingColumn && !editingColumn.isDone && editingColumn.id !== 'done' && columns.length > 2 ? (
              <button
                type="button"
                onClick={() => void handleDeleteColumn(editingColumn)}
                aria-label={t('tasks.deleteColAria')}
                className="k-tap inline-flex items-center justify-center w-12 h-12 rounded-full bg-[var(--k-danger-soft)] text-[var(--k-danger)]"
              >
                <Trash className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </form>
      </BottomSheet>

      {/* Long-Press Action Sheet */}
      <ItemActionSheet
        open={Boolean(actionTask)}
        title={actionTask?.text || t('tasks.fallbackTitle')}
        subtitle={actionTask?.itemTitle}
        actions={actionTask ? buildTaskActions(actionTask) : []}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        onClose={() => setActionTask(null)}
      />

      {/* Quick-add Orbit Picker */}
      <MobilePickerSheet
        open={orbitPickerOpen}
        title={t('tasks.orbitTitle')}
        value={quickOrbit}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        allowCreate={Boolean(onCreateOrbit)}
        createPlaceholder={t('common.orbitNamePlaceholder')}
        onCreateNew={onCreateOrbit}
        options={[
          { value: '', label: t('common.noOrbit') },
          ...orbits.map((o) => ({
            value: o.id,
            label: o.name,
            color: o.color,
            count: o.itemCount,
          })),
        ]}
        onSelect={setQuickOrbit}
        onClose={() => setOrbitPickerOpen(false)}
      />

      {/* Create / Edit Task Folder Sheet */}
      <BottomSheet
        open={folderSheetOpen}
        title={editingFolder ? t('tasks.foldersEditTitle') : t('tasks.foldersNewTitle')}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        maxWidthClass="max-w-sm"
        onClose={() => setFolderSheetOpen(false)}
      >
        <form onSubmit={(e) => void handleSaveFolderForm(e)} className="p-4 space-y-4">
          <input
            type="text"
            autoFocus
            required
            data-testid="mobile-task-folder-name-input"
            value={folderNameDraft}
            onChange={(e) => setFolderNameDraft(e.target.value)}
            placeholder={t('tasks.foldersNamePlaceholder')}
            className="k-well w-full h-12 px-4 rounded-[16px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
          />

          <div className="flex items-center gap-2.5 flex-wrap">
            {TASK_FOLDER_COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setFolderColorDraft(c)}
                style={{ background: c }}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform ${
                  folderColorDraft === c
                    ? 'ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--k-bg-surface-2)] scale-110'
                    : 'opacity-80'
                }`}
              >
                {folderColorDraft === c ? <Check weight="bold" className="w-3.5 h-3.5 text-white" /> : null}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              data-testid="mobile-task-folder-save-btn"
              className="k-cta-primary flex-1 h-12 text-[15px] font-bold"
            >
              {editingFolder ? t('common.save') : t('tasks.foldersCreateBtn')}
            </button>
            {editingFolder ? (
              <button
                type="button"
                aria-label={t('tasks.foldersDeleteAria')}
                onClick={() => void handleDeleteFolder(editingFolder)}
                className="k-tap inline-flex items-center justify-center w-12 h-12 rounded-full bg-[var(--k-danger-soft)] text-[var(--k-danger)]"
              >
                <Trash className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </form>
      </BottomSheet>

      {/* Fullscreen Image Attachment Preview */}
      {previewImgSrc ? (
        <div
          onClick={() => setPreviewImgSrc(null)}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => setPreviewImgSrc(null)}
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white inline-flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImgSrc}
            alt=""
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
          />
        </div>
      ) : null}
    </div>
  );
};
