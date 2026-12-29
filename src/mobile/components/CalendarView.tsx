import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Switch } from '@base-ui/react/switch';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CalendarBlank,
  CalendarCheck,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  Check,
  Clock,
  DotsThree,
  ListBullets,
  MapPin,
  PencilSimple,
  Plus,
  Repeat,
  Trash,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { parseRussianEvent } from '@shared/russian-event-parser';
import {
  addLocalDays,
  buildQuickRescheduleOptions,
  computeWeekendTarget,
  isCalendarEntryOverdue,
  rescheduleEventToDate,
  startOfLocalDay,
} from '@shared/calendar-reschedule';
import { tCal, type CalendarExtraKey } from '@shared/i18n/calendar-extra';
import { matchesBilingualHaystack } from '@shared/bilingual-search';
import type {
  CalendarEvent,
  CalendarEventInput,
  CalendarRecurrence,
  VaultTaskEntry,
} from '@shared/types';
import type { MobileDictKey } from '@shared/i18n/mobile-dict';
import {
  capitalizeFirst,
  eventOccursOnDay,
  sameCalendarDay,
} from '../lib/mobile-helpers';
import { tm, useMobileI18n } from '../lib/mobile-i18n';
import { mobileBridge } from '../native/bridge';
import { toDateIso } from '../lib/date-utils';
import { SLIDE_SONA, SPRING_SOFT } from './motion-primitives';
import { BottomSheet } from './BottomSheet';
import { ItemActionSheet, type ActionSheetEntry } from './ItemActionSheet';
import { SwipeableRow } from './SwipeableRow';

export { toDateIso };

interface CalendarViewProps {
  events: CalendarEvent[];
  tasks: VaultTaskEntry[];
  isExpanded: boolean;
  isWide: boolean;
  hingeRightOffsetPx?: number;
  searchQuery?: string;
  selectedDateIso: string;
  onSelectDateIso: (iso: string) => void;
  onSaveEvent: (input: CalendarEventInput) => Promise<CalendarEvent>;
  onDeleteEvent: (id: string) => Promise<void>;
  onToggleTask: (task: VaultTaskEntry) => Promise<void>;
}

const EVENT_COLORS = ['#E86A33', '#2EA06B', '#3B82F6', '#8B5CF6', '#EC4899', '#F5A524'];
const TIME_PRESETS = ['09:00', '11:00', '14:00', '16:00', '19:00'];
const RECURRENCE_OPTION_KEYS: Array<{ id: CalendarRecurrence; labelKey: MobileDictKey }> = [
  { id: 'none', labelKey: 'calendar.recurrenceOnce' },
  { id: 'daily', labelKey: 'calendar.recurrenceDaily' },
  { id: 'weekdays', labelKey: 'calendar.recurrenceWeekdays' },
  { id: 'weekly', labelKey: 'calendar.recurrenceWeeklyOpt' },
  { id: 'monthly', labelKey: 'calendar.recurrenceMonthlyOpt' },
];
const SHIFT_LABEL_KEYS: Record<
  'today' | 'tomorrow' | 'plus1d' | 'plus1w' | 'weekend',
  CalendarExtraKey
> = {
  today: 'cal.shift.today',
  tomorrow: 'cal.shift.tomorrow',
  plus1d: 'cal.shift.plus1d',
  plus1w: 'cal.shift.plus1w',
  weekend: 'cal.shift.weekend',
};

const RECURRENCE_LABEL_KEYS: Record<CalendarRecurrence, MobileDictKey> = {
  none: 'calendar.recurrenceNone',
  daily: 'calendar.recurrenceDaily',
  weekdays: 'calendar.recurrenceWeekdays',
  weekly: 'calendar.recurrenceWeekly',
  monthly: 'calendar.recurrenceMonthly',
};

function formatInputTime24(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function fromDateIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/** Returns the 7 days (Mon..Sun) containing `date`. */
export function getWeekStripDays(date: Date): Date[] {
  const dow = (date.getDay() + 6) % 7; // Mon = 0
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - dow);
  return Array.from(
    { length: 7 },
    (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)
  );
}

function formatTime(ms: number, intlLocale = 'ru-RU'): string {
  return new Date(ms).toLocaleTimeString(intlLocale, { hour: '2-digit', minute: '2-digit' });
}

function parseHourMinute(raw: string, fallbackH: number, fallbackM: number): [number, number] {
  const [hStr, mStr] = (raw || '').split(':');
  const h = Number.parseInt(hStr ?? '', 10);
  const m = Number.parseInt(mStr ?? '', 10);
  return [Number.isFinite(h) ? h : fallbackH, Number.isFinite(m) ? m : fallbackM];
}

