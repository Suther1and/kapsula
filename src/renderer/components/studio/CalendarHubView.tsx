import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { QUICK_SONA, SLIDE_SONA, SPRING_SONA, TAP_SONA } from '../motion-primitives/sona';
import {
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  Bell,
  CalendarBlank,
  CalendarCheck,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  DownloadSimple,
  LinkSimple,
  ListBullets,
  ListChecks,
  MagnifyingGlass,
  MapPin,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import type {
  CalendarEvent,
  CalendarEventInput,
  CalendarSyncStatus,
  VaultItem,
  VaultTaskEntry,
} from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { tCal } from '@shared/i18n/calendar-extra';
import { expandCalendarEventOccurrences } from '@shared/calendar-recurrence';
import {
  addLocalDays,
  computeWeekendTarget,
  isCalendarEntryOverdue,
  rescheduleEventToDate,
  rescheduleTimestampToDate,
} from '@shared/calendar-reschedule';
import {
  layoutOverlappingEvents,
  partitionAllDayEntries,
} from '@shared/calendar-layout';
import { parseRussianEvent } from '@shared/russian-event-parser';
import { friendlyErrorMessage } from '../../lib/format';
import { AnimatedCheckbox } from '../ui/AnimatedCheckbox';
import { ContextMenuSurface, type ContextMenuEntry } from '../ui/ContextMenuSurface';
import { PopoverSurface } from '../ui/PopoverSurface';
import { SegmentedControl } from '../ui/SegmentedControl';
import { CalendarEventSheet, type CalendarEventSheetSeed } from './CalendarEventSheet';
import {
  CalendarQuickCreatePopover,
  CalendarQuickReschedulePopover,
  type CalendarQuickCreatePayload,
} from './CalendarQuickPopovers';

interface CalendarHubViewProps {
  tasks: VaultTaskEntry[];
  items: VaultItem[];
  initialEvents?: CalendarEvent[];
  focusEventId?: string | null;
  openCreateTrigger?: number;
  onFocusEventHandled?: () => void;
  onOpenItem: (itemId: string) => void;
  onOpenIntegrations: () => void;
  onTasksChanged?: () => void;
}

type CalendarMode = 'month' | 'week' | 'day' | 'agenda';
type AgendaFilter = 'all' | 'events' | 'tasks' | 'overdue';
type InspectorTab = 'day' | 'unscheduled';

interface CalendarDisplayEntry {
  id: string;
  title: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
  hasEndTime: boolean;
  color: string;
  isReminderOnly: boolean;
  isDone: boolean;
  isRecurringInstance?: boolean;
  location: string;
  checklistDone: number;
  checklistTotal: number;
  attachmentsCount: number;
  linkedItemId?: string | null;
  sourceEvent?: CalendarEvent;
  sourceTask?: VaultTaskEntry;
}

const DAY_HOURS = Array.from({ length: 24 }, (_, i) => i); // 00:00 .. 23:00
const HOUR_ROW_PX = 48;

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function toLocalDateInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalTimeInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatTimeShort(ms: number, dateLocale: string): string {
  return new Date(ms).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
}

function formatEntryTimeLabel(
  entry: Pick<CalendarDisplayEntry, 'allDay' | 'hasEndTime' | 'startAt' | 'endAt'>,
  dateLocale: string,
  allDayText: string
): string {
  if (entry.allDay) return allDayText;
  const start = formatTimeShort(entry.startAt, dateLocale);
  if (!entry.hasEndTime) return start;
  return `${start}–${formatTimeShort(entry.endAt, dateLocale)}`;
}

function expandRecurringEvents(
  events: CalendarEvent[],
  windowStartMs: number,
  windowEndMs: number
): CalendarDisplayEntry[] {
  const out: CalendarDisplayEntry[] = [];

  for (const ev of events) {
    const checklist = ev.checklist ?? [];
    const attIds = new Set<string>(ev.attachments ?? []);
    if (ev.linkedItemId) attIds.add(ev.linkedItemId);
    const baseEntry = {
      title: ev.title,
      allDay: ev.allDay,
      hasEndTime: Boolean(ev.hasEndTime),
      color: ev.color || '#E86A33',
      isReminderOnly: false,
      isDone: Boolean(ev.isDone),
      location: ev.location || '',
      checklistDone: checklist.filter((c) => c.done).length,
      checklistTotal: checklist.length,
      attachmentsCount: attIds.size,
      linkedItemId: ev.linkedItemId ?? null,
      sourceEvent: ev,
    };

    const rec = ev.recurrence ?? 'none';
    if (rec === 'none') {
      out.push({
        id: ev.id,
        startAt: ev.startAt,
        endAt: ev.endAt,
        ...baseEntry,
      });
      continue;
    }

    const occs = expandCalendarEventOccurrences([ev], windowStartMs, windowEndMs);
    for (const occ of occs) {
      out.push({
        id: occ.occurrenceId,
        startAt: occ.startAt,
        endAt: occ.endAt,
        isRecurringInstance: occ.isRecurringInstance,
        ...baseEntry,
      });
    }
  }

  return out;
}

export const CalendarHubView: React.FC<CalendarHubViewProps> = ({
  tasks,
  items,
  initialEvents,
  focusEventId,
  openCreateTrigger = 0,
  onFocusEventHandled,
  onOpenItem,
  onOpenIntegrations,
  onTasksChanged,
}) => {
  const { t, locale, dateLocale } = useI18n();
  const weekdaysShort = useMemo(() => t('cal.weekdaysShort').split(','), [t]);
  const prefersReduced = useReducedMotion();
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [cursorDate, setCursorDate] = useState(() => startOfDay(new Date()));
  const [navDir, setNavDir] = useState<1 | -1>(1);
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  const [mode, setMode] = useState<CalendarMode>('month');
  const [events, setEvents] = useState<CalendarEvent[]>(initialEvents ?? []);
  const [syncStatus, setSyncStatus] = useState<CalendarSyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncPopoverOpen, setSyncPopoverOpen] = useState(false);
  const [dragOverDayKey, setDragOverDayKey] = useState<string | null>(null);
  const [draggingEntryId, setDraggingEntryId] = useState<string | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<{ dayKey: string; minute: number } | null>(null);
  const [openOverflowDayKey, setOpenOverflowDayKey] = useState<string | null>(null);
  const [quickCreateDayKey, setQuickCreateDayKey] = useState<string | null>(null);
  const [openRescheduleEntryId, setOpenRescheduleEntryId] = useState<string | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [hidePastAgenda, setHidePastAgenda] = useState(false);
  const [agendaFilter, setAgendaFilter] = useState<AgendaFilter>('all');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('day');
  const [unscheduledQuery, setUnscheduledQuery] = useState('');
  const [taskDoneOverrides, setTaskDoneOverrides] = useState<Record<string, boolean>>({});
  const [taskDueOverrides, setTaskDueOverrides] = useState<Record<string, number | null>>({});
  const [reminderOverrides, setReminderOverrides] = useState<Record<string, number | null>>({});

  const [quickLine, setQuickLine] = useState('');
  const quickAddingRef = useRef(false);
  const schedulingTaskRef = useRef(false);
  const hasNavigatedRef = useRef(false);
  const timeGridScrollRef = useRef<HTMLDivElement | null>(null);
  const scrolledModeRef = useRef<CalendarMode | null>(null);
  const suppressNextSlotClickRef = useRef(false);
  const suppressNextEventClickRef = useRef(false);
  const pendingDragMoveRef = useRef<{ clientY: number } | null>(null);
  const dragMoveRafRef = useRef<number | null>(null);

  const [dragCreateDraft, setDragCreateDraft] = useState<{
    dayKey: string;
    anchorMin: number;
    currentMin: number;
  } | null>(null);
  const dragCreateMetaRef = useRef<{
    dayKey: string;
    day: Date;
    startY: number;
    anchorMin: number;
    currentMin: number;
    columnTop: number;
  } | null>(null);

  const [resizingDraft, setResizingDraft] = useState<{
    entryId: string;
    endMin: number;
  } | null>(null);
  const resizeMetaRef = useRef<{
    entryId: string;
    sourceEvent: CalendarEvent;
    dayStartMs: number;
    startY: number;
    initialEndMin: number;
    currentEndMin: number;
    minEndMin: number;
  } | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetInitialMode, setSheetInitialMode] = useState<'view' | 'edit'>('view');
  const [activeEvent, setActiveEvent] = useState<CalendarEvent | null>(null);
  const [sheetSeed, setSheetSeed] = useState<CalendarEventSheetSeed | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowTickMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setTaskDoneOverrides({});
    setTaskDueOverrides({});
  }, [tasks]);

  useEffect(() => {
    setReminderOverrides({});
  }, [items]);

  useEffect(() => {
    if (initialEvents) {
      setEvents(initialEvents);
    }
  }, [initialEvents]);

  const initialEventsHydratedRef = useRef(Boolean(initialEvents));
  const loadCalendar = useCallback(
    async (opts?: { skipEventsIfInitial?: boolean }) => {
      try {
        if (opts?.skipEventsIfInitial && initialEventsHydratedRef.current) {
          initialEventsHydratedRef.current = false;
          const status = await window.kapsula.getCalendarStatus();
          setSyncStatus(status);
          return;
        }
        const from = new Date(cursorDate.getFullYear(), cursorDate.getMonth() - 1, 1).getTime();
        const to = new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 2, 15).getTime();
        const [evList, status] = await Promise.all([
          mode === 'agenda'
            ? window.kapsula.listCalendarEvents()
            : window.kapsula.listCalendarEvents({ startAt: from, endAt: to }),
          window.kapsula.getCalendarStatus(),
        ]);
        setEvents(evList);
        setSyncStatus(status);
      } catch {
        // ignore transient errors
      }
    },
    [cursorDate, mode]
  );

  useEffect(() => {
    void loadCalendar({ skipEventsIfInitial: true });
  }, [loadCalendar]);

  useEffect(() => {
    const unsub = window.kapsula.onCalendarChanged(() => {
      void loadCalendar();
    });
    return unsub;
  }, [loadCalendar]);

  // Open specific event when jumped from Global Search
  useEffect(() => {
    if (!focusEventId) return;
    const found = events.find((e) => e.id === focusEventId);
    if (found) {
      const d = startOfDay(new Date(found.startAt));
      setSelectedDay(d);
      setCursorDate(new Date(d.getFullYear(), d.getMonth(), 1));
      setActiveEvent(found);
      setSheetSeed(null);
      setSheetOpen(true);
      onFocusEventHandled?.();
    }
  }, [focusEventId, events, onFocusEventHandled]);

  // External trigger for creating a new event (e.g. from Global Search command)
  useEffect(() => {
    if (openCreateTrigger > 0) {
      openCreateSheetForDay(selectedDay);
    }
  }, [openCreateTrigger]);

  const itemMap = useMemo(() => {
    const map = new Map<string, VaultItem>();
    for (const i of items) map.set(i.id, i);
    return map;
  }, [items]);

  const parsedQuick = useMemo(() => {
    const clean = quickLine.trim();
    if (clean.length < 3) return null;
    const parsed = parseRussianEvent(clean, Date.now(), selectedDay.getTime(), locale);
    return parsed?.isEventIntent ? parsed : null;
  }, [quickLine, selectedDay, locale]);

  const windowRange = useMemo(() => {
    const start = new Date(cursorDate.getFullYear(), cursorDate.getMonth() - 1, 1).getTime();
    const end = new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 2, 15).getTime();
    return { start, end };
  }, [cursorDate]);

  const combinedEntries = useMemo(() => {
    const linkedIdsInEvents = new Set(
      events.map((ev) => ev.linkedItemId).filter((id): id is string => Boolean(id))
    );
    const tasksCountByItem = new Map<string, number>();
    for (const t of tasks) {
      tasksCountByItem.set(t.itemId, (tasksCountByItem.get(t.itemId) ?? 0) + 1);
    }

    const normalizeLabel = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const titlesMatchTask = (eventTitle: string, taskText: string, itemId: string) => {
      const evNorm = normalizeLabel(eventTitle);
      const taskNorm = normalizeLabel(taskText);
      if (!evNorm || !taskNorm) return (tasksCountByItem.get(itemId) ?? 0) <= 1;
      if (evNorm === taskNorm || taskNorm.includes(evNorm) || evNorm.includes(taskNorm)) {
        return true;
      }
      return (tasksCountByItem.get(itemId) ?? 0) <= 1;
    };

    // Index tasks that have an explicit Kanban dueAt so we prefer the explicit timed entry
    // over an auto-parsed all-day event on the same calendar day for the same itemId.
    const explicitDueTasksByItemDay = new Map<string, VaultTaskEntry[]>();
    for (const task of tasks) {
      if (task.dueAt == null) continue;
      const key = `${task.itemId}:${toLocalDateInput(task.dueAt)}`;
      const list = explicitDueTasksByItemDay.get(key) ?? [];
      list.push(task);
      explicitDueTasksByItemDay.set(key, list);
    }

    const expandedEvents = expandRecurringEvents(events, windowRange.start, windowRange.end);
    const out: CalendarDisplayEntry[] = [];
    const keptEventEntriesByItemDay = new Map<string, CalendarDisplayEntry[]>();

    for (const entry of expandedEvents) {
      if (entry.linkedItemId) {
        const dayKey = `${entry.linkedItemId}:${toLocalDateInput(entry.startAt)}`;
        const matchingDueTasks = explicitDueTasksByItemDay.get(dayKey);
        const supersededByExplicitDue = Boolean(
          matchingDueTasks?.some(
            (task) =>
              (entry.allDay || (!entry.hasEndTime && entry.checklistTotal === 0 && !entry.location)) &&
              titlesMatchTask(entry.title, task.text, task.itemId)
          )
        );
        if (supersededByExplicitDue) {
          continue;
        }
        const kept = keptEventEntriesByItemDay.get(dayKey) ?? [];
        kept.push(entry);
        keptEventEntriesByItemDay.set(dayKey, kept);
      }
      out.push(entry);
    }

    const taskCoveredRemindKeys = new Set<string>();

    for (const task of tasks) {
      const parentItem = itemMap.get(task.itemId);
      const overrideDue = Object.prototype.hasOwnProperty.call(taskDueOverrides, task.id)
        ? taskDueOverrides[task.id]
        : undefined;
      const effectiveDueAt =
        overrideDue !== undefined ? overrideDue : (task.dueAt ?? parentItem?.remindAt ?? null);
      if (effectiveDueAt === null) continue;

      const dayKey = `${task.itemId}:${toLocalDateInput(effectiveDueAt)}`;
      const keptSameDayEvents = keptEventEntriesByItemDay.get(dayKey);
      if (
        keptSameDayEvents?.some((ev) => titlesMatchTask(ev.title, task.text, task.itemId))
      ) {
        continue;
      }

      if (parentItem?.remindAt != null && effectiveDueAt === parentItem.remindAt) {
        taskCoveredRemindKeys.add(task.itemId);
      }
      out.push({
        id: `task-${task.id}`,
        title: task.text || parentItem?.title || t('cal.kind.task'),
        startAt: effectiveDueAt,
        endAt: effectiveDueAt + 1_800_000,
        allDay: false,
        hasEndTime: false,
        color: 'var(--k-info)',
        isReminderOnly: true,
        isDone: taskDoneOverrides[task.id] ?? task.done,
        location: '',
        checklistDone: 0,
        checklistTotal: 0,
        attachmentsCount: 1,
        linkedItemId: task.itemId,
        sourceTask: task,
      });
    }

    for (const item of items) {
      const overrideRem = Object.prototype.hasOwnProperty.call(reminderOverrides, item.id)
        ? reminderOverrides[item.id]
        : undefined;
      const effectiveRemindAt = overrideRem !== undefined ? overrideRem : item.remindAt;
      if (
        effectiveRemindAt !== null &&
        !linkedIdsInEvents.has(item.id) &&
        !taskCoveredRemindKeys.has(item.id)
      ) {
        out.push({
          id: `rem-${item.id}`,
          title: item.title || t('cal.kind.reminder'),
          startAt: effectiveRemindAt,
          endAt: effectiveRemindAt + 1_800_000,
          allDay: false,
          hasEndTime: false,
          color: 'var(--k-amber)',
          isReminderOnly: true,
          isDone: Boolean(item.remindedAt),
          location: '',
          checklistDone: 0,
          checklistTotal: 0,
          attachmentsCount: 1,
          linkedItemId: item.id,
        });
      }
    }
    return out.sort((a, b) => a.startAt - b.startAt);
  }, [events, items, tasks, itemMap, windowRange, t, taskDoneOverrides, taskDueOverrides, reminderOverrides]);

  const monthCells = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7;
    const gridStart = new Date(year, month, 1 - offset);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      cells.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const base = startOfDay(cursorDate);
    const offset = (base.getDay() + 6) % 7;
    const mon = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
  }, [cursorDate]);

  const entriesByDayMap = useMemo(() => {
    const map = new Map<string, CalendarDisplayEntry[]>();
    const minMs = windowRange.start;
    const maxMs = windowRange.end;
    for (const entry of combinedEntries) {
      if (entry.endAt < minMs || entry.startAt > maxMs) continue;
      if (entry.endAt === entry.startAt) {
        const key = toLocalDateInput(entry.startAt);
        let list = map.get(key);
        if (!list) {
          list = [];
          map.set(key, list);
        }
        list.push(entry);
        continue;
      }
      const clampedStart = Math.max(minMs, entry.startAt);
      const clampedEnd = Math.min(maxMs, entry.endAt);
      if (clampedEnd <= clampedStart) continue;
      const firstDay = startOfDay(new Date(clampedStart));
      const lastDayMs = startOfDay(new Date(clampedEnd - 1)).getTime();
      let d = firstDay;
      while (d.getTime() <= lastDayMs) {
        const key = toLocalDateInput(d.getTime());
        let list = map.get(key);
        if (!list) {
          list = [];
          map.set(key, list);
        }
        list.push(entry);
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      }
    }
    return map;
  }, [combinedEntries, windowRange]);

  const entriesForDay = useCallback(
    (day: Date): CalendarDisplayEntry[] => {
      const ds = startOfDay(day).getTime();
      if (ds >= windowRange.start && ds < windowRange.end) {
        return entriesByDayMap.get(toLocalDateInput(ds)) ?? [];
      }
      const de = ds + 86_400_000 - 1;
      return combinedEntries.filter(
        (e) => e.startAt <= de && (e.endAt > ds || (e.endAt === e.startAt && e.startAt >= ds))
      );
    },
    [entriesByDayMap, combinedEntries, windowRange]
  );

  const selectedDayEntries = useMemo(
    () => entriesForDay(selectedDay),
    [entriesForDay, selectedDay]
  );

  const overdueEntries = useMemo(() => {
    const cutoffMs = nowTickMs - 30 * 86_400_000;
    return combinedEntries
      .filter(
        (e) =>
          !e.isRecurringInstance &&
          (!e.sourceEvent?.recurrence || e.sourceEvent.recurrence === 'none') &&
          e.startAt >= cutoffMs &&
          isCalendarEntryOverdue(e, nowTickMs)
      )
      .slice(0, 8);
  }, [combinedEntries, nowTickMs]);

  const upcomingEntries = useMemo(() => {
    const nowStart = startOfDay(new Date(nowTickMs)).getTime();
    const selStart = startOfDay(selectedDay).getTime();
    const selEnd = selStart + 86_400_000 - 1;
    const horizonEnd = nowStart + 14 * 86_400_000;
    return combinedEntries
      .filter(
        (e) =>
          !e.isDone &&
          e.startAt >= nowStart &&
          e.startAt <= horizonEnd &&
          !(e.startAt <= selEnd && e.endAt >= selStart)
      )
      .slice(0, 8);
  }, [combinedEntries, selectedDay, nowTickMs]);

  const allUnscheduledTasks = useMemo(() => {
    const scheduledTaskKeys = new Set(
      events
        .filter((ev) => ev.linkedItemId)
        .map((ev) => `${ev.linkedItemId}:${ev.title.trim().toLowerCase()}`)
    );
    return tasks.filter((task) => {
      if (taskDoneOverrides[task.id] ?? task.done) return false;
      const overrideDue = Object.prototype.hasOwnProperty.call(taskDueOverrides, task.id)
        ? taskDueOverrides[task.id]
        : undefined;
      const effDue = overrideDue !== undefined ? overrideDue : task.dueAt;
      if (effDue != null) return false;
      if (itemMap.get(task.itemId)?.remindAt != null) return false;
      return !scheduledTaskKeys.has(`${task.itemId}:${task.text.trim().toLowerCase()}`);
    });
  }, [tasks, events, itemMap, taskDoneOverrides, taskDueOverrides]);

  const unscheduledTasks = useMemo(() => {
    const q = unscheduledQuery.trim().toLowerCase();
    const list = q
      ? allUnscheduledTasks.filter(
          (task) =>
            task.text.toLowerCase().includes(q) ||
            (task.itemTitle || '').toLowerCase().includes(q)
        )
      : allUnscheduledTasks;
    return list.slice(0, 20);
  }, [allUnscheduledTasks, unscheduledQuery]);

  const openCreateSheetForDay = (day: Date, seed?: CalendarEventSheetSeed) => {
    setActiveEvent(null);
    setSheetInitialMode('edit');
    setSheetSeed({
      dateStr: toLocalDateInput(day.getTime()),
      startTime: '10:00',
      hasEndTime: false,
      kind: 'event',
      ...seed,
    });
    setSheetOpen(true);
  };

  const openViewSheet = (ev: CalendarEvent, initialMode: 'view' | 'edit' = 'view') => {
    setActiveEvent(ev);
    setSheetInitialMode(initialMode);
    setSheetSeed(null);
    setSheetOpen(true);
  };

  const handleSaveSheet = async (input: CalendarEventInput) => {
    const saved = await window.kapsula.upsertCalendarEvent(input);
    if (activeEvent && saved.id === activeEvent.id) {
      setActiveEvent(saved);
    }
    toast.success(input.id ? t('cal.toast.updated') : t('cal.toast.added'));
    await loadCalendar();
  };

  const handleQuickPatchEvent = async (input: CalendarEventInput) => {
    const saved = await window.kapsula.upsertCalendarEvent(input);
    if (activeEvent && saved.id === activeEvent.id) {
      setActiveEvent(saved);
    }
    await loadCalendar();
  };

  const handleQuickCreateFromPopover = async (payload: CalendarQuickCreatePayload) => {
    const saved = await window.kapsula.upsertCalendarEvent({
      title: payload.title,
      startAt: payload.startAt,
      endAt: payload.endAt,
      allDay: payload.allDay,
      hasEndTime: payload.hasEndTime,
      location: payload.location,
      notes: payload.notes,
      kind: 'event',
      color: payload.color,
    });
    const targetDay = startOfDay(new Date(saved.startAt));
    setSelectedDay(targetDay);
    setSelectedEntryId(saved.id);
    toast.success(t('cal.toast.added'));
    await loadCalendar();
  };

  const buildEventUpsertPayload = useCallback(
    (ev: CalendarEvent, overrides: Partial<CalendarEventInput> = {}): CalendarEventInput => ({
      id: ev.id,
      title: ev.title,
      notes: ev.notes,
      location: ev.location,
      startAt: ev.startAt,
      endAt: ev.endAt,
      allDay: ev.allDay,
      hasEndTime: ev.hasEndTime,
      kind: ev.kind,
      recurrence: ev.recurrence ?? 'none',
      color: ev.color,
      linkedItemId: ev.linkedItemId,
      checklist: ev.checklist,
      attachments: ev.attachments,
      isDone: ev.isDone,
      externalSource: ev.externalSource ?? null,
      externalId: ev.externalId ?? null,
      etag: ev.etag ?? null,
      ...overrides,
    }),
    []
  );

  const handleDeleteEvent = async (id: string) => {
    const snapshot = events.find((e) => e.id === id) ?? (activeEvent?.id === id ? activeEvent : null);
    setEvents((prev) => prev.filter((e) => e.id !== id));
    if (activeEvent?.id === id) {
      setSheetOpen(false);
      setActiveEvent(null);
    }
    if (selectedEntryId === id) {
      setSelectedEntryId(null);
    }
    await window.kapsula.deleteCalendarEvent(id);

    if (snapshot) {
      const restoreInput: CalendarEventInput = {
        title: snapshot.title,
        notes: snapshot.notes,
        location: snapshot.location,
        startAt: snapshot.startAt,
        endAt: snapshot.endAt,
        allDay: snapshot.allDay,
        hasEndTime: snapshot.hasEndTime,
        kind: snapshot.kind,
        recurrence: snapshot.recurrence ?? 'none',
        color: snapshot.color,
        linkedItemId: snapshot.linkedItemId,
        checklist: snapshot.checklist,
        attachments: snapshot.attachments,
        isDone: snapshot.isDone,
      };
      toast(tCal(locale, 'cal.toast.deletedUndo', { title: snapshot.title }), {
        duration: 5500,
        action: {
          label: tCal(locale, 'cal.toast.undoAction'),
          onClick: () => {
            void window.kapsula
              .upsertCalendarEvent(restoreInput)
              .then(() => {
                toast.success(tCal(locale, 'cal.toast.restored'));
                return loadCalendar();
              })
              .catch((err) => toast.error(friendlyErrorMessage(err, undefined, locale)));
          },
        },
      });
    } else {
      toast.success(t('cal.toast.deleted'));
    }
    await loadCalendar();
  };

  const handleClearTaskDueWithUndo = async (task: VaultTaskEntry, prevDueAt: number) => {
    const resolvedTaskKey =
      task.taskKey ||
      (task.sourceType === 'voice_action' ? `va:${task.taskIndex}` : `md:${task.taskIndex}`);
    setTaskDueOverrides((prev) => ({ ...prev, [task.id]: null }));
    if (selectedEntryId === `task-${task.id}`) setSelectedEntryId(null);
    try {
      await window.kapsula.updateTaskMeta({
        itemId: task.itemId,
        taskKey: resolvedTaskKey,
        dueAt: null,
      });
      onTasksChanged?.();
      toast(tCal(locale, 'cal.toast.taskDueCleared'), {
        duration: 5500,
        action: {
          label: tCal(locale, 'cal.toast.undoAction'),
          onClick: () => {
            setTaskDueOverrides((prev) => ({ ...prev, [task.id]: prevDueAt }));
            void window.kapsula
              .updateTaskMeta({ itemId: task.itemId, taskKey: resolvedTaskKey, dueAt: prevDueAt })
              .then(() => {
                onTasksChanged?.();
                toast.success(tCal(locale, 'cal.toast.taskDueRestored'));
              })
              .catch((err) => toast.error(friendlyErrorMessage(err, undefined, locale)));
          },
        },
      });
    } catch (err) {
      setTaskDueOverrides((prev) => ({ ...prev, [task.id]: prevDueAt }));
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleClearReminderWithUndo = async (itemId: string, title: string, prevRemindAt: number) => {
    setReminderOverrides((prev) => ({ ...prev, [itemId]: null }));
    if (selectedEntryId === `rem-${itemId}`) setSelectedEntryId(null);
    try {
      await window.kapsula.updateItem(itemId, { remindAt: null });
      toast(tCal(locale, 'cal.toast.reminderCleared', { title }), {
        duration: 5500,
        action: {
          label: tCal(locale, 'cal.toast.undoAction'),
          onClick: () => {
            setReminderOverrides((prev) => ({ ...prev, [itemId]: prevRemindAt }));
            void window.kapsula
              .updateItem(itemId, { remindAt: prevRemindAt })
              .then(() => toast.success(tCal(locale, 'cal.toast.reminderRestored')))
              .catch((err) => toast.error(friendlyErrorMessage(err, undefined, locale)));
          },
        },
      });
    } catch (err) {
      setReminderOverrides((prev) => ({ ...prev, [itemId]: prevRemindAt }));
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleDeleteEntryWithUndo = async (entry: CalendarDisplayEntry) => {
    if (entry.sourceEvent) {
      await handleDeleteEvent(entry.sourceEvent.id);
      return;
    }
    if (entry.sourceTask) {
      await handleClearTaskDueWithUndo(entry.sourceTask, entry.startAt);
      return;
    }
    if (entry.isReminderOnly && entry.linkedItemId) {
      await handleClearReminderWithUndo(entry.linkedItemId, entry.title, entry.startAt);
    }
  };

  const handleRescheduleEventToDay = useCallback(
    async (
      ev: CalendarEvent,
      targetDay: Date,
      overrideSlot?: { hour: number; minute: number }
    ) => {
      const prevStartAt = ev.startAt;
      const prevEndAt = ev.endAt;
      const prevAllDay = ev.allDay;
      const prevHasEndTime = ev.hasEndTime;
      const shifted = rescheduleEventToDate(ev, targetDay, overrideSlot);

      // Instant optimistic update
      setEvents((prev) =>
        prev.map((row) =>
          row.id === ev.id
            ? {
                ...row,
                startAt: shifted.startAt,
                endAt: shifted.endAt,
                allDay: shifted.allDay,
                hasEndTime: shifted.hasEndTime,
              }
            : row
        )
      );
      setActiveEvent((prev) =>
        prev && prev.id === ev.id
          ? {
              ...prev,
              startAt: shifted.startAt,
              endAt: shifted.endAt,
              allDay: shifted.allDay,
              hasEndTime: shifted.hasEndTime,
            }
          : prev
      );

      try {
        const saved = await window.kapsula.upsertCalendarEvent(
          buildEventUpsertPayload(ev, {
            startAt: shifted.startAt,
            endAt: shifted.endAt,
            allDay: shifted.allDay,
            hasEndTime: shifted.hasEndTime,
          })
        );
        setActiveEvent((prev) => (prev && prev.id === saved.id ? saved : prev));
        setSelectedDay(startOfDay(targetDay));
        const dateFormatted = targetDay.toLocaleDateString(dateLocale, {
          day: 'numeric',
          month: 'short',
        });
        toast.success(t('cal.toast.movedTo', { date: dateFormatted }), {
          duration: 4500,
          action: {
            label: tCal(locale, 'cal.toast.undoAction'),
            onClick: () => {
              void window.kapsula
                .upsertCalendarEvent(
                  buildEventUpsertPayload(saved, {
                    startAt: prevStartAt,
                    endAt: prevEndAt,
                    allDay: prevAllDay,
                    hasEndTime: prevHasEndTime,
                  })
                )
                .then((reverted) => {
                  setActiveEvent((prev) => (prev && prev.id === reverted.id ? reverted : prev));
                  setSelectedDay(startOfDay(new Date(prevStartAt)));
                  return loadCalendar();
                })
                .catch((err) => toast.error(friendlyErrorMessage(err, undefined, locale)));
            },
          },
        });
        await loadCalendar();
      } catch (err) {
        setEvents((prev) =>
          prev.map((row) =>
            row.id === ev.id
              ? { ...row, startAt: prevStartAt, endAt: prevEndAt, allDay: prevAllDay, hasEndTime: prevHasEndTime }
              : row
          )
        );
        toast.error(friendlyErrorMessage(err, undefined, locale));
      }
    },
    [buildEventUpsertPayload, dateLocale, loadCalendar, locale, t]
  );

  const handleRescheduleEntryToDay = useCallback(
    async (
      entry: CalendarDisplayEntry,
      targetDay: Date,
      overrideSlot?: { hour: number; minute: number }
    ) => {
      if (entry.sourceEvent) {
        await handleRescheduleEventToDay(entry.sourceEvent, targetDay, overrideSlot);
        return;
      }
      const dateFormatted = targetDay.toLocaleDateString(dateLocale, {
        day: 'numeric',
        month: 'short',
      });
      if (entry.sourceTask) {
        const task = entry.sourceTask;
        const prevDue = entry.startAt;
        const nextDue = rescheduleTimestampToDate(prevDue, targetDay, overrideSlot);
        const resolvedTaskKey =
          task.taskKey ||
          (task.sourceType === 'voice_action' ? `va:${task.taskIndex}` : `md:${task.taskIndex}`);
        setTaskDueOverrides((prev) => ({ ...prev, [task.id]: nextDue }));
        try {
          await window.kapsula.updateTaskMeta({
            itemId: task.itemId,
            taskKey: resolvedTaskKey,
            dueAt: nextDue,
          });
          setSelectedDay(startOfDay(targetDay));
          onTasksChanged?.();
          toast.success(tCal(locale, 'cal.toast.taskMoved', { date: dateFormatted }));
        } catch (err) {
          setTaskDueOverrides((prev) => ({ ...prev, [task.id]: prevDue }));
          toast.error(friendlyErrorMessage(err, undefined, locale));
        }
        return;
      }
      if (entry.isReminderOnly && entry.linkedItemId) {
        const itemId = entry.linkedItemId;
        const prevRem = entry.startAt;
        const nextRem = rescheduleTimestampToDate(prevRem, targetDay, overrideSlot);
        setReminderOverrides((prev) => ({ ...prev, [itemId]: nextRem }));
        try {
          await window.kapsula.updateItem(itemId, { remindAt: nextRem });
          setSelectedDay(startOfDay(targetDay));
          toast.success(tCal(locale, 'cal.toast.reminderMoved', { date: dateFormatted }));
        } catch (err) {
          setReminderOverrides((prev) => ({ ...prev, [itemId]: prevRem }));
          toast.error(friendlyErrorMessage(err, undefined, locale));
        }
      }
    },
    [dateLocale, handleRescheduleEventToDay, locale, onTasksChanged]
  );

  const handleToggleVaultTaskEntry = async (task: VaultTaskEntry) => {
    const prevDone = taskDoneOverrides[task.id] ?? task.done;
    const nextDone = !prevDone;
    setTaskDoneOverrides((prev) => ({ ...prev, [task.id]: nextDone }));
    try {
      await window.kapsula.toggleTask({
        itemId: task.itemId,
        sourceType: task.sourceType,
        taskIndex: task.taskIndex,
        done: nextDone,
      });
      onTasksChanged?.();
    } catch (err) {
      setTaskDoneOverrides((prev) => ({ ...prev, [task.id]: prevDone }));
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleToggleEventDone = async (ev: CalendarEvent) => {
    const prevDone = ev.isDone;
    const nextDone = !prevDone;
    // Instant 0ms optimistic update in calendar list & open sheet before awaiting IPC
    setEvents((prev) =>
      prev.map((row) => (row.id === ev.id ? { ...row, isDone: nextDone } : row))
    );
    setActiveEvent((prev) => (prev && prev.id === ev.id ? { ...prev, isDone: nextDone } : prev));

    try {
      const updated = await window.kapsula.upsertCalendarEvent(
        buildEventUpsertPayload(ev, { isDone: nextDone })
      );
      if (ev.kind === 'task' && ev.linkedItemId) {
        const matchingTask = tasks.find(
          (taskItem) =>
            taskItem.itemId === ev.linkedItemId &&
            taskItem.text.trim().toLowerCase() === ev.title.trim().toLowerCase()
        );
        if (matchingTask && matchingTask.done !== nextDone) {
          await window.kapsula.toggleTask({
            itemId: matchingTask.itemId,
            sourceType: matchingTask.sourceType,
            taskIndex: matchingTask.taskIndex,
            done: nextDone,
          });
          onTasksChanged?.();
        }
      }
      if (activeEvent?.id === ev.id) {
        setActiveEvent(updated);
      }
      await loadCalendar();
    } catch (err) {
      setEvents((prev) =>
        prev.map((row) => (row.id === ev.id ? { ...row, isDone: prevDone } : row))
      );
      setActiveEvent((prev) => (prev && prev.id === ev.id ? { ...prev, isDone: prevDone } : prev));
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const handleMoveEventByDays = async (ev: CalendarEvent, deltaDays: number) => {
    await handleRescheduleEventToDay(ev, addLocalDays(ev.startAt, deltaDays));
  };

  const handleDuplicateEvent = async (ev: CalendarEvent) => {
    const shiftMs = ev.allDay ? 86_400_000 : 3_600_000;
    try {
      await window.kapsula.upsertCalendarEvent({
        title: ev.title,
        notes: ev.notes,
        location: ev.location,
        startAt: ev.startAt + shiftMs,
        endAt: ev.endAt + shiftMs,
        allDay: ev.allDay,
        hasEndTime: ev.hasEndTime,
        kind: ev.kind,
        recurrence: ev.recurrence ?? 'none',
        color: ev.color,
        linkedItemId: ev.linkedItemId,
        checklist: ev.checklist,
        attachments: ev.attachments,
        isDone: false,
      });
      toast.success(t('cal.toast.duplicated'));
      await loadCalendar();
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    }
  };

  const buildRescheduleContextEntries = (entry: CalendarDisplayEntry): ContextMenuEntry[] => {
    const todayDate = startOfDay(new Date());
    const tomorrowDate = addLocalDays(todayDate, 1);
    const plus1dDate = addLocalDays(entry.startAt, 1);
    const plus1wDate = addLocalDays(entry.startAt, 7);
    const weekendDate = computeWeekendTarget(Date.now(), entry.startAt);
    return [
      {
        type: 'item',
        id: 'move-tomorrow',
        label: t('cal.ctx.moveTomorrow'),
        icon: <ArrowRight className="w-3.5 h-3.5" />,
        onSelect: () => void handleRescheduleEntryToDay(entry, tomorrowDate),
      },
      {
        type: 'item',
        id: 'move-plus1w',
        label: tCal(locale, 'cal.ctx.movePlus1w'),
        icon: <CalendarCheck className="w-3.5 h-3.5" />,
        onSelect: () => void handleRescheduleEntryToDay(entry, plus1wDate),
      },
      {
        type: 'submenu',
        id: 'reschedule-more',
        label: tCal(locale, 'cal.ctx.rescheduleSub'),
        icon: <CalendarBlank className="w-3.5 h-3.5" />,
        items: [
          {
            type: 'item',
            id: 'move-today',
            label: tCal(locale, 'cal.ctx.moveToday'),
            onSelect: () => void handleRescheduleEntryToDay(entry, todayDate),
          },
          {
            type: 'item',
            id: 'move-plus1d',
            label: tCal(locale, 'cal.ctx.movePlus1d'),
            onSelect: () => void handleRescheduleEntryToDay(entry, plus1dDate),
          },
          {
            type: 'item',
            id: 'move-weekend',
            label: tCal(locale, 'cal.ctx.moveWeekend'),
            onSelect: () => void handleRescheduleEntryToDay(entry, weekendDate),
          },
        ],
      },
    ];
  };

  const buildEntryContextMenu = (entry: CalendarDisplayEntry): ContextMenuEntry[] => {
    if (entry.sourceEvent) {
      const ev = entry.sourceEvent;
      const itemsList: ContextMenuEntry[] = [
        {
          type: 'item',
          id: 'edit',
          label: tCal(locale, 'cal.ctx.edit'),
          icon: <PencilSimple className="w-3.5 h-3.5" />,
          onSelect: () => openViewSheet(ev, 'edit'),
        },
        {
          type: 'item',
          id: 'open',
          label: t('cal.ctx.open'),
          icon: <CalendarBlank className="w-3.5 h-3.5" />,
          onSelect: () => openViewSheet(ev, 'view'),
        },
        {
          type: 'item',
          id: 'toggle-done',
          label: ev.isDone ? t('cal.ctx.markUndone') : t('cal.ctx.markDone'),
          icon: <Check className="w-3.5 h-3.5" />,
          onSelect: () => void handleToggleEventDone(ev),
        },
      ];
      if (!entry.isRecurringInstance) {
        itemsList.push({ type: 'separator', id: 'sep-shift' }, ...buildRescheduleContextEntries(entry));
      }
      if (ev.linkedItemId) {
        itemsList.push({
          type: 'item',
          id: 'open-source',
          label: tCal(locale, 'cal.ctx.openSource'),
          icon: <LinkSimple className="w-3.5 h-3.5" />,
          onSelect: () => onOpenItem(ev.linkedItemId!),
        });
      }
      itemsList.push(
        {
          type: 'item',
          id: 'duplicate',
          label: t('cal.ctx.duplicate'),
          icon: <Copy className="w-3.5 h-3.5" />,
          onSelect: () => void handleDuplicateEvent(ev),
        },
        { type: 'separator', id: 'sep-delete' },
        {
          type: 'item',
          id: 'delete',
          label: t('cal.ctx.delete'),
          icon: <Trash className="w-3.5 h-3.5" />,
          shortcut: 'Del',
          danger: true,
          onSelect: () => void handleDeleteEvent(ev.id),
        }
      );
      return itemsList;
    }

    if (entry.sourceTask) {
      const task = entry.sourceTask;
      const taskDone = taskDoneOverrides[task.id] ?? task.done;
      return [
        {
          type: 'item',
          id: 'open-item',
          label: tCal(locale, 'cal.ctx.openSource'),
          icon: <LinkSimple className="w-3.5 h-3.5" />,
          onSelect: () => onOpenItem(task.itemId),
        },
        {
          type: 'item',
          id: 'toggle-task',
          label: taskDone ? t('cal.ctx.markUndone') : t('cal.ctx.markDone'),
          icon: <Check className="w-3.5 h-3.5" />,
          onSelect: () => void handleToggleVaultTaskEntry(task),
        },
        { type: 'separator', id: 'sep-task-shift' },
        ...buildRescheduleContextEntries(entry),
        { type: 'separator', id: 'sep-task-clear' },
        {
          type: 'item',
          id: 'clear-task-due',
          label: tCal(locale, 'cal.ctx.clearDue'),
          icon: <Trash className="w-3.5 h-3.5" />,
          danger: true,
          onSelect: () => void handleClearTaskDueWithUndo(task, entry.startAt),
        },
      ];
    }

    if (entry.isReminderOnly && entry.linkedItemId) {
      return [
        {
          type: 'item',
          id: 'open-source',
          label: tCal(locale, 'cal.ctx.openSource'),
          icon: <LinkSimple className="w-3.5 h-3.5" />,
          onSelect: () => onOpenItem(entry.linkedItemId!),
        },
        { type: 'separator', id: 'sep-rem-shift' },
        ...buildRescheduleContextEntries(entry),
        { type: 'separator', id: 'sep-rem-clear' },
        {
          type: 'item',
          id: 'clear-reminder',
          label: tCal(locale, 'cal.ctx.clearReminder'),
          icon: <Trash className="w-3.5 h-3.5" />,
          danger: true,
          onSelect: () => void handleClearReminderWithUndo(entry.linkedItemId!, entry.title, entry.startAt),
        },
      ];
    }

    return [];
  };

  const scheduleVaultTaskAt = useCallback(
    async (
      task: {
        id?: string;
        itemId: string;
        sourceType?: 'markdown' | 'voice_action';
        taskIndex?: number;
        taskKey?: string;
        text: string;
      },
      dueAtMs: number,
      hasEndTime: boolean
    ) => {
      if (task.sourceType && typeof task.taskIndex === 'number') {
        if (task.id) {
          setTaskDueOverrides((prev) => ({ ...prev, [task.id!]: dueAtMs }));
        }
        const resolvedTaskKey =
          task.taskKey ||
          (task.sourceType === 'voice_action' ? `va:${task.taskIndex}` : `md:${task.taskIndex}`);
        await window.kapsula.updateTaskMeta({
          itemId: task.itemId,
          taskKey: resolvedTaskKey,
          dueAt: dueAtMs,
        });
        onTasksChanged?.();
      } else {
        await window.kapsula.upsertCalendarEvent({
          title: task.text,
          startAt: dueAtMs,
          endAt: dueAtMs + 1_800_000,
          hasEndTime,
          linkedItemId: task.itemId,
          kind: 'task',
          color: '#3B82F6',
        });
      }
    },
    [onTasksChanged]
  );

  const startEntryDrag = (entry: CalendarDisplayEntry, e: React.DragEvent) => {
    if (entry.isRecurringInstance) return;
    setDraggingEntryId(entry.id);
    if (entry.sourceEvent) {
      e.dataTransfer.setData('text/kapsula-cal-event-id', entry.sourceEvent.id);
      e.dataTransfer.effectAllowed = 'move';
    } else if (entry.sourceTask) {
      e.dataTransfer.setData('text/kapsula-cal-entry-id', entry.id);
      e.dataTransfer.effectAllowed = 'move';
    } else if (entry.isReminderOnly && entry.linkedItemId) {
      e.dataTransfer.setData('text/kapsula-cal-entry-id', entry.id);
      e.dataTransfer.effectAllowed = 'move';
    }
  };

  const endEntryDrag = () => {
    setDraggingEntryId(null);
    setDragOverDayKey(null);
    setDragOverSlot(null);
  };

  // Drag & Drop: move event, scheduled task, reminder, or unscheduled task onto a target day (or 30-min time slot)
  const handleDropOnDay = async (
    targetDay: Date,
    dataTransfer: DataTransfer,
    overrideSlotTime?: { hour: number; minute: number }
  ) => {
    setDragOverDayKey(null);
    setDragOverSlot(null);
    setDraggingEntryId(null);

    const eventId = dataTransfer.getData('text/kapsula-cal-event-id');
    if (eventId) {
      const ev = events.find((e) => e.id === eventId);
      if (!ev) return;
      await handleRescheduleEventToDay(ev, targetDay, overrideSlotTime);
      return;
    }

    const calEntryId = dataTransfer.getData('text/kapsula-cal-entry-id');
    if (calEntryId) {
      const foundEntry = combinedEntries.find((e) => e.id === calEntryId);
      if (foundEntry) {
        await handleRescheduleEntryToDay(foundEntry, targetDay, overrideSlotTime);
        return;
      }
    }

    const taskRaw = dataTransfer.getData('text/kapsula-task-json');
    if (taskRaw) {
      try {
        const parsedTask = JSON.parse(taskRaw) as {
          id?: string;
          itemId: string;
          sourceType?: 'markdown' | 'voice_action';
          taskIndex?: number;
          taskKey?: string;
          text: string;
        };
        const slot = new Date(targetDay);
        slot.setHours(overrideSlotTime?.hour ?? 12, overrideSlotTime?.minute ?? 0, 0, 0);
        await scheduleVaultTaskAt(parsedTask, slot.getTime(), Boolean(overrideSlotTime));
        setSelectedDay(startOfDay(targetDay));
        toast.success(
          t('cal.toast.taskScheduled', {
            date: targetDay.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' }),
          })
        );
        await loadCalendar();
      } catch {
        // ignore
      }
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickLine.trim();
    if (!clean || quickAddingRef.current) return;
    quickAddingRef.current = true;
    try {
      const parsed = parseRussianEvent(clean, Date.now(), selectedDay.getTime(), locale);
      if (parsed) {
        await window.kapsula.upsertCalendarEvent({
          title: parsed.title || clean,
          startAt: parsed.startAt,
          endAt: parsed.endAt,
          allDay: parsed.allDay,
          hasEndTime: parsed.hasEndTime,
          location: parsed.location,
          notes: parsed.notes,
          kind: 'event',
          color: '#E86A33',
        });
        setQuickLine('');
        const targetDay = startOfDay(new Date(parsed.startAt));
        setSelectedDay(targetDay);
        setCursorDate(new Date(targetDay.getFullYear(), targetDay.getMonth(), 1));
        toast.success(t('cal.toast.parsedAdded', { label: parsed.label }));
        await loadCalendar();
        return;
      }

      const dayStart = new Date(selectedDay);
      dayStart.setHours(10, 0, 0, 0);
      await window.kapsula.upsertCalendarEvent({
        title: clean,
        startAt: dayStart.getTime(),
        endAt: dayStart.getTime() + 1_800_000,
        hasEndTime: false,
        kind: 'event',
        color: '#E86A33',
      });
      setQuickLine('');
      toast.success(t('cal.toast.addedSelectedDay'));
      await loadCalendar();
    } catch (err) {
      toast.error(friendlyErrorMessage(err, undefined, locale));
    } finally {
      quickAddingRef.current = false;
    }
  };

  const handleOpenQuickDetails = () => {
    const clean = quickLine.trim();
    const parsed = clean ? parseRussianEvent(clean, Date.now(), selectedDay.getTime(), locale) : null;
    if (parsed) {
      const d = new Date(parsed.startAt);
      openCreateSheetForDay(d, {
        title: parsed.title,
        dateStr: toLocalDateInput(parsed.startAt),
        startTime: toLocalTimeInput(parsed.startAt),
        allDay: parsed.allDay,
        hasEndTime: parsed.hasEndTime,
        durationMin: parsed.hasEndTime
          ? Math.max(15, Math.round((parsed.endAt - parsed.startAt) / 60_000))
          : undefined,
        location: parsed.location,
        notes: parsed.notes,
      });
    } else {
      openCreateSheetForDay(selectedDay, { title: clean });
    }
  };

  const handleEntryClick = (entry: CalendarDisplayEntry) => {
    if (entry.sourceEvent) {
      openViewSheet(entry.sourceEvent);
      return;
    }
    if (entry.linkedItemId) {
      onOpenItem(entry.linkedItemId);
    }
  };

  const monthLabel = useMemo(() => {
    if (mode === 'day') {
      const dayFmt = new Intl.DateTimeFormat(dateLocale, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(cursorDate);
      return dayFmt.charAt(0).toUpperCase() + dayFmt.slice(1);
    }
    const fmt = new Intl.DateTimeFormat(dateLocale, { month: 'long', year: 'numeric' })
      .format(cursorDate)
      .replace(/\s*г\.?$/i, '');
    return fmt.charAt(0).toUpperCase() + fmt.slice(1);
  }, [cursorDate, dateLocale, mode]);

  const nowDate = useMemo(() => new Date(nowTickMs), [nowTickMs]);
  const today = useMemo(() => startOfDay(nowDate), [nowDate]);
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const nowLineTopPx = (nowMinutes / 60) * HOUR_ROW_PX;

  const selectedDayTitle = useMemo(() => {
    const raw = selectedDay.toLocaleDateString(dateLocale, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [selectedDay, dateLocale]);

  const shiftPeriod = useCallback(
    (dir: -1 | 1) => {
      hasNavigatedRef.current = true;
      setNavDir(dir);
      if (mode === 'day') {
        const nextDay = new Date(
          cursorDate.getFullYear(),
          cursorDate.getMonth(),
          cursorDate.getDate() + dir
        );
        setCursorDate(nextDay);
        setSelectedDay(nextDay);
        return;
      }
      if (mode === 'week') {
        setCursorDate(
          (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + dir * 7)
        );
        return;
      }
      setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
    },
    [cursorDate, mode]
  );

  const visibleGridDays = useMemo(
    () => (mode === 'day' ? [startOfDay(cursorDate)] : weekDays),
    [mode, cursorDate, weekDays]
  );

  // Auto-scroll 24h time grid to 07:00 after AnimatePresence mounts Week or Day view
  useEffect(() => {
    if (mode !== 'week' && mode !== 'day') {
      scrolledModeRef.current = null;
    }
  }, [mode]);

  const setTimeGridScrollNode = useCallback(
    (node: HTMLDivElement | null) => {
      timeGridScrollRef.current = node;
      if (!node) return;
      if ((mode === 'week' || mode === 'day') && scrolledModeRef.current !== mode) {
        scrolledModeRef.current = mode;
        // Leave 14px breathing room above 07:00 so the hour label (-mt-1.5) is never clipped
        const targetTop = Math.max(0, 7 * HOUR_ROW_PX - 14);
        node.scrollTop = targetTop;
        window.requestAnimationFrame(() => {
          if (timeGridScrollRef.current === node) {
            node.scrollTop = targetTop;
          }
        });
      }
    },
    [mode]
  );

  const switchCalendarMode = useCallback(
    (nextMode: CalendarMode) => {
      hasNavigatedRef.current = true;
      if (nextMode === 'day') {
        setCursorDate(selectedDay);
      } else if (nextMode === 'week') {
        const inWeek = weekDays.some((d) => sameDay(d, selectedDay));
        if (!inWeek) {
          setCursorDate(selectedDay);
        }
      }
      setMode(nextMode);
    },
    [selectedDay, weekDays]
  );

  // Drag-to-create and bottom-edge drag-to-resize on 24h grid
  useEffect(() => {
    const applyDragMove = (clientY: number) => {
      const dc = dragCreateMetaRef.current;
      if (dc) {
        const relY = Math.max(0, Math.min(24 * HOUR_ROW_PX, clientY - dc.columnTop));
        const snappedMin = Math.min(
          23 * 60 + 30,
          Math.max(0, Math.floor((relY / HOUR_ROW_PX) * 2) * 30)
        );
        if (snappedMin !== dc.currentMin) {
          dc.currentMin = snappedMin;
          setDragCreateDraft({
            dayKey: dc.dayKey,
            anchorMin: dc.anchorMin,
            currentMin: snappedMin,
          });
        }
      }

      const rs = resizeMetaRef.current;
      if (rs) {
        const deltaSteps = Math.round((clientY - rs.startY) / (HOUR_ROW_PX / 4));
        const nextEndMin = Math.max(
          rs.minEndMin,
          Math.min(24 * 60, rs.initialEndMin + deltaSteps * 15)
        );
        if (nextEndMin !== rs.currentEndMin) {
          rs.currentEndMin = nextEndMin;
          setResizingDraft({ entryId: rs.entryId, endMin: nextEndMin });
        }
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragCreateMetaRef.current && !resizeMetaRef.current) return;
      pendingDragMoveRef.current = { clientY: e.clientY };
      if (dragMoveRafRef.current === null) {
        dragMoveRafRef.current = window.requestAnimationFrame(() => {
          dragMoveRafRef.current = null;
          const pending = pendingDragMoveRef.current;
          pendingDragMoveRef.current = null;
          if (pending) {
            applyDragMove(pending.clientY);
          }
        });
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (dragMoveRafRef.current !== null) {
        window.cancelAnimationFrame(dragMoveRafRef.current);
        dragMoveRafRef.current = null;
      }
      if (pendingDragMoveRef.current) {
        const pending = pendingDragMoveRef.current;
        pendingDragMoveRef.current = null;
        applyDragMove(pending.clientY);
      }

      const dc = dragCreateMetaRef.current;
      if (dc) {
        dragCreateMetaRef.current = null;
        setDragCreateDraft(null);
        const movedPx = Math.abs(e.clientY - dc.startY);
        if (movedPx >= 10 || dc.currentMin !== dc.anchorMin) {
          const minStart = Math.min(dc.anchorMin, dc.currentMin);
          const minEnd = Math.min(
            24 * 60,
            Math.max(minStart + 30, Math.max(dc.anchorMin, dc.currentMin) + 30)
          );
          const pad = (n: number) => String(n).padStart(2, '0');
          const startTime = `${pad(Math.floor(minStart / 60))}:${pad(minStart % 60)}`;
          suppressNextSlotClickRef.current = true;
          window.setTimeout(() => {
            suppressNextSlotClickRef.current = false;
          }, 0);
          setSelectedDay(startOfDay(dc.day));
          openCreateSheetForDay(dc.day, {
            dateStr: dc.dayKey,
            startTime,
            hasEndTime: true,
            durationMin: Math.max(30, minEnd - minStart),
          });
        }
      }

      const rs = resizeMetaRef.current;
      if (rs) {
        resizeMetaRef.current = null;
        setResizingDraft(null);
        suppressNextEventClickRef.current = true;
        window.setTimeout(() => {
          suppressNextEventClickRef.current = false;
        }, 0);
        if (rs.currentEndMin !== rs.initialEndMin) {
          const nextEndAt = Math.max(
            rs.sourceEvent.startAt + 15 * 60_000,
            rs.dayStartMs + rs.currentEndMin * 60_000
          );
          if (nextEndAt !== rs.sourceEvent.endAt) {
            void window.kapsula
              .upsertCalendarEvent(
                buildEventUpsertPayload(rs.sourceEvent, {
                  endAt: nextEndAt,
                  hasEndTime: true,
                })
              )
              .then(() => {
                toast.success(t('cal.toast.resized'));
                return loadCalendar();
              })
              .catch((err) => {
                toast.error(friendlyErrorMessage(err, undefined, locale));
              });
          }
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      if (dragMoveRafRef.current !== null) {
        window.cancelAnimationFrame(dragMoveRafRef.current);
        dragMoveRafRef.current = null;
      }
      pendingDragMoveRef.current = null;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [buildEventUpsertPayload, loadCalendar, locale, t]);

  // Keyboard shortcuts (T, ArrowLeft/Right, 1-4, N, Delete/Backspace, Escape) ignored when typing or dialogs open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        sheetOpen ||
        syncPopoverOpen ||
        openOverflowDayKey !== null ||
        quickCreateDayKey !== null ||
        openRescheduleEntryId !== null
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (e.code === 'KeyT') {
        e.preventDefault();
        const now = startOfDay(new Date());
        setCursorDate(now);
        setSelectedDay(now);
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        openCreateSheetForDay(selectedDay);
      } else if (e.key === 'Escape' && selectedEntryId) {
        e.preventDefault();
        setSelectedEntryId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedEntryId) {
        const selectedEntry = combinedEntries.find((entry) => entry.id === selectedEntryId);
        if (selectedEntry && !selectedEntry.isRecurringInstance) {
          e.preventDefault();
          void handleDeleteEntryWithUndo(selectedEntry);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        shiftPeriod(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        shiftPeriod(1);
      } else if (e.key === '1') {
        e.preventDefault();
        switchCalendarMode('month');
      } else if (e.key === '2') {
        e.preventDefault();
        switchCalendarMode('week');
      } else if (e.key === '3') {
        e.preventDefault();
        switchCalendarMode('day');
      } else if (e.key === '4') {
        e.preventDefault();
        switchCalendarMode('agenda');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    sheetOpen,
    syncPopoverOpen,
    openOverflowDayKey,
    quickCreateDayKey,
    openRescheduleEntryId,
    selectedEntryId,
    selectedDay,
    combinedEntries,
    shiftPeriod,
    switchCalendarMode,
  ]);

  const agendaEntries = useMemo(() => {
    const todayStart = today.getTime();
    return combinedEntries.filter((e) => {
      if (agendaFilter === 'events' && !e.sourceEvent) return false;
      if (agendaFilter === 'tasks' && !e.sourceTask) return false;
      if (agendaFilter === 'overdue') {
        return (
          !e.isRecurringInstance &&
          (!e.sourceEvent?.recurrence || e.sourceEvent.recurrence === 'none') &&
          isCalendarEntryOverdue(e, nowTickMs)
        );
      }
      if (hidePastAgenda && e.endAt < todayStart && e.startAt < todayStart) {
        return false;
      }
      return true;
    });
  }, [combinedEntries, hidePastAgenda, agendaFilter, today, nowTickMs]);

  const agendaGroups = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: CalendarDisplayEntry[] }> = [];
    const byKey = new Map<string, { dayKey: string; label: string; items: CalendarDisplayEntry[] }>();
    for (const ev of agendaEntries) {
      const dayKey = toLocalDateInput(ev.startAt);
      let grp = byKey.get(dayKey);
      if (!grp) {
        const raw = new Date(ev.startAt).toLocaleDateString(dateLocale, {
          day: 'numeric',
          month: 'short',
          weekday: 'short',
        });
        grp = {
          dayKey,
          label: raw.charAt(0).toUpperCase() + raw.slice(1),
          items: [],
        };
        byKey.set(dayKey, grp);
        groups.push(grp);
      }
      grp.items.push(ev);
    }
    return groups;
  }, [agendaEntries, dateLocale]);

  const viewKey =
    mode === 'month'
      ? `m-${cursorDate.getFullYear()}-${cursorDate.getMonth()}`
      : mode === 'week'
        ? `w-${toLocalDateInput(weekDays[0]!.getTime())}`
        : mode === 'day'
          ? `d-${toLocalDateInput(cursorDate.getTime())}`
          : 'agenda';

  return (
    <div data-testid="calendar-hub-view" className="@container flex flex-col gap-3 pb-4">
      {/* Tactile NLP Quick Event Composer (matches TasksHubView .k-composer, zero mount jitter) */}
      <form
        onSubmit={handleQuickAdd}
        className="k-composer px-4 py-2 flex flex-col gap-1.5"
      >
        <div className="flex items-center gap-2.5 min-h-8">
          <Plus weight="bold" className="w-4 h-4 text-[var(--k-ink-muted)] shrink-0" />
          <input
            type="text"
            data-testid="calendar-quick-input"
            value={quickLine}
            onChange={(e) => setQuickLine(e.target.value)}
            placeholder={t('cal.quickAddPlaceholder', {
              date: selectedDay.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' }),
            })}
            className="flex-1 min-w-0 bg-transparent border-none outline-none text-[14px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)]"
          />
          {quickLine.trim() ? (
            <>
              <button
                type="button"
                onClick={handleOpenQuickDetails}
                className="k-pill-raised h-8 px-3 rounded-[11px] text-[12px] font-medium cursor-pointer shrink-0"
              >
                {t('cal.moreDetailsBtn')}
              </button>
              <button
                type="submit"
                className="k-cta-primary h-8 px-3.5 text-[13px] font-semibold cursor-pointer shrink-0"
              >
                {t('common.add')}
              </button>
            </>
          ) : null}
        </div>

        <AnimatePresence initial={false}>
          {parsedQuick ? (
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={SLIDE_SONA}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-2 pl-6 pt-1 text-[12px] text-[var(--k-ink-secondary)]">
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--k-accent-soft)] text-[var(--k-accent)] px-2 py-0.5 font-medium k-tabular">
                  <CalendarBlank weight="fill" className="w-3 h-3" />
                  {parsedQuick.label}
                </span>
                <span className="font-medium text-[var(--k-ink-primary)] truncate max-w-[320px]">
                  {parsedQuick.title}
                </span>
                {parsedQuick.location ? (
                  <span className="inline-flex items-center gap-1 text-[var(--k-ink-muted)]">
                    <MapPin className="w-3 h-3" />
                    {parsedQuick.location}
                  </span>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </form>

      {/* Clean Sculptural Navigation Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="k-well inline-flex items-center h-9 rounded-[13px] p-[3px] gap-0.5">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label={t('cal.prevPeriodAria')}
              className="k-interactive w-7.5 h-7.5 rounded-[10px] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] inline-flex items-center justify-center cursor-pointer"
            >
              <CaretLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="calendar-today-btn"
              onClick={() => {
                hasNavigatedRef.current = true;
                const now = startOfDay(new Date());
                setCursorDate(now);
                setSelectedDay(now);
              }}
              className="k-interactive h-7.5 px-3 rounded-[10px] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] text-[12px] font-medium text-[var(--k-ink-primary)] cursor-pointer"
            >
              {t('common.today')}
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label={t('cal.nextPeriodAria')}
              className="k-interactive w-7.5 h-7.5 rounded-[10px] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] inline-flex items-center justify-center cursor-pointer"
            >
              <CaretRight className="w-4 h-4" />
            </button>
          </div>
          <h1 className="m-0 text-[20px] font-semibold tracking-[-0.02em] k-tabular">{monthLabel}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<CalendarMode>
            size="sm"
            value={mode}
            onChange={switchCalendarMode}
            className="h-9"
            options={[
              { value: 'month', label: t('cal.view.month'), icon: <CalendarBlank className="w-3.5 h-3.5" /> },
              { value: 'week', label: t('cal.view.week') },
              { value: 'day', label: t('cal.view.day') },
              { value: 'agenda', label: t('cal.view.agenda'), icon: <ListBullets className="w-3.5 h-3.5" /> },
            ]}
          />

          <PopoverSurface
            open={syncPopoverOpen}
            onOpenChange={setSyncPopoverOpen}
            align="end"
            widthClass="w-72"
            trigger={
              <button
                type="button"
                aria-pressed={syncPopoverOpen}
                title={t('settings.tab.sync')}
                className="k-pill-raised inline-flex items-center justify-center gap-1.5 h-9 px-2.5 @[1120px]:px-3 rounded-[12px] text-[12px] font-medium cursor-pointer"
              >
                <ArrowsClockwise size={16} className={syncStatus?.connected ? 'text-[var(--k-emerald)]' : ''} />
                <span className="sr-only @[1120px]:not-sr-only">{t('settings.tab.sync')}</span>
              </button>
            }
          >
            <div className="space-y-2.5 text-[13px]">
              <div className="space-y-1">
                <div className="font-semibold text-[var(--k-ink-primary)]">{t('cal.gcal.title')}</div>
                <div className="text-[12px] text-[var(--k-ink-muted)]">
                  {syncStatus?.connected
                    ? syncStatus.email
                      ? t('cal.gcal.connectedEmail', { email: syncStatus.email })
                      : t('cal.gcal.connected')
                    : t('cal.gcal.connectHint')}
                </div>
              </div>

              {syncStatus?.connected ? (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      const res = await window.kapsula.syncCalendarNow();
                      toast.success(t('cal.toast.synced', { imported: res.imported, pushed: res.pushed }));
                      await loadCalendar();
                    } catch (err) {
                      toast.error(friendlyErrorMessage(err, t('cal.toast.syncError'), locale));
                    } finally {
                      setSyncing(false);
                      setSyncPopoverOpen(false);
                    }
                  }}
                  className="k-interactive w-full h-8.5 px-3 rounded-[11px] bg-[var(--k-emerald-soft)] text-[var(--k-emerald)] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowsClockwise className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{t('cal.gcal.syncNow')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSyncPopoverOpen(false);
                    onOpenIntegrations();
                  }}
                  className="k-pill-raised w-full h-8.5 px-3 rounded-[11px] font-medium cursor-pointer"
                >
                  {t('cal.gcal.setup')}
                </button>
              )}

              <div className="mx-1 h-px bg-[var(--k-border-hairline)]/60" />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    setSyncPopoverOpen(false);
                    const r = await window.kapsula.importCalendarIcs();
                    if (r.imported > 0) {
                      toast.success(t('cal.toast.importedCount', { count: r.imported }));
                      await loadCalendar();
                    }
                  }}
                  className="k-pill-raised h-8 px-2.5 rounded-[10px] text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UploadSimple className="w-3.5 h-3.5" />
                  <span>{t('cal.icsImport')}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setSyncPopoverOpen(false);
                    const r = await window.kapsula.exportCalendarIcs();
                    if (r.path) toast.success(t('cal.toast.exportedCount', { count: r.exported }));
                  }}
                  className="k-pill-raised h-8 px-2.5 rounded-[10px] text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <DownloadSimple className="w-3.5 h-3.5" />
                  <span>{t('cal.icsExport')}</span>
                </button>
              </div>
            </div>
          </PopoverSurface>

          <motion.button
            type="button"
            data-testid="calendar-add-event-btn"
            data-no-press-scale="true"
            whileTap={TAP_SONA}
            transition={SPRING_SONA}
            onClick={() => openCreateSheetForDay(selectedDay)}
            className="k-cta-primary inline-flex items-center gap-1.5 h-9 px-4 text-[13px] font-semibold cursor-pointer"
          >
            <Plus weight="bold" className="w-3.5 h-3.5" />
            <span>{t('cal.kind.event')}</span>
          </motion.button>
        </div>
      </div>

      {/* Main Two-Pane Calendar Grid + Streamlined Right Inspector */}
      <div
        className={`grid grid-cols-1 @[840px]:grid-cols-[minmax(0,1fr)_292px] gap-4 ${
          mode === 'agenda' ? 'items-start' : 'items-stretch'
        }`}
      >
        <div
          className={
            mode === 'agenda'
              ? 'min-w-0'
              : 'k-calendar-surface rounded-[22px] overflow-hidden'
          }
        >
          <motion.div
            key={viewKey}
            initial={
              !hasNavigatedRef.current || prefersReduced
                ? false
                : { opacity: 0.72, transform: `translate3d(${navDir * 10}px, 0, 0)` }
            }
            animate={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 1, transform: 'translate3d(0, 0, 0)' }
            }
            transition={QUICK_SONA}
          >
              {mode === 'month' ? (
                <>
                  <div className="grid grid-cols-7 border-b border-[var(--k-border-hairline)]/60 bg-[color-mix(in_srgb,var(--well)_55%,transparent)]">
                    {weekdaysShort.map((wd, wdIdx) => (
                      <div
                        key={wd}
                        className={`py-2.5 text-center text-[12px] font-medium ${
                          wdIdx >= 5 ? 'text-[var(--k-accent)]/85' : 'text-[var(--k-ink-muted)]'
                        }`}
                      >
                        {wd}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 auto-rows-[88px]">
                    {monthCells.map((day, idx) => {
                      const dayKey = toLocalDateInput(day.getTime());
                      const inMonth = day.getMonth() === cursorDate.getMonth();
                      const isToday = sameDay(day, today);
                      const isSelected = sameDay(day, selectedDay);
                      const isWeekend = idx % 7 >= 5;
                      const isDragOver = dragOverDayKey === dayKey;
                      const dayEntries = entriesForDay(day);
                      const overflowCount = Math.max(0, dayEntries.length - 3);
                      return (
                        <div
                          key={`${day.getTime()}-${idx}`}
                          data-testid={`calendar-month-cell-${dayKey}`}
                          onClick={() => setSelectedDay(startOfDay(day))}
                          onDoubleClick={() => openCreateSheetForDay(day)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverDayKey !== dayKey) setDragOverDayKey(dayKey);
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dragOverDayKey === dayKey) {
                              setDragOverDayKey(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropOnDay(day, e.dataTransfer);
                          }}
                          className={`group/cell @container/day-cell relative h-full p-1.5 border-[var(--k-border-hairline)]/55 cursor-pointer transition-colors duration-140 overflow-hidden ${
                            (idx + 1) % 7 === 0 ? '' : 'border-r'
                          } ${idx >= 35 ? '' : 'border-b'} ${
                            isDragOver
                              ? 'bg-[var(--k-accent-soft)] ring-2 ring-inset ring-[var(--k-accent)]'
                              : isSelected
                                ? 'bg-[color-mix(in_srgb,var(--well)_72%,transparent)] shadow-[inset_0_2px_8px_rgb(0_0_0_/_18%)]'
                                : isWeekend
                                  ? 'bg-[color-mix(in_srgb,var(--well)_24%,transparent)] hover:bg-[color-mix(in_srgb,var(--ink)_4%,transparent)]'
                                  : 'hover:bg-[color-mix(in_srgb,var(--ink)_4%,transparent)]'
                          } ${!inMonth ? 'opacity-90' : ''}`}
                        >
                          {isDragOver ? (
                            <div className="pointer-events-none absolute top-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded-md bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[10px] font-semibold shadow-sm">
                              {tCal(locale, 'cal.drop.moveTo', {
                                date: day.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' }),
                              })}
                            </div>
                          ) : null}

                          <div className="flex items-center justify-between px-0.5 mb-1">
                            <span
                              className={`k-tabular inline-flex items-center justify-center w-6.5 h-6.5 rounded-full text-[12px] font-medium ${
                                isToday
                                  ? 'bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] font-semibold shadow-[0_2px_8px_var(--k-accent-glow)]'
                                  : isSelected
                                    ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-semibold'
                                    : isWeekend || !inMonth
                                      ? 'text-[var(--k-ink-muted)]'
                                      : 'text-[var(--k-ink-secondary)]'
                              }`}
                            >
                              {day.getDate()}
                            </span>

                            <CalendarQuickCreatePopover
                              open={quickCreateDayKey === dayKey}
                              onOpenChange={(nextOpen) => setQuickCreateDayKey(nextOpen ? dayKey : null)}
                              day={day}
                              onCreate={handleQuickCreateFromPopover}
                              onOpenFullEditor={({ rawText, day: targetD, selectedTime, allDay: isAllDay, color: pickedColor }) => {
                                const parsed = rawText
                                  ? parseRussianEvent(rawText, Date.now(), targetD.getTime(), locale)
                                  : null;
                                openCreateSheetForDay(targetD, {
                                  title: parsed?.title || rawText,
                                  dateStr: toLocalDateInput(parsed?.startAt ?? targetD.getTime()),
                                  startTime: selectedTime || (parsed && !parsed.allDay ? toLocalTimeInput(parsed.startAt) : '10:00'),
                                  allDay: isAllDay || Boolean(parsed?.allDay && !selectedTime),
                                  hasEndTime: Boolean(parsed?.hasEndTime || selectedTime),
                                  durationMin: parsed?.hasEndTime
                                    ? Math.max(15, Math.round((parsed.endAt - parsed.startAt) / 60_000))
                                    : selectedTime
                                      ? 60
                                      : undefined,
                                  location: parsed?.location || '',
                                  notes: parsed?.notes || '',
                                  color: pickedColor,
                                });
                              }}
                              trigger={
                                <button
                                  type="button"
                                  data-testid={`calendar-add-day-${dayKey}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDay(startOfDay(day));
                                    setQuickCreateDayKey((prev) => (prev === dayKey ? null : dayKey));
                                  }}
                                  aria-label={t('cal.addDayAria', { day: day.getDate() })}
                                  className={`${
                                    quickCreateDayKey === dayKey
                                      ? 'opacity-100 bg-[var(--k-accent-soft)] text-[var(--k-accent)]'
                                      : 'opacity-0 group-hover/cell:opacity-100 text-[var(--k-ink-muted)] hover:text-[var(--k-accent)] hover:bg-[var(--k-bg-surface-2)]'
                                  } w-5 h-5 rounded-md inline-flex items-center justify-center transition-opacity cursor-pointer`}
                                >
                                  <Plus weight="bold" className="w-3 h-3" />
                                </button>
                              }
                            />
                          </div>

                          <div className="flex flex-col gap-0.5 overflow-hidden">
                            {dayEntries.slice(0, 3).map((ev) => {
                              const isDragging = draggingEntryId === ev.id;
                              const isEntrySelected = selectedEntryId === ev.id;
                              const isOverdue = isCalendarEntryOverdue(ev, nowTickMs);
                              const canDrag = !ev.isRecurringInstance && Boolean(ev.sourceEvent || ev.sourceTask || ev.linkedItemId);
                              return (
                                <ContextMenuSurface key={ev.id} entries={buildEntryContextMenu(ev)}>
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    data-testid={`calendar-month-event-${ev.id}`}
                                    draggable={canDrag}
                                    onDragStart={(e) => startEntryDrag(ev, e)}
                                    onDragEnd={endEntryDrag}
                                    onFocus={() => setSelectedEntryId(ev.id)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDay(startOfDay(day));
                                      setSelectedEntryId(ev.id);
                                      handleEntryClick(ev);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSelectedDay(startOfDay(day));
                                        setSelectedEntryId(ev.id);
                                        handleEntryClick(ev);
                                      }
                                    }}
                                    title={`${formatEntryTimeLabel(ev, dateLocale, t('common.allDay'))} ${ev.title}`}
                                    aria-label={`${formatEntryTimeLabel(ev, dateLocale, t('common.allDay'))} ${ev.title}`}
                                    style={
                                      isOverdue
                                        ? undefined
                                        : ev.isDone
                                          ? { backgroundColor: 'color-mix(in srgb, var(--ink) 5%, transparent)' }
                                          : {
                                              backgroundColor: `color-mix(in srgb, ${ev.color} 13%, color-mix(in srgb, var(--ink) 5%, transparent))`,
                                            }
                                    }
                                    className={`group/pill relative w-full text-left flex items-center gap-1 py-[3px] px-1.5 rounded-[6px] text-[11px] hover:brightness-110 transition-[filter,opacity] cursor-pointer overflow-hidden ${
                                      isOverdue ? 'bg-[var(--k-danger-soft)]/70' : ''
                                    } ${
                                      isDragging ? 'opacity-40 scale-[0.98]' : ''
                                    } ${isEntrySelected ? 'ring-1 ring-[var(--k-accent)]/75' : ''}`}
                                  >
                                    {!ev.allDay ? (
                                      <span className="hidden @[120px]/day-cell:inline text-[10px] leading-none text-[var(--k-ink-secondary)]/85 k-tabular shrink-0">
                                        {formatTimeShort(ev.startAt, dateLocale)}
                                      </span>
                                    ) : null}
                                    <span
                                      className={`min-w-0 flex-1 whitespace-nowrap truncate font-medium leading-[1.2] group-hover/pill:pr-4 ${
                                        ev.isDone
                                          ? 'line-through text-[var(--k-ink-secondary)]'
                                          : 'text-[var(--k-ink-primary)]'
                                      }`}
                                    >
                                      {ev.title}
                                    </span>
                                    {!ev.isRecurringInstance ? (
                                      <button
                                        type="button"
                                        data-testid={`calendar-pill-delete-${ev.id}`}
                                        aria-label={tCal(locale, 'cal.aria.quickDelete')}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleDeleteEntryWithUndo(ev);
                                        }}
                                        className="absolute right-0.5 top-1 opacity-0 group-hover/pill:opacity-100 focus:opacity-100 inline-flex w-4 h-4 rounded bg-[var(--well)] hover:bg-[var(--k-danger-soft)] text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] items-center justify-center shrink-0 cursor-pointer"
                                      >
                                        <X weight="bold" className="w-2.5 h-2.5" />
                                      </button>
                                    ) : null}
                                  </div>
                                </ContextMenuSurface>
                              );
                            })}
                            {overflowCount > 0 ? (
                              <PopoverSurface
                                open={openOverflowDayKey === dayKey}
                                onOpenChange={(nextOpen) =>
                                  setOpenOverflowDayKey(nextOpen ? dayKey : null)
                                }
                                align="start"
                                widthClass="w-64"
                                trigger={
                                  <button
                                    type="button"
                                    data-testid={`calendar-overflow-${dayKey}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDay(startOfDay(day));
                                      setOpenOverflowDayKey((prev) =>
                                        prev === dayKey ? null : dayKey
                                      );
                                    }}
                                    className="k-interactive w-full text-left px-1.5 py-0.5 rounded-md text-[11px] font-medium text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer transition-colors"
                                  >
                                    {t('cal.overflowMore', { count: overflowCount })}
                                  </button>
                                }
                              >
                                <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                                  <div className="text-[12px] font-medium text-[var(--k-ink-muted)] px-1 pb-1 k-tabular">
                                    {day.toLocaleDateString(dateLocale, {
                                      day: 'numeric',
                                      month: 'long',
                                      weekday: 'short',
                                    })}
                                  </div>
                                  <div className="max-h-[240px] overflow-y-auto space-y-1">
                                    {dayEntries.map((ev) => (
                                      <button
                                        key={`pop-${ev.id}`}
                                        type="button"
                                        onClick={() => {
                                          setOpenOverflowDayKey(null);
                                          setSelectedDay(startOfDay(day));
                                          handleEntryClick(ev);
                                        }}
                                        className={`w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded-[9px] bg-[var(--k-bg-surface-2)]/70 hover:bg-[var(--k-bg-surface-3)] text-[12px] cursor-pointer transition-colors ${
                                          ev.isDone ? 'opacity-60' : ''
                                        }`}
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ backgroundColor: ev.color }}
                                        />
                                        <span className="k-mono text-[11px] text-[var(--k-ink-muted)] shrink-0">
                                          {ev.allDay
                                            ? t('common.allDay')
                                            : formatTimeShort(ev.startAt, dateLocale)}
                                        </span>
                                        <span
                                          className={`truncate font-medium ${
                                            ev.isDone
                                              ? 'line-through text-[var(--k-ink-muted)]'
                                              : 'text-[var(--k-ink-primary)]'
                                          }`}
                                        >
                                          {ev.title}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </PopoverSurface>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : mode === 'week' || mode === 'day' ? (
                /* 24h Week & Day Grid with All-Day Strip, Side-by-Side Overlap Columns & Drag Manipulation */
                <div className="flex flex-col">
                  {/* Day Headers */}
                  <div
                    className="grid pr-[6px] border-b border-[var(--k-border-hairline)]/60 bg-[color-mix(in_srgb,var(--well)_55%,transparent)]"
                    style={{
                      gridTemplateColumns:
                        mode === 'day'
                          ? '52px minmax(0, 1fr)'
                          : '52px repeat(7, minmax(0, 1fr))',
                    }}
                  >
                    <div className="py-2 text-center text-[10px] text-[var(--k-ink-muted)]" />
                    {visibleGridDays.map((day) => {
                      const isToday = sameDay(day, today);
                      const isSelected = sameDay(day, selectedDay);
                      const dayKey = toLocalDateInput(day.getTime());
                      return (
                        <button
                          key={dayKey}
                          type="button"
                          onClick={() => {
                            setSelectedDay(startOfDay(day));
                            if (mode === 'day') setCursorDate(startOfDay(day));
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverDayKey(dayKey);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropOnDay(day, e.dataTransfer);
                          }}
                          className={`py-2 px-1 flex flex-col items-center gap-0.5 border-l border-[var(--k-border-hairline)] cursor-pointer transition-colors ${
                            isSelected ? 'bg-[var(--k-accent-soft)]/35' : 'hover:bg-[var(--k-bg-surface-2)]/40'
                          }`}
                        >
                          <span className="text-[11px] font-medium text-[var(--k-ink-muted)]">
                            {weekdaysShort[(day.getDay() + 6) % 7]}
                          </span>
                          <span
                            className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[12px] font-semibold ${
                              isToday ? 'bg-[var(--k-accent)] text-[var(--k-ink-on-accent)]' : 'text-[var(--k-ink-primary)]'
                            }`}
                          >
                            {day.getDate()}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Dedicated All-Day Strip */}
                  {visibleGridDays.some((d) => partitionAllDayEntries(entriesForDay(d)).allDay.length > 0) ? (
                    <div
                      data-testid="calendar-allday-strip"
                      className="grid pr-[6px] border-b border-[var(--k-border-hairline)]/60 bg-[color-mix(in_srgb,var(--well)_32%,transparent)]"
                      style={{
                        gridTemplateColumns:
                          mode === 'day'
                            ? '52px minmax(0, 1fr)'
                            : '52px repeat(7, minmax(0, 1fr))',
                      }}
                    >
                      <div className="px-1.5 py-1.5 text-[9.5px] font-medium text-[var(--k-ink-muted)] text-right leading-tight">
                        {t('cal.allDayRow')}
                      </div>
                      {visibleGridDays.map((day) => {
                        const dayKey = toLocalDateInput(day.getTime());
                        const { allDay: allDayItems } = partitionAllDayEntries(entriesForDay(day));
                        return (
                          <div
                            key={`ad-${dayKey}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverDayKey(dayKey);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              void handleDropOnDay(day, e.dataTransfer);
                            }}
                            className="p-1 space-y-1 border-l border-[var(--k-border-hairline)] min-h-[28px]"
                          >
                            {allDayItems.map((ev) => (
                              <ContextMenuSurface key={`ad-${ev.id}`} entries={buildEntryContextMenu(ev)}>
                                <button
                                  type="button"
                                  draggable={!ev.isRecurringInstance && Boolean(ev.sourceEvent || ev.sourceTask || ev.linkedItemId)}
                                  onDragStart={(e) => startEntryDrag(ev, e)}
                                  onDragEnd={endEntryDrag}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDay(startOfDay(day));
                                    setSelectedEntryId(ev.id);
                                    handleEntryClick(ev);
                                  }}
                                  style={{
                                    backgroundColor: `color-mix(in srgb, ${ev.color} 15%, transparent)`,
                                  }}
                                  className={`w-full text-left px-2 py-0.5 rounded-[7px] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer hover:opacity-90 ${
                                    ev.isDone ? 'opacity-60' : 'text-[var(--k-ink-primary)]'
                                  } ${draggingEntryId === ev.id ? 'opacity-40' : ''}`}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: ev.color }}
                                  />
                                  <span className={`truncate ${ev.isDone ? 'line-through text-[var(--k-ink-muted)]' : ''}`}>
                                    {ev.title}
                                  </span>
                                </button>
                              </ContextMenuSurface>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* 24h Timed Scroll Area (auto-scrolled to 07:00) */}
                  <div
                    ref={setTimeGridScrollNode}
                    data-testid="calendar-time-grid-scroll"
                    className="max-h-[calc(100vh-260px)] min-h-[460px] overflow-y-scroll relative"
                  >
                    <div
                      className="grid relative"
                      style={{
                        gridTemplateColumns:
                          mode === 'day'
                            ? '52px minmax(0, 1fr)'
                            : '52px repeat(7, minmax(0, 1fr))',
                        height: `${DAY_HOURS.length * HOUR_ROW_PX}px`,
                      }}
                    >
                      {/* Hour Labels Column */}
                      <div className="relative border-r border-[var(--k-border-hairline)]">
                        {DAY_HOURS.map((h, i) => (
                          <div
                            key={h}
                            style={{ top: `${i * HOUR_ROW_PX}px`, height: `${HOUR_ROW_PX}px` }}
                            className={`absolute left-0 right-0 pr-2 text-right text-[10px] k-mono text-[var(--k-ink-muted)] ${
                              i === 0 ? 'pt-0.5' : '-mt-1.5'
                            }`}
                          >
                            {String(h).padStart(2, '0')}:00
                          </div>
                        ))}
                      </div>

                      {/* Visible Day Columns (7 for Week, 1 for Day) */}
                      {visibleGridDays.map((day) => {
                        const dayKey = toLocalDateInput(day.getTime());
                        const dayStartMs = startOfDay(day).getTime();
                        const isToday = sameDay(day, today);
                        const { timed: timedEntries } = partitionAllDayEntries(entriesForDay(day));
                        const overlapSlots = layoutOverlappingEvents(
                          timedEntries.map((ev) => ({
                            id: ev.id,
                            startAt: ev.startAt,
                            endAt:
                              resizingDraft && resizingDraft.entryId === ev.id
                                ? dayStartMs + resizingDraft.endMin * 60_000
                                : ev.endAt,
                            allDay: false,
                          })),
                          { dayStartMs, minDurationMinutes: 30 }
                        );
                        const slotById = new Map(overlapSlots.map((s) => [s.id, s]));

                        const draftBand =
                          dragCreateDraft && dragCreateDraft.dayKey === dayKey
                            ? {
                                startMin: Math.min(dragCreateDraft.anchorMin, dragCreateDraft.currentMin),
                                endMin: Math.min(
                                  24 * 60,
                                  Math.max(dragCreateDraft.anchorMin, dragCreateDraft.currentMin) + 30
                                ),
                              }
                            : null;

                        return (
                          <div
                            key={dayKey}
                            data-testid={`calendar-time-col-${dayKey}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              const rect = e.currentTarget.getBoundingClientRect();
                              const relY = Math.max(
                                0,
                                Math.min(24 * HOUR_ROW_PX - 15, e.clientY - rect.top)
                              );
                              const snappedMin = Math.min(
                                23 * 60 + 30,
                                Math.max(0, Math.round((relY / HOUR_ROW_PX) * 2) * 30)
                              );
                              if (dragOverDayKey !== dayKey) setDragOverDayKey(dayKey);
                              setDragOverSlot((prev) =>
                                prev && prev.dayKey === dayKey && prev.minute === snappedMin
                                  ? prev
                                  : { dayKey, minute: snappedMin }
                              );
                            }}
                            onDragLeave={(e) => {
                              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                if (dragOverDayKey === dayKey) setDragOverDayKey(null);
                                setDragOverSlot((prev) => (prev?.dayKey === dayKey ? null : prev));
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const relY = Math.max(
                                0,
                                Math.min(24 * HOUR_ROW_PX - 15, e.clientY - rect.top)
                              );
                              const snappedMin = Math.min(
                                23 * 60 + 30,
                                Math.max(0, Math.round((relY / HOUR_ROW_PX) * 2) * 30)
                              );
                              void handleDropOnDay(day, e.dataTransfer, {
                                hour: Math.floor(snappedMin / 60),
                                minute: snappedMin % 60,
                              });
                            }}
                            onMouseDown={(e) => {
                              if (e.button !== 0) return;
                              const target = e.target as HTMLElement;
                              if (!target.dataset.slotHour) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const relY = Math.max(
                                0,
                                Math.min(24 * HOUR_ROW_PX - 15, e.clientY - rect.top)
                              );
                              const anchorMin = Math.min(
                                23 * 60 + 30,
                                Math.max(0, Math.floor((relY / HOUR_ROW_PX) * 2) * 30)
                              );
                              dragCreateMetaRef.current = {
                                dayKey,
                                day,
                                startY: e.clientY,
                                anchorMin,
                                currentMin: anchorMin,
                                columnTop: rect.top,
                              };
                            }}
                            className={`relative border-l border-[var(--k-border-hairline)] select-none ${
                              dragOverDayKey === dayKey ? 'bg-[var(--k-accent-soft)]/30' : ''
                            }`}
                          >
                            {/* Clickable hour slots */}
                            {DAY_HOURS.map((h, i) => (
                              <div
                                key={h}
                                data-slot-hour={h}
                                onClick={() => {
                                  if (suppressNextSlotClickRef.current) return;
                                  setSelectedDay(startOfDay(day));
                                  openCreateSheetForDay(day, {
                                    startTime: `${String(h).padStart(2, '0')}:00`,
                                    hasEndTime: true,
                                    durationMin: 60,
                                  });
                                }}
                                style={{ top: `${i * HOUR_ROW_PX}px`, height: `${HOUR_ROW_PX}px` }}
                                className="absolute left-0 right-0 border-b border-[var(--k-border-hairline)]/55 hover:bg-[var(--k-bg-surface-2)]/35 cursor-pointer"
                              />
                            ))}

                            {/* Live Drag-to-Create Preview */}
                            {draftBand ? (
                              <div
                                style={{
                                  top: `${(draftBand.startMin / 60) * HOUR_ROW_PX + 1}px`,
                                  height: `${Math.max(
                                    22,
                                    ((draftBand.endMin - draftBand.startMin) / 60) * HOUR_ROW_PX - 2
                                  )}px`,
                                }}
                                className="pointer-events-none absolute left-1 right-1 z-30 rounded-lg border border-[var(--k-accent)] bg-[var(--k-accent-soft)]/70 px-1.5 py-0.5 text-[11px] k-mono font-semibold text-[var(--k-accent)]"
                              >
                                {`${String(Math.floor(draftBand.startMin / 60)).padStart(2, '0')}:${String(
                                  draftBand.startMin % 60
                                ).padStart(2, '0')}–${String(Math.floor(draftBand.endMin / 60)).padStart(
                                  2,
                                  '0'
                                )}:${String(draftBand.endMin % 60).padStart(2, '0')}`}
                              </div>
                            ) : null}

                            {/* Live Drag-Drop Slot Preview */}
                            {dragOverSlot && dragOverSlot.dayKey === dayKey ? (
                              <div
                                style={{
                                  top: `${(dragOverSlot.minute / 60) * HOUR_ROW_PX + 1}px`,
                                  height: `${HOUR_ROW_PX - 2}px`,
                                }}
                                className="pointer-events-none absolute left-1 right-1 z-30 rounded-lg border-2 border-dashed border-[var(--k-accent)] bg-[var(--k-accent-soft)]/75 px-1.5 py-0.5 text-[11px] k-mono font-semibold text-[var(--k-accent)]"
                              >
                                {tCal(locale, 'cal.drop.moveToSlot', {
                                  time: `${String(Math.floor(dragOverSlot.minute / 60)).padStart(2, '0')}:${String(
                                    dragOverSlot.minute % 60
                                  ).padStart(2, '0')}`,
                                })}
                              </div>
                            ) : null}

                            {/* Live Current Time Line */}
                            {isToday ? (
                              <div
                                style={{ top: `${nowLineTopPx}px` }}
                                className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                              >
                                <span className="w-2 h-2 rounded-full bg-[var(--k-accent)] -ml-1" />
                                <div className="flex-1 h-[1.5px] bg-[var(--k-accent)]" />
                              </div>
                            ) : null}

                            {/* Positioned Side-by-Side Timed Event Blocks */}
                            {timedEntries.map((ev) => {
                              const slot = slotById.get(ev.id);
                              const startMin = slot ? slot.startMin : 0;
                              const endMin = slot ? slot.endMin : 30;
                              const colIndex = slot ? slot.columnIndex : 0;
                              const totalCols = slot ? slot.totalColumns : 1;
                              const isNarrowWeekCol = mode === 'week' && totalCols >= 2;
                              const topPx = (startMin / 60) * HOUR_ROW_PX + 1;
                              const heightPx = Math.max(
                                22,
                                ((endMin - startMin) / 60) * HOUR_ROW_PX - 2
                              );
                              const canResize = Boolean(ev.sourceEvent && !ev.isRecurringInstance);

                              return (
                                <ContextMenuSurface key={ev.id} entries={buildEntryContextMenu(ev)}>
                                  <button
                                    type="button"
                                    data-testid={`calendar-timed-event-${ev.id}`}
                                    title={`${formatEntryTimeLabel(ev, dateLocale, t('common.allDay'))} · ${ev.title}`}
                                    draggable={!ev.isRecurringInstance && Boolean(ev.sourceEvent || ev.sourceTask || ev.linkedItemId)}
                                    onDragStart={(e) => startEntryDrag(ev, e)}
                                    onDragEnd={endEntryDrag}
                                    onFocus={() => setSelectedEntryId(ev.id)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (suppressNextEventClickRef.current) {
                                        suppressNextEventClickRef.current = false;
                                        return;
                                      }
                                      setSelectedDay(startOfDay(day));
                                      setSelectedEntryId(ev.id);
                                      handleEntryClick(ev);
                                    }}
                                    style={{
                                      top: `${topPx}px`,
                                      height: `${heightPx}px`,
                                      left: isNarrowWeekCol
                                        ? `calc(${(colIndex / totalCols) * 100}% + 1px)`
                                        : `calc(${(colIndex / totalCols) * 100}% + 2px)`,
                                      width: isNarrowWeekCol
                                        ? `calc(${100 / totalCols}% - 2px)`
                                        : `calc(${100 / totalCols}% - 4px)`,
                                      backgroundColor: `color-mix(in srgb, ${ev.color} 16%, var(--k-bg-surface-1))`,
                                      boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${ev.color} 28%, transparent)`,
                                    }}
                                    className={`group/evbtn absolute z-10 rounded-[9px] ${
                                      isNarrowWeekCol ? 'px-1.5 py-1' : 'px-2 py-1'
                                    } text-left overflow-hidden hover:opacity-95 transition-opacity duration-140 cursor-pointer ${
                                      ev.isDone ? 'opacity-60' : ''
                                    } ${draggingEntryId === ev.id ? 'opacity-40' : ''} ${
                                      selectedEntryId === ev.id ? 'ring-1 ring-[var(--k-accent)]' : ''
                                    }`}
                                  >
                                    <div className="flex items-center gap-1 min-w-0">
                                      <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ backgroundColor: ev.color }}
                                      />
                                      <span
                                        className={
                                          isNarrowWeekCol
                                            ? `text-[10px] font-semibold leading-[1.15] break-words line-clamp-3 ${
                                                ev.isDone ? 'line-through text-[var(--k-ink-muted)]' : 'text-[var(--k-ink-primary)]'
                                              }`
                                            : `text-[11px] font-semibold truncate leading-tight ${
                                                ev.isDone ? 'line-through text-[var(--k-ink-muted)]' : 'text-[var(--k-ink-primary)]'
                                              }`
                                        }
                                      >
                                        {ev.title}
                                      </span>
                                    </div>
                                    {!isNarrowWeekCol && heightPx >= 36 ? (
                                      <div className="pl-2.5 text-[10px] k-mono text-[var(--k-ink-secondary)] truncate">
                                        {formatEntryTimeLabel(ev, dateLocale, t('common.allDay'))}
                                      </div>
                                    ) : null}
                                    {canResize ? (
                                      <span
                                        data-testid={`calendar-resize-handle-${ev.id}`}
                                        onMouseDown={(e) => {
                                          e.stopPropagation();
                                          e.preventDefault();
                                          const sDate = new Date(ev.startAt);
                                          const eDate = new Date(ev.endAt);
                                          const startM = sDate.getHours() * 60 + sDate.getMinutes();
                                          const sameEndDay = sameDay(sDate, eDate);
                                          const initEndM = sameEndDay
                                            ? Math.max(startM + 15, eDate.getHours() * 60 + eDate.getMinutes())
                                            : 24 * 60;
                                          resizeMetaRef.current = {
                                            entryId: ev.id,
                                            sourceEvent: ev.sourceEvent!,
                                            dayStartMs,
                                            startY: e.clientY,
                                            initialEndMin: initEndM,
                                            currentEndMin: initEndM,
                                            minEndMin: Math.min(24 * 60, startM + 15),
                                          };
                                        }}
                                        onClick={(e) => e.stopPropagation()}
                                        className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize opacity-0 group-hover/evbtn:opacity-100 bg-[var(--k-accent)]/25 transition-opacity"
                                      />
                                    ) : null}
                                  </button>
                                </ContextMenuSurface>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-0.5">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          ['all', tCal(locale, 'cal.agenda.filterAll')],
                          ['events', tCal(locale, 'cal.agenda.filterEvents')],
                          ['tasks', tCal(locale, 'cal.agenda.filterTasks')],
                          ['overdue', tCal(locale, 'cal.agenda.filterOverdue')],
                        ] as const
                      ).map(([fId, fLabel]) => {
                        const active = agendaFilter === fId;
                        return (
                          <button
                            key={fId}
                            type="button"
                            data-testid={`calendar-agenda-filter-${fId}`}
                            onClick={() => setAgendaFilter(fId)}
                            className={`k-interactive h-7.5 px-3 rounded-[10px] text-[12px] font-medium cursor-pointer transition-[color,background-color,box-shadow] inline-flex items-center gap-1.5 ${
                              active
                                ? fId === 'overdue'
                                  ? 'bg-[var(--k-danger-soft)] text-[var(--k-danger)]'
                                  : 'bg-[var(--well)] shadow-[var(--carve)] text-[var(--k-accent)]'
                                : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]'
                            }`}
                          >
                            <span>{fLabel}</span>
                            {fId === 'overdue' && overdueEntries.length > 0 ? (
                              <span className="k-mono text-[10px] font-semibold">{overdueEntries.length}</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {agendaFilter !== 'overdue' ? (
                      <button
                        type="button"
                        onClick={() => setHidePastAgenda((v) => !v)}
                        className="k-interactive text-[12px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer px-2 py-1 rounded-lg"
                      >
                        {hidePastAgenda ? t('cal.agenda.showPast') : t('cal.agenda.hidePast')}
                      </button>
                    ) : null}
                  </div>
                  <div
                    data-testid="calendar-agenda-list"
                    className="flex flex-col gap-4"
                  >
                    {agendaGroups.length === 0 ? (
                      <div className="py-12 text-center space-y-2.5">
                        <div className="text-[14px] font-medium text-[var(--k-ink-secondary)]">
                          {agendaFilter === 'all'
                            ? t('cal.emptyPeriod')
                            : tCal(locale, 'cal.agenda.emptyFiltered')}
                        </div>
                        <button
                          type="button"
                          onClick={() => openCreateSheetForDay(selectedDay)}
                          className="k-interactive inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[10px] bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--ink)_10%,transparent)] text-[var(--k-ink-primary)] text-[12px] font-medium cursor-pointer"
                        >
                          <Plus weight="bold" className="w-3.5 h-3.5" />
                          {t('cal.addFirstEvent')}
                        </button>
                      </div>
                    ) : (
                      agendaGroups.map((group) => (
                        <div key={group.dayKey} className="flex flex-col gap-1">
                          <div className="px-3 py-1 text-[12px] font-medium text-[var(--k-ink-muted)] k-tabular">
                            {group.label}
                          </div>
                          {group.items.map((ev) => {
                            const isOverdue = isCalendarEntryOverdue(ev, nowTickMs);
                            const isSelectedRow = selectedEntryId === ev.id;
                            const rescheduleKey = `ag-${ev.id}`;
                            return (
                              <ContextMenuSurface key={ev.id} entries={buildEntryContextMenu(ev)}>
                                <div
                                  data-testid={`calendar-agenda-row-${ev.id}`}
                                  tabIndex={0}
                                  onFocus={() => setSelectedEntryId(ev.id)}
                                  onClick={() => {
                                    setSelectedEntryId(ev.id);
                                    handleEntryClick(ev);
                                  }}
                                  className={`group/agrow flex items-center justify-between gap-3 px-3 py-2.5 rounded-[12px] hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] transition-colors cursor-pointer ${
                                    isSelectedRow ? 'bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]' : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    {ev.sourceEvent ? (
                                      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                                        <AnimatedCheckbox
                                          size="sm"
                                          checked={ev.isDone}
                                          onChange={() => void handleToggleEventDone(ev.sourceEvent!)}
                                        />
                                      </div>
                                    ) : ev.sourceTask ? (
                                      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                                        <AnimatedCheckbox
                                          size="sm"
                                          checked={ev.isDone}
                                          onChange={() => void handleToggleVaultTaskEntry(ev.sourceTask!)}
                                        />
                                      </div>
                                    ) : (
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: ev.color }}
                                      />
                                    )}
                                    <div className="min-w-0 flex flex-col gap-0.5">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span
                                          className={`text-[14px] font-medium truncate ${
                                            ev.isDone
                                              ? 'line-through text-[var(--k-ink-muted)]'
                                              : 'text-[var(--k-ink-primary)]'
                                          }`}
                                        >
                                          {ev.title}
                                        </span>
                                        {isOverdue ? (
                                          <span className="px-1.5 py-0.5 rounded-md bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[10px] font-semibold shrink-0">
                                            {tCal(locale, 'cal.overdue.badge')}
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2.5 text-[12px] text-[var(--k-ink-muted)]">
                                        <span className="k-tabular">
                                          {formatEntryTimeLabel(ev, dateLocale, t('common.allDay'))}
                                        </span>
                                        {ev.location ? (
                                          <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                                            <MapPin className="w-3 h-3 shrink-0" />
                                            {ev.location}
                                          </span>
                                        ) : null}
                                        {ev.checklistTotal > 0 ? (
                                          <span className="inline-flex items-center gap-1 k-tabular">
                                            <ListChecks className="w-3 h-3" />
                                            {ev.checklistDone}/{ev.checklistTotal}
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                  </div>

                                  <div
                                    className="flex items-center gap-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {!ev.isRecurringInstance ? (
                                      <div
                                        className={`flex items-center gap-0.5 transition-opacity ${
                                          openRescheduleEntryId === rescheduleKey
                                            ? 'opacity-100'
                                            : 'opacity-0 group-hover/agrow:opacity-100 focus-within:opacity-100'
                                        }`}
                                      >
                                        <CalendarQuickReschedulePopover
                                          open={openRescheduleEntryId === rescheduleKey}
                                          onOpenChange={(next) =>
                                            setOpenRescheduleEntryId(next ? rescheduleKey : null)
                                          }
                                          currentStartAt={ev.startAt}
                                          onReschedule={(targetDay) => handleRescheduleEntryToDay(ev, targetDay)}
                                          trigger={
                                            <button
                                              type="button"
                                              data-testid={`agenda-reschedule-btn-${ev.id}`}
                                              aria-label={tCal(locale, 'cal.aria.quickReschedule')}
                                              title={tCal(locale, 'cal.aria.quickReschedule')}
                                              className="k-interactive w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                            >
                                              <CalendarCheck className="w-3.5 h-3.5" />
                                            </button>
                                          }
                                        />
                                        {ev.sourceEvent ? (
                                          <button
                                            type="button"
                                            aria-label={tCal(locale, 'cal.aria.quickEdit')}
                                            title={tCal(locale, 'cal.aria.quickEdit')}
                                            onClick={() => openViewSheet(ev.sourceEvent!, 'edit')}
                                            className="k-interactive w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                          >
                                            <PencilSimple className="w-3.5 h-3.5" />
                                          </button>
                                        ) : null}
                                        <button
                                          type="button"
                                          data-testid={`agenda-delete-btn-${ev.id}`}
                                          aria-label={tCal(locale, 'cal.aria.quickDelete')}
                                          title={tCal(locale, 'cal.aria.quickDelete')}
                                          onClick={() => void handleDeleteEntryWithUndo(ev)}
                                          className="k-interactive w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] inline-flex items-center justify-center cursor-pointer"
                                        >
                                          <Trash className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : null}
                                    {ev.linkedItemId ? (
                                      <button
                                        type="button"
                                        onClick={() => onOpenItem(ev.linkedItemId!)}
                                        aria-label={t('cal.openItem')}
                                        title={t('cal.openItem')}
                                        className="k-interactive w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowSquareOut className="w-3.5 h-3.5" />
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                              </ContextMenuSurface>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </motion.div>
        </div>

        {/* Streamlined Right Inspector — flush height with Month Grid, single scroll container */}
        <div
          className={`k-calendar-surface rounded-[22px] flex flex-col overflow-y-auto overflow-x-hidden k-scroll-fade pb-3 ${
            mode === 'agenda' ? 'max-h-[calc(100vh-180px)]' : 'h-full max-h-[calc(100vh-180px)]'
          }`}
        >
          {allUnscheduledTasks.length > 0 ? (
            <div className="px-3.5 pt-3.5 pb-1">
              <div
                role="tablist"
                className="k-well grid grid-cols-2 gap-0.5 p-1 rounded-[12px]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'day'}
                  data-testid="calendar-inspector-tab-day"
                  onClick={() => setInspectorTab('day')}
                  className={`k-interactive h-7 px-2 rounded-[9px] text-[12px] font-medium inline-flex items-center justify-center cursor-pointer ${
                    inspectorTab === 'day'
                      ? 'k-raised-tab text-[var(--k-ink-primary)]'
                      : 'text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)]'
                  }`}
                >
                  {t('cal.view.day')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'unscheduled'}
                  data-testid="calendar-inspector-tab-unscheduled"
                  onClick={() => setInspectorTab('unscheduled')}
                  className={`k-interactive h-7 px-2 rounded-[9px] text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    inspectorTab === 'unscheduled'
                      ? 'k-raised-tab text-[var(--k-ink-primary)]'
                      : 'text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)]'
                  }`}
                >
                  <span>{t('tasks.group.nodate')}</span>
                  <span className="k-tabular text-[10.5px] text-[var(--k-ink-muted)]">
                    {allUnscheduledTasks.length}
                  </span>
                </button>
              </div>
            </div>
          ) : null}

          {allUnscheduledTasks.length === 0 || inspectorTab === 'day' ? (
            <div className="flex flex-col">
              {/* Selected Day */}
              <div className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-medium text-[var(--k-ink-muted)]">
                      {t('cal.selectedDay')}
                    </div>
                    <div className="text-[15.5px] font-semibold text-[var(--k-ink-primary)] k-tabular truncate">
                      {selectedDayTitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateSheetForDay(selectedDay)}
                    aria-label={t('cal.newEventDayAria')}
                    className="k-interactive w-8 h-8 rounded-[10px] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Plus weight="bold" className="w-4 h-4" />
                  </button>
                </div>

                {selectedDayEntries.length === 0 ? (
                  <div className="py-5 px-2 text-center space-y-1.5">
                    <div className="text-[13px] text-[var(--k-ink-muted)]">{t('cal.noPlansDay')}</div>
                    <button
                      type="button"
                      onClick={() => openCreateSheetForDay(selectedDay)}
                      className="k-interactive inline-flex items-center gap-1 h-7 px-2.5 rounded-[9px] text-[12px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] cursor-pointer"
                    >
                      <Plus weight="bold" className="w-3 h-3" />
                      {t('cal.scheduleEvent')}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {selectedDayEntries.map((entry) => {
                      const linkedNote = entry.linkedItemId ? itemMap.get(entry.linkedItemId) : undefined;
                      const isOverdue = isCalendarEntryOverdue(entry, nowTickMs);
                      const isSelectedCard = selectedEntryId === entry.id;
                      const rescheduleKey = `day-${entry.id}`;
                      const canDrag = !entry.isRecurringInstance && Boolean(entry.sourceEvent || entry.sourceTask || entry.linkedItemId);
                      return (
                        <ContextMenuSurface key={entry.id} entries={buildEntryContextMenu(entry)}>
                          <div
                            data-testid={`calendar-day-entry-${entry.id}`}
                            tabIndex={0}
                            draggable={canDrag}
                            onDragStart={(e) => startEntryDrag(entry, e)}
                            onDragEnd={endEntryDrag}
                            onFocus={() => setSelectedEntryId(entry.id)}
                            onClick={() => {
                              setSelectedEntryId(entry.id);
                              handleEntryClick(entry);
                            }}
                            className={`group/daycard rounded-[12px] px-2.5 py-2 transition-[background-color,box-shadow,opacity] cursor-pointer ${
                              isSelectedCard
                                ? 'bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] ring-1 ring-[var(--k-accent)]/55'
                                : 'hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]'
                            } ${draggingEntryId === entry.id ? 'opacity-45 scale-[0.98]' : ''}`}
                          >
                            <div className="flex items-start gap-2.5">
                              {entry.sourceEvent ? (
                                <div className="pt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <AnimatedCheckbox
                                    size="sm"
                                    checked={entry.isDone}
                                    onChange={() => void handleToggleEventDone(entry.sourceEvent!)}
                                  />
                                </div>
                              ) : entry.sourceTask ? (
                                <div className="pt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <AnimatedCheckbox
                                    size="sm"
                                    checked={entry.isDone}
                                    onChange={() => void handleToggleVaultTaskEntry(entry.sourceTask!)}
                                  />
                                </div>
                              ) : (
                                <span
                                  className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                                  style={{ backgroundColor: entry.color }}
                                />
                              )}

                              <div className="flex-1 min-w-0 space-y-0.5">
                                <div className="flex items-start justify-between gap-1.5">
                                  <div
                                    title={entry.title}
                                    className={`text-[13px] font-medium leading-[1.35] line-clamp-2 min-w-0 flex-1 ${
                                      entry.isDone ? 'line-through text-[var(--k-ink-muted)]' : 'text-[var(--k-ink-primary)]'
                                    }`}
                                  >
                                    {entry.title}
                                  </div>

                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-0.5"
                                  >
                                    {!entry.isRecurringInstance ? (
                                      <div
                                        className={`flex items-center gap-0.5 transition-opacity ${
                                          openRescheduleEntryId === rescheduleKey
                                            ? 'opacity-100'
                                            : 'hidden group-hover/daycard:flex group-focus-within/daycard:flex'
                                        }`}
                                      >
                                        <CalendarQuickReschedulePopover
                                          open={openRescheduleEntryId === rescheduleKey}
                                          onOpenChange={(next) =>
                                            setOpenRescheduleEntryId(next ? rescheduleKey : null)
                                          }
                                          currentStartAt={entry.startAt}
                                          onReschedule={(targetDay) => handleRescheduleEntryToDay(entry, targetDay)}
                                          trigger={
                                            <button
                                              type="button"
                                              data-testid={`day-entry-reschedule-${entry.id}`}
                                              aria-label={tCal(locale, 'cal.aria.quickReschedule')}
                                              title={tCal(locale, 'cal.aria.quickReschedule')}
                                              className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                            >
                                              <CalendarCheck className="w-3.5 h-3.5" />
                                            </button>
                                          }
                                        />
                                        {entry.sourceEvent ? (
                                          <button
                                            type="button"
                                            data-testid={`day-entry-edit-${entry.id}`}
                                            aria-label={tCal(locale, 'cal.aria.quickEdit')}
                                            title={tCal(locale, 'cal.aria.quickEdit')}
                                            onClick={() => openViewSheet(entry.sourceEvent!, 'edit')}
                                            className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                          >
                                            <PencilSimple className="w-3.5 h-3.5" />
                                          </button>
                                        ) : null}
                                        <button
                                          type="button"
                                          data-testid={`day-entry-delete-${entry.id}`}
                                          aria-label={tCal(locale, 'cal.aria.quickDelete')}
                                          title={tCal(locale, 'cal.aria.quickDelete')}
                                          onClick={() => void handleDeleteEntryWithUndo(entry)}
                                          className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] inline-flex items-center justify-center cursor-pointer"
                                        >
                                          <Trash className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : null}

                                    {linkedNote ? (
                                      <button
                                        type="button"
                                        onClick={() => onOpenItem(linkedNote.id)}
                                        aria-label={linkedNote.title === entry.title ? t('cal.openItem') : linkedNote.title}
                                        title={linkedNote.title === entry.title ? t('cal.openItem') : linkedNote.title}
                                        className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)]/70 hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowSquareOut className="w-3.5 h-3.5" />
                                      </button>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--k-ink-muted)]">
                                  <span className="k-tabular whitespace-nowrap">
                                    {formatEntryTimeLabel(entry, dateLocale, t('common.allDay'))}
                                  </span>
                                  {isOverdue ? (
                                    <span className="px-1.5 py-0.2 rounded bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[10px] font-semibold">
                                      {tCal(locale, 'cal.overdue.badge')}
                                    </span>
                                  ) : null}
                                  {entry.location ? (
                                    <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                                      <MapPin className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{entry.location}</span>
                                    </span>
                                  ) : null}
                                  {entry.checklistTotal > 0 ? (
                                    <span className="inline-flex items-center gap-0.5 k-tabular">
                                      <ListChecks className="w-3 h-3" />
                                      {entry.checklistDone}/{entry.checklistTotal}
                                    </span>
                                  ) : null}
                                  {entry.attachmentsCount > 1 ? (
                                    <span className="k-tabular">
                                      {t('cal.overflowMore', { count: entry.attachmentsCount - 1 })}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </div>
                        </ContextMenuSurface>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Overdue Section — only shows overdue items NOT already visible under Selected Day above */}
              {(() => {
                const selectedIds = new Set(selectedDayEntries.map((entry) => entry.id));
                const extraOverdueEntries = overdueEntries.filter((ev) => !selectedIds.has(ev.id));
                if (extraOverdueEntries.length === 0) return null;
                return (
                <div
                  data-testid="calendar-overdue-section"
                  className="mx-3.5 mb-2 p-3 rounded-[14px] space-y-2 bg-[var(--k-danger-soft)]/30"
                >
                  <div className="flex items-center justify-between px-0.5">
                    <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--k-danger)]">
                      <WarningCircle weight="fill" className="w-3.5 h-3.5" />
                      <span>{tCal(locale, 'cal.overdue.heading')}</span>
                    </div>
                    <span className="k-mono k-tabular text-[11px] font-semibold text-[var(--k-danger)]">
                      {extraOverdueEntries.length}
                    </span>
                  </div>

                  <div className="space-y-1">
                    {extraOverdueEntries.map((ev) => {
                      const isAlreadyToday = sameDay(new Date(ev.startAt), today);
                      const rescueTarget = isAlreadyToday ? addLocalDays(today, 1) : today;
                      return (
                        <ContextMenuSurface key={`ov-${ev.id}`} entries={buildEntryContextMenu(ev)}>
                          <div
                            data-testid={`calendar-overdue-entry-${ev.id}`}
                            onClick={() => handleEntryClick(ev)}
                            className="group/ovrow rounded-[10px] px-2 py-1.5 hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-medium leading-[1.3] line-clamp-2 text-[var(--k-ink-primary)]" title={ev.title}>
                                {ev.title}
                              </div>
                              <div className="k-mono k-tabular text-[11px] text-[var(--k-danger)]">
                                {new Date(ev.startAt).toLocaleDateString(dateLocale, {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                                {!ev.allDay ? ` · ${formatTimeShort(ev.startAt, dateLocale)}` : ''}
                              </div>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                data-testid={`overdue-to-today-${ev.id}`}
                                onClick={() => void handleRescheduleEntryToDay(ev, rescueTarget)}
                                className="k-interactive h-6 px-2 rounded-md bg-[var(--k-accent-soft)] hover:bg-[var(--k-accent)] text-[var(--k-accent)] hover:text-[var(--k-ink-on-accent)] text-[11px] font-semibold cursor-pointer transition-colors"
                              >
                                {isAlreadyToday ? tCal(locale, 'cal.shift.tomorrow') : tCal(locale, 'cal.shift.toToday')}
                              </button>
                              <button
                                type="button"
                                aria-label={tCal(locale, 'cal.aria.quickDelete')}
                                onClick={() => void handleDeleteEntryWithUndo(ev)}
                                className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </ContextMenuSurface>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {/* Upcoming 14 Days — single flow, zero nested scrollbar */}
              <div className="px-3.5 pt-2 pb-2 space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <div className="text-[12px] font-medium text-[var(--k-ink-muted)]">
                    {t('cal.next14Days')}
                  </div>
                  {upcomingEntries.length > 0 ? (
                    <span className="k-mono k-tabular text-[11px] text-[var(--k-ink-muted)]">
                      {upcomingEntries.length}
                    </span>
                  ) : null}
                </div>

                {upcomingEntries.length === 0 ? (
                  <div className="px-0.5 text-[12px] text-[var(--k-ink-muted)]">
                    {t('cal.noUpcoming14Days')}
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {upcomingEntries.map((ev) => {
                      const rescheduleKey = `up-${ev.id}`;
                      return (
                        <ContextMenuSurface key={`up-${ev.id}`} entries={buildEntryContextMenu(ev)}>
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              const d = startOfDay(new Date(ev.startAt));
                              setSelectedDay(d);
                              setCursorDate(new Date(d.getFullYear(), d.getMonth(), 1));
                              setSelectedEntryId(ev.id);
                              handleEntryClick(ev);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                const d = startOfDay(new Date(ev.startAt));
                                setSelectedDay(d);
                                setCursorDate(new Date(d.getFullYear(), d.getMonth(), 1));
                                setSelectedEntryId(ev.id);
                                handleEntryClick(ev);
                              }
                            }}
                            className="group/uprow relative w-full text-left rounded-[10px] hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] px-2.5 py-1.5 flex items-start justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              {ev.sourceTask ? (
                                <CalendarCheck className="w-3.5 h-3.5 text-[var(--k-ink-muted)] mt-[2px] shrink-0" />
                              ) : (
                                <CalendarBlank className="w-3.5 h-3.5 text-[var(--k-ink-muted)] mt-[2px] shrink-0" />
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-[13px] font-medium leading-[1.32] line-clamp-2 text-[var(--k-ink-primary)]" title={ev.title}>
                                  {ev.title}
                                </div>
                                <div className="k-tabular text-[11px] text-[var(--k-ink-muted)] whitespace-nowrap">
                                  {new Date(ev.startAt).toLocaleDateString(dateLocale, {
                                    day: 'numeric',
                                    month: 'short',
                                  })}
                                  {!ev.allDay ? ` · ${formatTimeShort(ev.startAt, dateLocale)}` : ''}
                                </div>
                              </div>
                            </div>
                            {!ev.isRecurringInstance ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className={`${
                                  openRescheduleEntryId === rescheduleKey
                                    ? 'flex'
                                    : 'hidden group-hover/uprow:flex'
                                } shrink-0 items-center gap-0.5 pt-0.5`}
                              >
                                <CalendarQuickReschedulePopover
                                  open={openRescheduleEntryId === rescheduleKey}
                                  onOpenChange={(next) =>
                                    setOpenRescheduleEntryId(next ? rescheduleKey : null)
                                  }
                                  currentStartAt={ev.startAt}
                                  onReschedule={(targetDay) => handleRescheduleEntryToDay(ev, targetDay)}
                                  trigger={
                                    <button
                                      type="button"
                                      aria-label={tCal(locale, 'cal.aria.quickReschedule')}
                                      className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] inline-flex items-center justify-center cursor-pointer"
                                    >
                                      <CalendarCheck className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <button
                                  type="button"
                                  aria-label={tCal(locale, 'cal.aria.quickDelete')}
                                  onClick={() => void handleDeleteEntryWithUndo(ev)}
                                  className="k-interactive w-6 h-6 rounded-md text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </ContextMenuSurface>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Unscheduled Tasks Tab — single scroll flow, searchable & draggable onto any day cell */
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="text-[12px] font-medium text-[var(--k-ink-muted)]">
                  {t('cal.unscheduledTasks')}
                </div>
                {mode !== 'agenda' ? (
                  <span className="text-[11px] text-[var(--k-ink-muted)]">{t('cal.dragToDayHint')}</span>
                ) : null}
              </div>
              <div className="k-well relative flex items-center rounded-[11px] h-8.5 px-3 gap-2">
                <MagnifyingGlass className="w-3.5 h-3.5 text-[var(--k-ink-muted)] shrink-0 pointer-events-none" />
                <input
                  type="text"
                  data-testid="calendar-unscheduled-search"
                  value={unscheduledQuery}
                  onChange={(e) => setUnscheduledQuery(e.target.value)}
                  placeholder={t('cal.unscheduledSearchPlaceholder')}
                  className="w-full min-w-0 bg-transparent border-none text-[12px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                {unscheduledTasks.map((taskItem) => (
                  <div
                    key={taskItem.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'text/kapsula-task-json',
                        JSON.stringify({
                          id: taskItem.id,
                          itemId: taskItem.itemId,
                          sourceType: taskItem.sourceType,
                          taskIndex: taskItem.taskIndex,
                          taskKey: taskItem.taskKey,
                          text: taskItem.text,
                        })
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    className="group/unsched flex items-start justify-between gap-2 rounded-[10px] hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] px-2.5 py-2 cursor-grab active:cursor-grabbing"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenItem(taskItem.itemId)}
                      className="text-left text-[13px] font-medium leading-[1.35] line-clamp-2 min-w-0 flex-1 text-[var(--k-ink-primary)] hover:text-[var(--k-accent)] cursor-pointer"
                      title={taskItem.text}
                    >
                      {taskItem.text}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (schedulingTaskRef.current) return;
                        schedulingTaskRef.current = true;
                        try {
                          const slot = new Date(selectedDay);
                          slot.setHours(12, 0, 0, 0);
                          await scheduleVaultTaskAt(taskItem, slot.getTime(), false);
                          toast.success(t('cal.toast.taskAddedDay'));
                          await loadCalendar();
                        } catch (err) {
                          toast.error(friendlyErrorMessage(err, undefined, locale));
                        } finally {
                          schedulingTaskRef.current = false;
                        }
                      }}
                      className="k-interactive text-[11px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] px-2 py-0.5 rounded-md shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      {t('cal.addToDayBtn')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <CalendarEventSheet
        open={sheetOpen}
        event={activeEvent}
        seed={sheetSeed}
        initialMode={sheetInitialMode}
        vaultItems={items}
        onClose={() => {
          setSheetOpen(false);
          setActiveEvent(null);
        }}
        onSave={handleSaveSheet}
        onQuickPatchEvent={handleQuickPatchEvent}
        onReschedule={handleRescheduleEventToDay}
        onDuplicate={handleDuplicateEvent}
        onDelete={handleDeleteEvent}
        onToggleDone={handleToggleEventDone}
        onOpenVaultItem={(id) => {
          setSheetOpen(false);
          onOpenItem(id);
        }}
      />
    </div>
  );
};
