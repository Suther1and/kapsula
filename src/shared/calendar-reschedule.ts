import { buildDstSafeAllDayEnd } from './calendar-recurrence';
import type { CalendarEvent } from './types';

export function startOfLocalDay(d: Date | number): Date {
  const c = d instanceof Date ? new Date(d.getTime()) : new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

export function addLocalDays(d: Date | number, deltaDays: number): Date {
  const base = startOfLocalDay(d);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays, 0, 0, 0, 0);
}

/**
 * Computes a smart "Weekend" target date:
 * - Mon..Fri -> upcoming Saturday of this week
 * - Saturday -> Sunday (tomorrow) if event is today/past or already on that Saturday, else Saturday
 * - Sunday -> next Saturday (+6 days)
 */
export function computeWeekendTarget(nowMs = Date.now(), currentEventStartAt?: number): Date {
  const today = startOfLocalDay(nowMs);
  const dow = today.getDay(); // 0=Sun .. 6=Sat
  let target: Date;
  if (dow === 6) {
    // Today is Saturday -> tomorrow (Sunday)
    target = addLocalDays(today, 1);
  } else if (dow === 0) {
    // Today is Sunday -> next Saturday
    target = addLocalDays(today, 6);
  } else {
    target = addLocalDays(today, 6 - dow);
  }

  if (currentEventStartAt !== undefined) {
    const evDay = startOfLocalDay(currentEventStartAt);
    if (evDay.getTime() === target.getTime()) {
      // If event is already on that Saturday, nudge to Sunday; if already Sunday, move to next Saturday
      target = target.getDay() === 6 ? addLocalDays(target, 1) : addLocalDays(target, 6);
    }
  }
  return target;
}

export interface QuickRescheduleOption {
  id: 'today' | 'tomorrow' | 'plus1d' | 'plus1w' | 'weekend';
  targetDay: Date;
}

export function buildQuickRescheduleOptions(
  currentStartAt: number,
  nowMs = Date.now()
): QuickRescheduleOption[] {
  const today = startOfLocalDay(nowMs);
  const tomorrow = addLocalDays(today, 1);
  const plus1d = addLocalDays(currentStartAt, 1);
  const plus1w = addLocalDays(currentStartAt, 7);
  const weekend = computeWeekendTarget(nowMs, currentStartAt);

  return [
    { id: 'today', targetDay: today },
    { id: 'tomorrow', targetDay: tomorrow },
    { id: 'plus1d', targetDay: plus1d },
    { id: 'plus1w', targetDay: plus1w },
    { id: 'weekend', targetDay: weekend },
  ];
}

/**
 * Reschedules an event onto `targetDay` while cleanly preserving local time of day
 * (and multi-day duration), DST-safely. When `overrideSlot` is supplied (e.g. Week/Day
 * time-grid drop), places the event at that local hour/minute preserving duration.
 */
export function rescheduleEventToDate(
  ev: Pick<CalendarEvent, 'startAt' | 'endAt' | 'allDay' | 'hasEndTime'>,
  targetDay: Date,
  overrideSlot?: { hour: number; minute: number }
): {
  startAt: number;
  endAt: number;
  allDay: boolean;
  hasEndTime: boolean;
} {
  const origStart = new Date(ev.startAt);
  const origEnd = new Date(ev.endAt);
  const nextStart = startOfLocalDay(targetDay);

  if (overrideSlot) {
    nextStart.setHours(overrideSlot.hour, overrideSlot.minute, 0, 0);
    const durMs = ev.allDay ? 3_600_000 : Math.max(15 * 60_000, ev.endAt - ev.startAt);
    return {
      startAt: nextStart.getTime(),
      endAt: nextStart.getTime() + durMs,
      allDay: false,
      hasEndTime: true,
    };
  }

  if (ev.allDay) {
    const daySpan = Math.max(
      0,
      Math.round((startOfLocalDay(origEnd).getTime() - startOfLocalDay(origStart).getTime()) / 86_400_000)
    );
    const endDay = addLocalDays(nextStart, daySpan);
    return {
      startAt: nextStart.getTime(),
      endAt: buildDstSafeAllDayEnd(endDay),
      allDay: true,
      hasEndTime: false,
    };
  }

  nextStart.setHours(origStart.getHours(), origStart.getMinutes(), 0, 0);
  const dayDelta = Math.max(
    0,
    Math.round((startOfLocalDay(origEnd).getTime() - startOfLocalDay(origStart).getTime()) / 86_400_000)
  );
  const nextEnd = addLocalDays(nextStart, dayDelta);
  nextEnd.setHours(origEnd.getHours(), origEnd.getMinutes(), 0, 0);
  const nextEndMs =
    nextEnd.getTime() > nextStart.getTime()
      ? nextEnd.getTime()
      : nextStart.getTime() + Math.max(15 * 60_000, ev.endAt - ev.startAt);

  return {
    startAt: nextStart.getTime(),
    endAt: nextEndMs,
    allDay: false,
    hasEndTime: Boolean(ev.hasEndTime),
  };
}

/**
 * Moves a single timestamp (e.g. task `dueAt` or note `remindAt`) onto `targetDay`,
 * preserving local hour/minute unless `overrideSlot` is given.
 */
export function rescheduleTimestampToDate(
  ts: number,
  targetDay: Date,
  overrideSlot?: { hour: number; minute: number }
): number {
  const orig = new Date(ts);
  const next = startOfLocalDay(targetDay);
  if (overrideSlot) {
    next.setHours(overrideSlot.hour, overrideSlot.minute, 0, 0);
  } else {
    next.setHours(orig.getHours(), orig.getMinutes(), 0, 0);
  }
  return next.getTime();
}

/**
 * Returns true if an undone calendar entry is genuinely overdue relative to `nowMs`.
 * All-day events are overdue only starting the next calendar day; timed events once endAt < nowMs.
 */
export function isCalendarEntryOverdue(
  entry: { startAt: number; endAt: number; allDay: boolean; isDone: boolean },
  nowMs = Date.now()
): boolean {
  if (entry.isDone) return false;
  if (entry.allDay) {
    const todayStart = startOfLocalDay(nowMs).getTime();
    return entry.endAt < todayStart;
  }
  return entry.endAt < nowMs;
}