function addMinutesToTimeStr(timeStr: string, addMin: number): string {
  const [h, m] = parseHourMinute(timeStr, 10, 0);
  const total = (h * 60 + m + addMin) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  events,
  tasks,
  isExpanded,
  isWide,
  hingeRightOffsetPx = 0,
  searchQuery = '',
  selectedDateIso,
  onSelectDateIso,
  onSaveEvent,
  onDeleteEvent,
  onToggleTask,
}) => {
  const { locale, intlLocale, t, plural, weekdays } = useMobileI18n();
  const selectedDate = useMemo(() => fromDateIso(selectedDateIso), [selectedDateIso]);
  const [monthCursor, setMonthCursor] = useState(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );
  // On compact Fold outer screen, default to spacious 1-row Week Strip so day agenda owns the viewport
  const [compactCalendarMode, setCompactCalendarMode] = useState<'week' | 'month'>('week');
  const [agendaMode, setAgendaMode] = useState(false);

  useEffect(() => {
    toast.dismiss();
  }, [compactCalendarMode, agendaMode]);

  const [quickInput, setQuickInput] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [actionEvent, setActionEvent] = useState<CalendarEvent | null>(null);

  // Event editor form state
  const [title, setTitle] = useState('');
  const [dateStr, setDateStr] = useState(selectedDateIso);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [allDay, setAllDay] = useState(false);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [recurrence, setRecurrence] = useState<CalendarRecurrence>('none');
  const [color, setColor] = useState('#E86A33');

  const gridTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const todayIsoStr = toDateIso(new Date());

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return events;
    return events.filter((ev) =>
      matchesBilingualHaystack(`${ev.title} ${ev.location || ''} ${ev.notes || ''}`, q)
    );
  }, [events, searchQuery]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return tasks;
    return tasks.filter((tk) => matchesBilingualHaystack(`${tk.text} ${tk.itemTitle}`, q));
  }, [tasks, searchQuery]);

  const monthDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const first = new Date(year, month, 1);
    const firstDow = (first.getDay() + 6) % 7;
    const startCell = new Date(year, month, 1 - firstDow);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      cells.push(new Date(startCell.getFullYear(), startCell.getMonth(), startCell.getDate() + i));
    }
    return cells;
  }, [monthCursor]);

  const weekDays = useMemo(() => getWeekStripDays(selectedDate), [selectedDate]);

  const dayEvents = useMemo(
    () =>
      filteredEvents
        .filter((ev) => eventOccursOnDay(ev, selectedDate))
        .sort((a, b) => a.startAt - b.startAt),
    [filteredEvents, selectedDate]
  );

  const dayTasks = useMemo(
    () => filteredTasks.filter((tk) => tk.remindAt && sameCalendarDay(tk.remindAt, selectedDate)),
    [filteredTasks, selectedDate]
  );

  const parsedQuickPreview = useMemo(() => {
    const clean = quickInput.trim();
    if (clean.length < 3) return null;
    const parsed = parseRussianEvent(clean, Date.now(), selectedDate.getTime(), locale);
    return parsed?.isEventIntent ? parsed : null;
  }, [quickInput, selectedDate, locale]);

  const mobileAgendaGroups = useMemo(() => {
    const sorted = [...filteredEvents].sort((a, b) => a.startAt - b.startAt);
    const groups: Array<{ iso: string; label: string; events: CalendarEvent[] }> = [];
    const byIso = new Map<string, { iso: string; label: string; events: CalendarEvent[] }>();
    for (const ev of sorted) {
      const d = new Date(ev.startAt);
      const iso = toDateIso(d);
      let grp = byIso.get(iso);
      if (!grp) {
        const raw = d.toLocaleDateString(intlLocale, {
          weekday: 'short',
          day: 'numeric',
          month: 'long',
        });
        grp = { iso, label: capitalizeFirst(raw), events: [] };
        byIso.set(iso, grp);
        groups.push(grp);
      }
      grp.events.push(ev);
    }
    return groups;
  }, [filteredEvents, intlLocale]);

  const editorShiftOptions = useMemo(() => {
    const baseMs = fromDateIso(dateStr).getTime();
    return buildQuickRescheduleOptions(baseMs);
  }, [dateStr]);

  const stepPeriod = (delta: -1 | 1) => {
    mobileBridge.haptic('light');
    if (!isExpanded && compactCalendarMode === 'week') {
      const next = new Date(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        selectedDate.getDate() + delta * 7
      );
      onSelectDateIso(toDateIso(next));
      setMonthCursor(new Date(next.getFullYear(), next.getMonth(), 1));
    } else {
      setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + delta, 1));
    }
  };

  const openCreateModal = () => {
    setEditingEvent(null);
    setTitle('');
    setDateStr(selectedDateIso);
    setStartTime('10:00');
    setEndTime('11:00');
    setAllDay(false);
    setLocation('');
    setNotes('');
    setRecurrence('none');
    setColor('#E86A33');
    setEditorOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setDateStr(toDateIso(new Date(ev.startAt)));
    setStartTime(formatInputTime24(ev.startAt));
    setEndTime(formatInputTime24(ev.endAt));
    setAllDay(ev.allDay);
    setLocation(ev.location || '');
    setNotes(ev.notes || '');
    setRecurrence(ev.recurrence || 'none');
    setColor(ev.color || '#E86A33');
    setEditorOpen(true);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickInput.trim();
    if (!clean) return;
    const parsed = parseRussianEvent(clean, Date.now(), selectedDate.getTime(), locale);
    if (parsed) {
      const defaultRuTitle = tm('calendar.defaultEventTitle', undefined, 'ru');
      const eventTitle =
        locale === 'en' && parsed.title === defaultRuTitle
          ? t('calendar.defaultEventTitle')
          : parsed.title;
      await onSaveEvent({
        title: eventTitle,
        startAt: parsed.startAt,
        endAt: parsed.endAt,
        allDay: parsed.allDay,
        hasEndTime: parsed.hasEndTime,
        location: parsed.location,
        notes: parsed.notes,
        kind: 'event',
      });
      const target = new Date(parsed.startAt);
      onSelectDateIso(toDateIso(target));
      setMonthCursor(new Date(target.getFullYear(), target.getMonth(), 1));
      mobileBridge.haptic('success');
      toast.success(t('calendar.quickAddedToast', { title: eventTitle }));
    } else {
      const start = new Date(selectedDate);
      start.setHours(10, 0, 0, 0);
      await onSaveEvent({
        title: clean,
        startAt: start.getTime(),
        endAt: start.getTime() + 3_600_000,
        allDay: false,
        hasEndTime: true,
        kind: 'event',
      });
      mobileBridge.haptic('success');
      toast.success(t('calendar.eventAddedToast'));
    }
    setQuickInput('');
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || t('calendar.defaultEventTitle');
    const base = fromDateIso(dateStr);
    const [sh, sm] = parseHourMinute(startTime, 10, 0);
    const [eh, em] = parseHourMinute(endTime, (sh + 1) % 24, sm);
    const start = new Date(base);
    const end = new Date(base);
    if (allDay) {
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 0, 0);
    } else {
      start.setHours(sh, sm, 0, 0);
      end.setHours(eh, em, 0, 0);
      if (end.getTime() <= start.getTime()) {
        end.setTime(start.getTime() + 3_600_000);
      }
    }

    await onSaveEvent({
      id: editingEvent?.id,
      title: cleanTitle,
      startAt: start.getTime(),
      endAt: end.getTime(),
      allDay,
      hasEndTime: !allDay,
      location: location.trim(),
      notes: notes.trim(),
      recurrence,
      color,
      kind: editingEvent?.kind ?? 'event',
    });
    onSelectDateIso(dateStr);
    setMonthCursor(new Date(base.getFullYear(), base.getMonth(), 1));
    setEditorOpen(false);
    mobileBridge.haptic('success');
    toast.success(editingEvent ? t('calendar.eventUpdatedToast') : t('calendar.eventCreatedToast'));
  };

  const rescheduleEventToDay = async (ev: CalendarEvent, targetDay: Date) => {
    const shifted = rescheduleEventToDate(ev, targetDay);
    await onSaveEvent({
      id: ev.id,
      title: ev.title,
      notes: ev.notes,
      location: ev.location,
      startAt: shifted.startAt,
      endAt: shifted.endAt,
      allDay: shifted.allDay,
      hasEndTime: shifted.hasEndTime,
      color: ev.color,
      kind: ev.kind,
      recurrence: ev.recurrence,
      isDone: ev.isDone,
      linkedItemId: ev.linkedItemId,
      checklist: ev.checklist,
      attachments: ev.attachments,
    });
    const nextIso = toDateIso(targetDay);
    onSelectDateIso(nextIso);
    setMonthCursor(new Date(targetDay.getFullYear(), targetDay.getMonth(), 1));
    mobileBridge.haptic('success');
    const dateLabel = targetDay.toLocaleDateString(intlLocale, { day: 'numeric', month: 'short' });
    toast.success(tCal(locale, 'cal.mobile.movedTo', { date: dateLabel }));
  };

  const toggleEventDone = async (ev: CalendarEvent) => {
    mobileBridge.haptic('light');
    await onSaveEvent({
      id: ev.id,
      title: ev.title,
      notes: ev.notes,
      location: ev.location,
      startAt: ev.startAt,
      endAt: ev.endAt,
      allDay: ev.allDay,
      hasEndTime: ev.hasEndTime,
      color: ev.color,
      kind: ev.kind,
      recurrence: ev.recurrence,
      isDone: !ev.isDone,
      linkedItemId: ev.linkedItemId,
      checklist: ev.checklist,
      attachments: ev.attachments,
    });
  };

  const buildEventActions = (ev: CalendarEvent): ActionSheetEntry[] => {
    const todayDate = startOfLocalDay(new Date());
    const tomorrowDate = addLocalDays(todayDate, 1);
    const plus1dDate = addLocalDays(ev.startAt, 1);
    const plus1wDate = addLocalDays(ev.startAt, 7);
    const weekendDate = computeWeekendTarget(Date.now(), ev.startAt);
    return [
      {
        id: 'edit',
        label: t('calendar.actionEdit'),
        icon: <PencilSimple className="w-5 h-5" />,
        onSelect: () => openEditModal(ev),
      },
      {
        id: 'toggle-done',
        label: ev.isDone ? tCal(locale, 'cal.mobile.markUndone') : tCal(locale, 'cal.mobile.markDone'),
        icon: <Check className="w-5 h-5" />,
        onSelect: () => void toggleEventDone(ev),
      },
      {
        id: 'move-today',
        label: tCal(locale, 'cal.ctx.moveToday'),
        icon: <CalendarCheck className="w-5 h-5" />,
        onSelect: () => void rescheduleEventToDay(ev, todayDate),
      },
      {
        id: 'move-tomorrow',
        label: tCal(locale, 'cal.ctx.movePlus1d'),
        icon: <ArrowRight className="w-5 h-5" />,
        onSelect: () => void rescheduleEventToDay(ev, plus1dDate),
      },
      {
        id: 'move-next-tomorrow',
        label: tCal(locale, 'cal.shift.tomorrow'),
        icon: <CalendarBlank className="w-5 h-5" />,
        onSelect: () => void rescheduleEventToDay(ev, tomorrowDate),
      },
      {
        id: 'move-week',
        label: tCal(locale, 'cal.ctx.movePlus1w'),
        icon: <CalendarCheck className="w-5 h-5" />,
        onSelect: () => void rescheduleEventToDay(ev, plus1wDate),
      },
      {
        id: 'move-weekend',
        label: tCal(locale, 'cal.ctx.moveWeekend'),
        icon: <CalendarBlank className="w-5 h-5" />,
        onSelect: () => void rescheduleEventToDay(ev, weekendDate),
      },
      {
        id: 'delete',
        label: t('calendar.actionDelete'),
        icon: <Trash className="w-5 h-5" />,
        danger: true,
        onSelect: () => void onDeleteEvent(ev.id),
      },
    ];
  };

  const headerDateRef = !isExpanded && compactCalendarMode === 'week' ? selectedDate : monthCursor;
  const monthTitle = capitalizeFirst(
    headerDateRef
      .toLocaleDateString(intlLocale, { month: 'long', year: 'numeric' })
      .replace(/\s*г\.?$/i, '')
  );
  const selectedDayLabel = capitalizeFirst(
    selectedDate.toLocaleDateString(intlLocale, {
      weekday: isExpanded ? 'short' : 'long',
      day: 'numeric',
      month: 'long',
    })
  );

  const renderEventCard = (ev: CalendarEvent) => {
    const isOverdue = isCalendarEntryOverdue(ev);
    return (
      <SwipeableRow
        key={ev.id}
        onLongPress={() => setActionEvent(ev)}
        rightAction={{
          label: t('common.delete'),
          icon: <Trash weight="fill" className="w-4 h-4" />,
          bgClass: 'bg-[var(--k-danger)]',
          tone: 'danger',
          onTrigger: () => void onDeleteEvent(ev.id),
        }}
      >
        <div
          data-testid={`calendar-event-${ev.id}`}
          onClick={() => openEditModal(ev)}
          style={
            isExpanded
              ? { background: 'var(--well)', boxShadow: 'inset 0 1px 0 var(--line)' }
              : { background: 'var(--face)', boxShadow: 'var(--rise)' }
          }
          className="rounded-2xl px-3 py-2.5 cursor-pointer space-y-1.5 transition-[filter] hover:brightness-105"
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                aria-label={
                  ev.isDone ? tCal(locale, 'cal.mobile.markUndone') : tCal(locale, 'cal.mobile.markDone')
                }
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleEventDone(ev);
                }}
                className="inline-flex items-center justify-center w-11 h-11 -ml-2.5 -my-2 shrink-0 rounded-full"
              >
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center transition-[background-color,box-shadow] duration-[100ms] ease-out ${
                    ev.isDone
                      ? 'bg-[var(--k-emerald)] text-white'
                      : 'bg-[var(--k-bg-surface-2)] shadow-[inset_0_0_0_1.5px_var(--k-border-strong)]'
                  }`}
                >
                  {ev.isDone ? <Check weight="bold" className="w-3 h-3" /> : null}
                </span>
              </button>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: ev.color || 'var(--k-accent)' }}
              />
              <span className="k-mono text-[12px] font-medium text-[var(--ink-2)] inline-flex items-center gap-1 truncate tabular-nums">
                {ev.allDay
                  ? t('calendar.allDay')
                  : `${formatTime(ev.startAt, intlLocale)}–${formatTime(ev.endAt, intlLocale)}`}
              </span>
              {isOverdue ? (
                <span className="px-2 py-0.5 rounded-full bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[11px] font-semibold shrink-0">
                  {tCal(locale, 'cal.overdue.badge')}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                mobileBridge.haptic('light');
                setActionEvent(ev);
              }}
              aria-label={t('calendar.eventActionsAria')}
              className="k-tap inline-flex items-center justify-center w-11 h-11 -mr-2.5 -my-2 rounded-full text-[var(--ink-3)] hover:text-[var(--ink)] shrink-0"
            >
              <DotsThree weight="bold" className="w-5 h-5" />
            </button>
          </div>

          <div
            className={`text-[15px] font-semibold leading-snug line-clamp-2 pl-7 ${
              ev.isDone ? 'line-through text-[var(--ink-3)]' : 'text-[var(--ink)]'
            }`}
          >
            {ev.title}
          </div>

          {ev.location ? (
            <div className="text-[12.5px] text-[var(--ink-2)] inline-flex items-center gap-1.5 pl-7">
              <MapPin className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
              <span className="truncate">{ev.location}</span>
            </div>
          ) : null}

          {ev.notes &&
          !ev.notes.trim().toLowerCase().includes(ev.title.trim().toLowerCase()) ? (
            <p className="text-[13px] text-[var(--ink-2)] line-clamp-2 pl-7 leading-relaxed">
              {ev.notes}
            </p>
          ) : null}

          {ev.recurrence && ev.recurrence !== 'none' ? (
            <div className="text-[11.5px] text-[var(--k-accent)] inline-flex items-center gap-1 pl-7">
              <Repeat className="w-3.5 h-3.5" />
              {t(RECURRENCE_LABEL_KEYS[ev.recurrence])}
            </div>
          ) : null}
        </div>
      </SwipeableRow>
    );
  };

  const renderDayCell = (day: Date, isWeekStrip: boolean) => {
    const iso = toDateIso(day);
    const inMonth = isWeekStrip || day.getMonth() === monthCursor.getMonth();
    const isToday = iso === todayIsoStr;
    const isSelected = iso === selectedDateIso;
    const evs = filteredEvents.filter((e) => eventOccursOnDay(e, day));
    const hasTasks = filteredTasks.some((tk) => tk.remindAt && sameCalendarDay(tk.remindAt, day));
    const maxVisiblePills = isWide ? 2 : 1;

    return (
      <button
        key={iso}
        type="button"
        data-testid={`cal-day-${iso}`}
        aria-pressed={isSelected}
        onClick={() => {
          mobileBridge.haptic('light');
          if (!isExpanded && compactCalendarMode === 'month' && isSelected) {
            setCompactCalendarMode('week');
            return;
          }
          onSelectDateIso(iso);
          setMonthCursor(new Date(day.getFullYear(), day.getMonth(), 1));
        }}
        className={`k-tap flex flex-col items-center overflow-hidden rounded-[14px] transition-[background-color,box-shadow,opacity] duration-150 ${
          isWide
            ? 'justify-start p-1.5 min-h-[64px]'
            : isExpanded
              ? 'justify-center py-1.5 min-h-[52px]'
              : isWeekStrip
                ? 'justify-center py-1.5 min-h-[54px]'
                : 'justify-center py-1 min-h-[42px]'
        } ${
          isSelected
            ? 'k-well text-[var(--ink)]'
            : 'bg-transparent hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]'
        } ${!inMonth && !isToday ? 'opacity-35' : ''}`}
      >
        <span
          className={`inline-flex items-center justify-center rounded-full text-[14px] leading-none tabular-nums transition-colors ${
            isToday
              ? 'w-7 h-7 bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] font-bold'
              : isSelected
                ? 'w-7 h-7 text-[var(--ink)] font-bold'
                : 'w-7 h-7 text-[var(--ink)] font-semibold'
          }`}
        >
          {day.getDate()}
        </span>

        {isWide && (evs.length > 0 || hasTasks) ? (
          <div className="w-full mt-1 space-y-0.5 px-0.5 min-w-0">
            {evs.slice(0, maxVisiblePills).map((ev) => {
              const chipColor = ev.color || 'var(--k-accent)';
              return (
                <div
                  key={ev.id}
                  className="text-[10.5px] leading-tight px-1.5 py-0.5 rounded-[6px] truncate text-left font-medium"
                  style={{
                    background: `color-mix(in srgb, ${chipColor} 16%, transparent)`,
                    color: ev.isDone ? 'var(--ink-3)' : chipColor,
                  }}
                >
                  {ev.title}
                </div>
              );
            })}
            {evs.length > maxVisiblePills || hasTasks ? (
              <div className="flex items-center gap-1 px-1 pt-0.5">
                {evs.length > maxVisiblePills ? (
                  <span className="text-[10px] font-semibold text-[var(--ink-2)] tabular-nums">
                    +{evs.length - maxVisiblePills}
                  </span>
                ) : null}
                {hasTasks ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--k-emerald)] shrink-0" />
                ) : null}
              </div>
            ) : null}
          </div>
        ) : evs.length > 0 || hasTasks ? (
          <div className="flex items-center justify-center gap-1 mt-1">
            {evs.slice(0, 3).map((ev) => (
              <span
                key={ev.id}
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: ev.color || 'var(--k-accent)' }}
              />
            ))}
            {hasTasks ? (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--k-emerald)]" />
            ) : null}
          </div>
        ) : (
          <span className="h-[6px] mt-1" aria-hidden="true" />
        )}
      </button>
    );
  };

  const calendarGridSection = (
    <div
      data-testid="calendar-grid-pane"
      data-calendar-mode={isExpanded ? 'month' : compactCalendarMode}
      onTouchStart={(e) => {
        const touch = e.touches[0];
        if (!touch) return;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
        if (vw > 0 && (touch.clientX < 24 || touch.clientX > vw - 24)) {
          gridTouchStartRef.current = null;
          return;
        }
        gridTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
      }}
      onTouchEnd={(e) => {
        const start = gridTouchStartRef.current;
        gridTouchStartRef.current = null;
        const end = e.changedTouches[0];
        if (!start || !end) return;
        const dx = end.clientX - start.x;
        const dy = end.clientY - start.y;
        if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          stepPeriod(dx < 0 ? 1 : -1);
        }
      }}
      onTouchCancel={() => {
        gridTouchStartRef.current = null;
      }}
      style={
        isExpanded
          ? { background: 'var(--face)', boxShadow: 'var(--rise)' }
          : undefined
      }
      className={`flex flex-col ${
        isExpanded
          ? 'flex-1 min-w-0 h-full min-h-0 p-4 rounded-[22px]'
          : 'px-3.5 pt-2 pb-2 shrink-0'
      }`}
    >
      <div className={isExpanded ? 'space-y-2 mb-2.5' : 'space-y-1.5 mb-1.5'}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[19px] font-extrabold tracking-[-0.025em] text-[var(--ink)] truncate min-w-0">
            {monthTitle}
          </h2>

          <div className="flex items-center gap-0.5 shrink-0">
            {!isExpanded ? (
              <>
                <button
                  type="button"
                  data-testid="calendar-mode-toggle"
                  aria-pressed={!agendaMode}
                  aria-label={
                    compactCalendarMode === 'week'
                      ? t('calendar.expandMonthAria')
                      : t('calendar.collapseWeekAria')
                  }
                  onClick={() => {
                    mobileBridge.haptic('light');
                    setAgendaMode(false);
                    setCompactCalendarMode((m) => (m === 'week' ? 'month' : 'week'));
                  }}
                  className={`k-tap inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-[12px] text-[12.5px] font-semibold shrink-0 transition-colors ${
                    !agendaMode
                      ? 'k-well text-[var(--ink)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>
                    {compactCalendarMode === 'week' ? t('calendar.modeWeek') : t('calendar.modeMonth')}
                  </span>
                  {compactCalendarMode === 'week' ? (
                    <CaretDown weight="bold" className="w-3 h-3 opacity-80" />
                  ) : (
                    <CaretUp weight="bold" className="w-3 h-3 opacity-80" />
                  )}
                </button>
                <button
                  type="button"
                  data-testid="calendar-agenda-toggle"
                  aria-pressed={agendaMode}
                  onClick={() => {
                    mobileBridge.haptic('light');
                    setAgendaMode((v) => !v);
                  }}
                  className={`k-tap inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-[12px] text-[12.5px] font-semibold shrink-0 transition-colors ${
                    agendaMode
                      ? 'k-well text-[var(--ink)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <ListBullets weight="bold" className={`w-3.5 h-3.5 ${agendaMode ? 'text-[var(--k-accent)]' : ''}`} />
                  <span>{tCal(locale, 'cal.mobile.modeAgenda')}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    mobileBridge.haptic('light');
                    const now = new Date();
                    setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                    onSelectDateIso(toDateIso(now));
                  }}
                  className="k-pill-raised px-3 min-h-[40px] rounded-[13px] text-[13px] font-semibold text-[var(--ink)]"
                >
                  {t('tasks.duePresetToday')}
                </button>
                <button
                  type="button"
                  aria-label={t('calendar.prevMonthAria')}
                  onClick={() => stepPeriod(-1)}
                  className="k-tap inline-flex items-center justify-center w-10 h-10 rounded-full text-[var(--ink-2)] hover:text-[var(--ink)]"
                >
                  <CaretLeft weight="bold" className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={t('calendar.nextMonthAria')}
                  onClick={() => stepPeriod(1)}
                  className="k-tap inline-flex items-center justify-center w-10 h-10 rounded-full text-[var(--ink-2)] hover:text-[var(--ink)]"
                >
                  <CaretRight weight="bold" className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {isExpanded ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="calendar-agenda-toggle"
              aria-pressed={agendaMode}
              onClick={() => {
                mobileBridge.haptic('light');
                setAgendaMode((v) => !v);
              }}
              className={`k-tap inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[13px] text-[13px] font-semibold shrink-0 transition-colors ${
                agendaMode
                  ? 'k-well text-[var(--ink)]'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              <ListBullets weight="bold" className={`w-4 h-4 ${agendaMode ? 'text-[var(--k-accent)]' : ''}`} />
              <span>{tCal(locale, 'cal.mobile.modeAgenda')}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Hide the 7-day strip cleanly when Agenda mode owns the Cover screen */}
      {isExpanded || !agendaMode ? (
        <>
          <div className="grid grid-cols-7 gap-1 mb-1">
            {weekdays.map((w) => (
              <div
                key={w}
                className="text-center text-[11.5px] font-semibold text-[var(--ink-3)] py-1"
              >
                {w}
              </div>
            ))}
          </div>

          {!isExpanded ? (
            <motion.div
              key={compactCalendarMode}
              data-testid={compactCalendarMode === 'week' ? 'calendar-week-strip' : 'calendar-month-grid'}
              initial={{ opacity: 0.45, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SLIDE_SONA}
              className="grid grid-cols-7 gap-1"
            >
              {(compactCalendarMode === 'week' ? weekDays : monthDays).map((day) =>
                renderDayCell(day, compactCalendarMode === 'week')
              )}
            </motion.div>
          ) : (
            <div className="grid grid-cols-7 gap-1 flex-1 min-h-0 auto-rows-fr">
              {monthDays.map((day) => renderDayCell(day, false))}
            </div>
          )}
        </>
      ) : null}

      {isExpanded ? (
        <div className="mt-3 pt-2.5 flex items-center gap-4 text-[12px] text-[var(--ink-3)] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--k-accent)]" />
            {t('calendar.legendEvents')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--k-emerald)]" />
            {t('calendar.legendDueTasks')}
          </span>
        </div>
      ) : null}
    </div>
  );

  const dayAgendaSection = (
    <motion.div
      data-testid="calendar-day-pane"
      initial={isExpanded ? { opacity: 0.4, x: 16 } : false}
      animate={{ opacity: 1, x: 0 }}
      transition={SPRING_SOFT}
      style={
        isExpanded
          ? { background: 'var(--face)', boxShadow: 'var(--rise)' }
          : undefined
      }
      className={`flex flex-col min-h-0 ${
        isExpanded
          ? 'w-[300px] lg:w-[356px] shrink-0 h-full rounded-[22px] overflow-hidden'
          : 'flex-1'
      }`}
    >
      <div className="px-4 pt-2.5 pb-2 space-y-2 shrink-0">
        {isExpanded || !agendaMode ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[15.5px] font-bold text-[var(--ink)] truncate">
                {agendaMode ? tCal(locale, 'cal.mobile.modeAgenda') : selectedDayLabel}
              </div>
              <div className="text-[12px] text-[var(--ink-3)] mt-0.5 tabular-nums">
                {agendaMode
                  ? tCal(locale, 'cal.mobile.agendaSubtitle')
                  : `${plural('event', dayEvents.length)} · ${plural('task', dayTasks.length)}`}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isExpanded && selectedDateIso !== todayIsoStr ? (
                <button
                  type="button"
                  onClick={() => {
                    mobileBridge.haptic('light');
                    const now = new Date();
                    setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                    onSelectDateIso(toDateIso(now));
                  }}
                  className="k-tap px-2.5 min-h-[38px] rounded-[12px] text-[12.5px] font-semibold text-[var(--ink-2)] hover:text-[var(--ink)]"
                >
                  {t('tasks.duePresetToday')}
                </button>
              ) : null}
              <button
                type="button"
                data-testid="calendar-new-event-btn"
                onClick={() => {
                  mobileBridge.haptic('light');
                  openCreateModal();
                }}
                className="k-tap inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-[12px] text-[13px] font-semibold text-[var(--k-accent)] shrink-0"
              >
                <span>{t('calendar.defaultEventTitle')}</span>
              </button>
            </div>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleQuickAdd(e)} className="space-y-1.5">
          <div className="k-well rounded-[18px] flex items-center pl-4 pr-1 py-1 gap-1.5">
            <input
              type="text"
              data-testid="calendar-quick-input"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder={t('calendar.quickInputPlaceholder')}
              className="flex-1 min-w-0 h-10 bg-transparent outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
            />
            <button
              type="submit"
              disabled={!quickInput.trim()}
              aria-label={t('common.add')}
              className="k-pill-raised inline-flex items-center justify-center w-11 h-11 rounded-[14px] text-[var(--ink)] disabled:opacity-35 shrink-0"
            >
              <Plus weight="bold" className="w-4 h-4" />
            </button>
          </div>
          {parsedQuickPreview ? (
            <motion.div
              data-testid="mobile-calendar-quick-preview"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SLIDE_SONA}
              className="k-well flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-[12px] text-[12px]"
            >
              <span className="k-mono font-semibold text-[var(--k-accent)]">
                {parsedQuickPreview.label}
              </span>
              <span className="font-medium text-[var(--ink)] truncate max-w-[200px]">
                {parsedQuickPreview.title}
              </span>
            </motion.div>
          ) : null}
        </form>
      </div>

      {/* Generous scrollable day or agenda list — auto-collapses Month to Week when scrolling on compact Fold */}
      <div
        data-testid="calendar-agenda-scroll"
        onScroll={(e) => {
          if (!isExpanded && compactCalendarMode === 'month' && e.currentTarget.scrollTop > 18) {
            setCompactCalendarMode('week');
          }
        }}
        className="flex-1 min-h-0 k-scroll px-3.5 pt-1.5 pb-28 space-y-2.5"
      >
        {agendaMode ? (
          mobileAgendaGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-12 px-4">
              <CalendarBlank weight="duotone" className="w-9 h-9 text-[var(--ink-3)] mb-2.5" />
              <div className="text-[15px] font-semibold text-[var(--ink)]">
                {tCal(locale, 'cal.mobile.agendaEmpty')}
              </div>
              <p className="text-[13px] text-[var(--ink-2)] mt-1">
                {t('calendar.emptyDayHint')}
              </p>
            </div>
          ) : (
            <div data-testid="mobile-calendar-agenda-list" className="space-y-4">
              {mobileAgendaGroups.map((group) => (
                <div key={group.iso} className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDateIso(group.iso);
                      setAgendaMode(false);
                    }}
                    className="text-[13px] font-semibold text-[var(--ink-2)] px-1 hover:text-[var(--ink)]"
                  >
                    {group.label}
                  </button>
                  <div className="space-y-2">
                    {group.events.map((ev) => renderEventCard(ev))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <>
            {dayEvents.length === 0 && dayTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-12 px-4">
                <CalendarBlank weight="duotone" className="w-9 h-9 text-[var(--ink-3)] mb-2.5" />
                <div className="text-[15px] font-semibold text-[var(--ink)]">
                  {t('calendar.emptyDayTitle')}
                </div>
                <p className="text-[13px] text-[var(--ink-2)] mt-1">
                  {t('calendar.emptyDayHint')}
                </p>
              </div>
            ) : null}

            {dayEvents.map((ev) => renderEventCard(ev))}

            {dayTasks.length > 0 ? (
              <div className="space-y-2 pt-2">
                <div className="text-[13px] font-semibold text-[var(--ink-2)] px-1">
                  {t('calendar.dayTasksHeading')}
                </div>
                {dayTasks.map((task) => (
                  <div
                    key={task.id}
                    style={
                      isExpanded
                        ? { background: 'var(--well)', boxShadow: 'inset 0 1px 0 var(--line)' }
                        : { background: 'var(--k-bg-surface-1)' }
                    }
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => void onToggleTask(task)}
                      aria-label={task.done ? t('tasks.actionUncheck') : t('tasks.actionDone')}
                      className="inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full"
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center transition-[background-color,box-shadow] duration-[100ms] ease-out ${
                          task.done
                            ? 'bg-[var(--k-emerald)] text-white'
                            : 'bg-[var(--k-bg-surface-2)] shadow-[inset_0_0_0_1.5px_var(--k-border-strong)]'
                        }`}
                      >
                        {task.done ? <Check weight="bold" className="w-3 h-3" /> : null}
                      </span>
                    </button>
                    <span
                      className={`text-[14px] leading-snug flex-1 min-w-0 pr-2 line-clamp-2 ${
                        task.done
                          ? 'line-through text-[var(--ink-3)]'
                          : 'text-[var(--ink)]'
                      }`}
                    >
                      {task.text}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </motion.div>
  );

  return (
    <div
      data-testid="mobile-calendar-view"
      className={`flex h-full min-h-0 ${isExpanded ? 'flex-row gap-3 p-3' : 'flex-col'}`}
    >
      {calendarGridSection}
      {dayAgendaSection}

      <BottomSheet
        open={editorOpen}
        title={editingEvent ? t('calendar.editEventSheetTitle') : t('calendar.newEventSheetTitle')}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        onClose={() => setEditorOpen(false)}
        headerRight={
          editingEvent ? (
            <button
              type="button"
              onClick={async () => {
                await onDeleteEvent(editingEvent.id);
                setEditorOpen(false);
              }}
              aria-label={t('calendar.actionDelete')}
              className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--k-danger-soft)] text-[var(--k-danger)]"
            >
              <Trash className="w-4 h-4" />
            </button>
          ) : null
        }
      >
        <form onSubmit={(e) => void handleSaveForm(e)} className="p-4 space-y-4">
          <input
            type="text"
            required
            data-testid="calendar-event-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('calendar.eventTitlePlaceholder')}
            className="k-well w-full h-12 px-4 rounded-[16px] outline-none text-[16px] font-medium text-[var(--ink)] placeholder:text-[var(--ink-3)]"
          />

          {/* 1-Tap Quick Reschedule Chips right inside Edit Sheet */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-medium text-[var(--ink-2)]">
              {tCal(locale, 'cal.sheet.quickReschedule')}
            </div>
            <div
              data-testid="mobile-calendar-shift-chips"
              className="flex items-center gap-1.5 overflow-x-auto k-no-scrollbar pb-0.5"
            >
              {editorShiftOptions.map((opt) => {
                const targetIso = toDateIso(opt.targetDay);
                const active = dateStr === targetIso;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`mobile-shift-${opt.id}`}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setDateStr(targetIso);
                    }}
                    className={`k-tap px-3.5 min-h-[40px] rounded-[13px] text-[13px] font-semibold shrink-0 transition-colors ${
                      active
                        ? 'k-well text-[var(--k-accent)]'
                        : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    {tCal(locale, SHIFT_LABEL_KEYS[opt.id])}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 items-end">
            <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-[var(--ink-2)]">
              {t('calendar.fieldDate')}
              <input
                type="date"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="k-well h-11 px-3 rounded-[14px] outline-none text-[16px] text-[var(--ink)]"
              />
            </label>

            <div className="k-well flex items-center justify-between px-3.5 h-11 rounded-[14px] text-[13.5px] font-medium text-[var(--ink)]">
              <span>{t('calendar.allDay')}</span>
              <Switch.Root
                checked={allDay}
                onCheckedChange={(checked) => {
                  mobileBridge.haptic('light');
                  setAllDay(checked);
                }}
                aria-label={t('calendar.allDay')}
                className="k-switch-root"
              >
                <Switch.Thumb className="k-switch-thumb" />
              </Switch.Root>
            </div>
          </div>

          {!allDay ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-[var(--ink-2)]">
                  {t('calendar.fieldStart')}
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      setEndTime(addMinutesToTimeStr(e.target.value, 60));
                    }}
                    className="k-well h-11 px-3 rounded-[14px] outline-none text-[16px] text-[var(--ink)]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-[var(--ink-2)]">
                  {t('calendar.fieldEnd')}
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="k-well h-11 px-3 rounded-[14px] outline-none text-[16px] text-[var(--ink)]"
                  />
                </label>
              </div>

              {/* 1-tap Time & Duration Presets */}
              <div className="flex items-center gap-1.5 overflow-x-auto k-no-scrollbar pb-0.5">
                {TIME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setStartTime(preset);
                      setEndTime(addMinutesToTimeStr(preset, 60));
                    }}
                    className={`k-tap k-mono px-3 min-h-[38px] rounded-[12px] text-[12.5px] font-semibold shrink-0 transition-colors ${
                      startTime === preset
                        ? 'k-well text-[var(--k-accent)]'
                        : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                {([30, 60, 120] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setEndTime(addMinutesToTimeStr(startTime, dur))}
                    className="k-tap px-3 min-h-[38px] rounded-[12px] text-[12px] font-medium shrink-0 bg-[var(--k-bg-surface-2)] text-[var(--ink-3)]"
                  >
                    +{dur === 30 ? t('calendar.dur30m') : dur === 60 ? t('calendar.dur1h') : t('calendar.dur2h')}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Recurrence Chips */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-medium text-[var(--ink-2)]">
              {t('calendar.fieldRepeat')}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto k-no-scrollbar pb-0.5">
              {RECURRENCE_OPTION_KEYS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRecurrence(opt.id)}
                  className={`k-tap px-3.5 min-h-[40px] rounded-[13px] text-[13px] font-semibold shrink-0 transition-colors ${
                    recurrence === opt.id
                      ? 'k-well text-[var(--k-accent)]'
                      : 'bg-[var(--k-bg-surface-2)] text-[var(--ink-2)]'
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>
          </div>

          {/* Color Swatches */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-medium text-[var(--ink-2)]">
              {t('calendar.fieldColor')}
            </div>
            <div className="flex items-center gap-2.5">
              {EVENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => setColor(c)}
                  style={{ background: c }}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform ${
                    color === c
                      ? 'ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--k-bg-surface-2)] scale-110'
                      : 'opacity-80'
                  }`}
                >
                  {color === c ? <Check weight="bold" className="w-3.5 h-3.5 text-white" /> : null}
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={t('calendar.locationPlaceholder')}
            className="k-well w-full h-11 px-3.5 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
          />

          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('calendar.notesPlaceholder')}
            className="k-well w-full p-3.5 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)] resize-none"
          />

          <div className="space-y-2.5 pt-1">
            <button
              type="submit"
              className="k-cta-primary w-full h-12 text-[15px] font-bold"
            >
              {editingEvent ? t('common.saveChanges') : t('calendar.addToCalendarBtn')}
            </button>
            {editingEvent ? (
              <button
                type="button"
                data-testid="mobile-calendar-sheet-delete-btn"
                onClick={async () => {
                  await onDeleteEvent(editingEvent.id);
                  setEditorOpen(false);
                }}
                className="k-tap w-full h-11 rounded-full bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Trash className="w-4 h-4" />
                <span>{tCal(locale, 'cal.mobile.deleteBtn')}</span>
              </button>
            ) : null}
          </div>
        </form>
      </BottomSheet>

      <ItemActionSheet
        open={Boolean(actionEvent)}
        title={actionEvent?.title || t('calendar.defaultEventTitle')}
        actions={actionEvent ? buildEventActions(actionEvent) : []}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        onClose={() => setActionEvent(null)}
      />
    </div>
  );
};
