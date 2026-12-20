import { describe, expect, it } from 'vitest';
import {
  addLocalDays,
  buildQuickRescheduleOptions,
  computeWeekendTarget,
  isCalendarEntryOverdue,
  rescheduleEventToDate,
  rescheduleTimestampToDate,
} from '@shared/calendar-reschedule';
import { calendarExtraEn, calendarExtraRu, tCal } from '@shared/i18n/calendar-extra';
import { parseRussianEvent } from '@shared/russian-event-parser';

const CYRILLIC_RE = /[а-яА-ЯёЁ]/;
const PLACEHOLDER_RE = /\{([a-zA-Z0-9_]+)\}/g;

function extractPlaceholders(str: string): string[] {
  return Array.from(new Set(Array.from(str.matchAll(PLACEHOLDER_RE)).map((m) => m[1]!))).sort();
}

describe('Calendar 2.5 Date Parser Regressions & Russian/English Coverage', () => {
  // Exact forensic date from Kapsula DB: Fri Dec 4, 2026 14:51
  const FRI_DEC_4_2026 = new Date(2026, 11, 4, 14, 51, 0, 0).getTime();

  it('forensic regression #1: "Вт, 22 декабря в 19:00 Люмисфера Тбанк" written on Fri Dec 4 parses as Dec 22 19:00 (NOT Dec 8!)', () => {
    const res = parseRussianEvent('Вт, 22 декабря в 19:00 Люмисфера Тбанк', FRI_DEC_4_2026);
    expect(res).not.toBeNull();
    expect(res!.isEventIntent).toBe(true);
    expect(res!.allDay).toBe(false);

    const dt = new Date(res!.startAt);
    expect(dt.getFullYear()).toBe(2026);
    expect(dt.getMonth()).toBe(11); // December
    expect(dt.getDate()).toBe(22);  // NOT 8!
    expect(dt.getHours()).toBe(19);
    expect(dt.getMinutes()).toBe(0);
    expect(res!.title).toBe('Люмисфера Тбанк');
  });

  it('forensic regression #2: bug report prose mentioning two dates does NOT auto-create a junk calendar event and never leaves orphan punctuation', () => {
    const bugReport =
      'Записал 22 декабря, 19:00. В календаре появилось оно 8 декабря в 19:00. Перенести нельзя, удалить тоже неудобно. Календарь вообще максимально слабый.';
    const res = parseRussianEvent(bugReport, FRI_DEC_4_2026);
    expect(res === null || res.isEventIntent === false).toBe(true);
    if (res) {
      expect(res.title).not.toContain(' , .');
      expect(res.title).not.toMatch(/\s[,.]\s+[,.]/);
    }
  });

  it('prioritizes explicit calendar dates over companion weekdays in all RU & EN formats and strips companion weekday cleanly', () => {
    const cases: Array<{
      input: string;
      locale?: 'ru' | 'en';
      year: number;
      month: number;
      day: number;
      hour?: number;
      minute?: number;
      expectedTitle: string;
    }> = [
      {
        input: 'Во вторник, 22 декабря в 19:00 Люмисфера Тбанк',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Люмисфера Тбанк',
      },
      {
        input: '22 декабря (вт) в 19:00 Люмисфера Тбанк',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Люмисфера Тбанк',
      },
      {
        input: '22 дек, вт 19:00 Концерт в парке',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Концерт в парке',
      },
      {
        input: 'Вт 22.12 в 19:00 Планирование спринта',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Планирование спринта',
      },
      {
        input: '22.12.2026, вт — Сдача проекта',
        year: 2026, month: 11, day: 22,
        expectedTitle: 'Сдача проекта',
      },
      {
        input: '2026-12-22 19:00 Ретроспектива',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Ретроспектива',
      },
      {
        input: 'Tue, Dec 22 at 19:00 Lumisphere Bank',
        locale: 'en',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Lumisphere Bank',
      },
      {
        input: 'Tuesday, 22 Dec 2026 19:00 Board sync',
        locale: 'en',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Board sync',
      },
      {
        input: 'Люмисфера Тбанк (вт, 22 декабря в 19:00)',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Люмисфера Тбанк',
      },
      {
        input: 'Взять 3 билета на 22 декабря в 19:00 Люмисфера',
        year: 2026, month: 11, day: 22, hour: 19, minute: 0,
        expectedTitle: 'Взять 3 билета Люмисфера',
      },
    ];

    for (const c of cases) {
      const res = parseRussianEvent(c.input, FRI_DEC_4_2026, undefined, c.locale ?? 'ru');
      expect(res, `Expected match for "${c.input}"`).not.toBeNull();
      expect(res!.isEventIntent, `Expected event intent for "${c.input}"`).toBe(true);
      const dt = new Date(res!.startAt);
      expect(dt.getFullYear(), c.input).toBe(c.year);
      expect(dt.getMonth(), c.input).toBe(c.month);
      expect(dt.getDate(), c.input).toBe(c.day);
      if (c.hour !== undefined) {
        expect(dt.getHours(), c.input).toBe(c.hour);
        expect(dt.getMinutes(), c.input).toBe(c.minute ?? 0);
      }
      expect(res!.title, c.input).toBe(c.expectedTitle);
    }
  });

  it('handles smart year rollover in late December (e.g. "15 января" -> next year)', () => {
    const dec20 = new Date(2026, 11, 20, 12, 0, 0, 0).getTime();
    const res = parseRussianEvent('15 января в 10:00 продлить страховку', dec20);
    expect(res).not.toBeNull();
    expect(res!.isEventIntent).toBe(true);
    const dt = new Date(res!.startAt);
    expect(dt.getFullYear()).toBe(2027);
    expect(dt.getMonth()).toBe(0);
    expect(dt.getDate()).toBe(15);
    expect(dt.getHours()).toBe(10);
    expect(res!.title).toBe('Продлить страховку');
  });

  it('parses time ranges, dot times (19.00 / 14.30), relative offsets, and preserves clean titles', () => {
    const ranged = parseRussianEvent('22 декабря 19:00-20:30 Вечерний воркшоп', FRI_DEC_4_2026);
    expect(ranged?.isEventIntent).toBe(true);
    expect(ranged?.hasEndTime).toBe(true);
    expect(new Date(ranged!.startAt).getHours()).toBe(19);
    expect(new Date(ranged!.endAt).getHours()).toBe(20);
    expect(new Date(ranged!.endAt).getMinutes()).toBe(30);
    expect(ranged?.durationMin).toBe(90);
    expect(ranged?.title).toBe('Вечерний воркшоп');

    const enRange = parseRussianEvent('Dec 22 from 19:00 to 20:30 Product review', FRI_DEC_4_2026, undefined, 'en');
    expect(enRange?.isEventIntent).toBe(true);
    expect(enRange?.hasEndTime).toBe(true);
    expect(enRange?.durationMin).toBe(90);
    expect(enRange?.title).toBe('Product review');

    const dotTime = parseRussianEvent('22 декабря, 19.00 Люмисфера Тбанк', FRI_DEC_4_2026);
    expect(dotTime?.isEventIntent).toBe(true);
    expect(new Date(dotTime!.startAt).getDate()).toBe(22);
    expect(new Date(dotTime!.startAt).getHours()).toBe(19);
    expect(new Date(dotTime!.startAt).getMinutes()).toBe(0);
    expect(dotTime?.title).toBe('Люмисфера Тбанк');

    const tomorrowTime = parseRussianEvent('завтра в 14:30 созвон по релизу', FRI_DEC_4_2026);
    expect(tomorrowTime?.isEventIntent).toBe(true);
    expect(new Date(tomorrowTime!.startAt).getDate()).toBe(5);
    expect(new Date(tomorrowTime!.startAt).getHours()).toBe(14);
    expect(new Date(tomorrowTime!.startAt).getMinutes()).toBe(30);
    expect(tomorrowTime?.title).toBe('Созвон по релизу');

    const dayAfter = parseRussianEvent('послезавтра в 18:00 тренировка', FRI_DEC_4_2026);
    expect(dayAfter?.isEventIntent).toBe(true);
    expect(new Date(dayAfter!.startAt).getDate()).toBe(6);
    expect(new Date(dayAfter!.startAt).getHours()).toBe(18);
    expect(dayAfter?.title).toBe('Тренировка');

    const in2Days = parseRussianEvent('через 2 дня забрать посылку', FRI_DEC_4_2026);
    expect(in2Days?.isEventIntent).toBe(true);
    expect(in2Days?.allDay).toBe(true);
    expect(new Date(in2Days!.startAt).getDate()).toBe(6);
    expect(in2Days?.title).toBe('Забрать посылку');

    const in2DaysTimed = parseRussianEvent('через 2 дня в 14:30 стоматолог', FRI_DEC_4_2026);
    expect(in2DaysTimed?.isEventIntent).toBe(true);
    expect(in2DaysTimed?.allDay).toBe(false);
    expect(new Date(in2DaysTimed!.startAt).getDate()).toBe(6);
    expect(new Date(in2DaysTimed!.startAt).getHours()).toBe(14);
    expect(in2DaysTimed?.title).toBe('Стоматолог');
  });

  it('distinguishes genuine bookings/appointments from retrospective prose, prices, and multi-date logs', () => {
    // Genuine reflexive booking MUST still parse
    const booking = parseRussianEvent('Записался к стоматологу на 22 декабря в 14:00', FRI_DEC_4_2026);
    expect(booking?.isEventIntent).toBe(true);
    expect(new Date(booking!.startAt).getDate()).toBe(22);
    expect(new Date(booking!.startAt).getHours()).toBe(14);

    // Genuine 2-sentence appointment with 1 date MUST still parse
    const twoSentence = parseRussianEvent('22 декабря в 19:00 Люмисфера Тбанк. Взять паспорт.', FRI_DEC_4_2026);
    expect(twoSentence?.isEventIntent).toBe(true);
    expect(new Date(twoSentence!.startAt).getDate()).toBe(22);

    // Non-adjacent weekday word in title MUST be preserved
    const bookTitle = parseRussianEvent('22 декабря купить книгу Понедельник начинается в субботу', FRI_DEC_4_2026);
    expect(bookTitle?.isEventIntent).toBe(true);
    expect(new Date(bookTitle!.startAt).getDate()).toBe(22);
    expect(bookTitle?.title).toContain('Понедельник');

    // Past narrative note MUST NOT auto-create event
    const pastNote = parseRussianEvent('Вчера 3 декабря был у врача. Выписали рецепт. Надо будет купить витамины.', FRI_DEC_4_2026);
    expect(pastNote === null || pastNote.isEventIntent === false).toBe(true);

    // Price like "19.00 руб" MUST NOT be parsed as 19:00 time
    const price = parseRussianEvent('Цена билета 19.00 руб в кассе', FRI_DEC_4_2026);
    expect(price === null || price.isEventIntent === false).toBe(true);

    // Multi-date journal log MUST NOT auto-create event
    const journal = parseRussianEvent('10 декабря обновили сервер. 15 декабря проверили метрики.', FRI_DEC_4_2026);
    expect(journal === null || journal.isEventIntent === false).toBe(true);

    // Calendar quick-add with fallbackDayMs ALWAYS works cleanly for short "19:00 Встреча"
    const dec22 = new Date(2026, 11, 22, 0, 0, 0, 0).getTime();
    const quick = parseRussianEvent('19:00 Встреча', FRI_DEC_4_2026, dec22);
    expect(quick?.isEventIntent).toBe(true);
    expect(new Date(quick!.startAt).getDate()).toBe(22);
    expect(new Date(quick!.startAt).getHours()).toBe(19);
    expect(quick?.title).toBe('Встреча');
  });
});

describe('Calendar 2.5 Reschedule & i18n Extra Helpers', () => {
  it('reschedules timed and all-day events preserving local time of day and duration', () => {
    const dec8_1900 = new Date(2026, 11, 8, 19, 0, 0, 0).getTime();
    const dec8_2030 = new Date(2026, 11, 8, 20, 30, 0, 0).getTime();
    const targetDec22 = new Date(2026, 11, 22, 0, 0, 0, 0);

    const moved = rescheduleEventToDate(
      { startAt: dec8_1900, endAt: dec8_2030, allDay: false, hasEndTime: true },
      targetDec22
    );
    const s = new Date(moved.startAt);
    const e = new Date(moved.endAt);
    expect(s.getMonth()).toBe(11);
    expect(s.getDate()).toBe(22);
    expect(s.getHours()).toBe(19);
    expect(s.getMinutes()).toBe(0);
    expect(e.getHours()).toBe(20);
    expect(e.getMinutes()).toBe(30);
    expect(moved.allDay).toBe(false);
    expect(moved.hasEndTime).toBe(true);

    // Override time slot (Week/Day drop at 14:30)
    const slotted = rescheduleEventToDate(
      { startAt: dec8_1900, endAt: dec8_2030, allDay: false, hasEndTime: true },
      targetDec22,
      { hour: 14, minute: 30 }
    );
    expect(new Date(slotted.startAt).getHours()).toBe(14);
    expect(new Date(slotted.startAt).getMinutes()).toBe(30);
    expect(new Date(slotted.endAt).getHours()).toBe(16);
    expect(new Date(slotted.endAt).getMinutes()).toBe(0);

    // All-day event stays all-day on target date
    const allDayStart = new Date(2026, 11, 8, 0, 0, 0, 0).getTime();
    const allDayEnd = new Date(2026, 11, 8, 23, 59, 59, 0).getTime();
    const movedAllDay = rescheduleEventToDate(
      { startAt: allDayStart, endAt: allDayEnd, allDay: true, hasEndTime: false },
      targetDec22
    );
    expect(movedAllDay.allDay).toBe(true);
    expect(new Date(movedAllDay.startAt).getDate()).toBe(22);
    expect(new Date(movedAllDay.endAt).getDate()).toBe(22);
    expect(new Date(movedAllDay.endAt).getHours()).toBe(23);

    // Task/reminder timestamp preserves local time of day
    const movedTs = rescheduleTimestampToDate(dec8_1900, targetDec22);
    expect(new Date(movedTs).getDate()).toBe(22);
    expect(new Date(movedTs).getHours()).toBe(19);
  });

  it('computes smart weekend target, quick reschedule options, and overdue detection', () => {
    // Fri Dec 4, 2026 -> weekend target is Sat Dec 5
    const fri = new Date(2026, 11, 4, 10, 0, 0, 0).getTime();
    const sat = computeWeekendTarget(fri);
    expect(sat.getDay()).toBe(6);
    expect(sat.getDate()).toBe(5);

    // If event is already on Sat Dec 5, nudges to Sun Dec 6
    const sun = computeWeekendTarget(fri, sat.getTime());
    expect(sun.getDay()).toBe(0);
    expect(sun.getDate()).toBe(6);

    const opts = buildQuickRescheduleOptions(new Date(2026, 11, 8, 19, 0, 0, 0).getTime(), fri);
    expect(opts.map((o) => o.id)).toEqual(['today', 'tomorrow', 'plus1d', 'plus1w', 'weekend']);
    expect(opts.find((o) => o.id === 'plus1d')!.targetDay.getDate()).toBe(9);
    expect(opts.find((o) => o.id === 'plus1w')!.targetDay.getDate()).toBe(15);

    // Overdue detection
    const pastTimed = { startAt: fri - 7_200_000, endAt: fri - 3_600_000, allDay: false, isDone: false };
    expect(isCalendarEntryOverdue(pastTimed, fri)).toBe(true);
    expect(isCalendarEntryOverdue({ ...pastTimed, isDone: true }, fri)).toBe(false);

    const todayAllDay = {
      startAt: new Date(2026, 11, 4, 0, 0, 0, 0).getTime(),
      endAt: new Date(2026, 11, 4, 23, 59, 59, 0).getTime(),
      allDay: true,
      isDone: false,
    };
    expect(isCalendarEntryOverdue(todayAllDay, fri)).toBe(false);
    expect(isCalendarEntryOverdue(todayAllDay, addLocalDays(fri, 1).getTime())).toBe(true);
  });

  it('calendar-extra.ts maintains 100% RU/EN key parity, placeholder parity, and zero Cyrillic in EN', () => {
    const ruKeys = Object.keys(calendarExtraRu).sort();
    const enKeys = Object.keys(calendarExtraEn).sort();
    expect(enKeys).toEqual(ruKeys);
    expect(ruKeys.length).toBeGreaterThan(35);

    for (const k of ruKeys) {
      const key = k as keyof typeof calendarExtraRu;
      const ruVal = calendarExtraRu[key];
      const enVal = calendarExtraEn[key];
      expect(ruVal.trim().length, key).toBeGreaterThan(0);
      expect(enVal.trim().length, key).toBeGreaterThan(0);
      expect(CYRILLIC_RE.test(enVal), `EN key ${key} has Cyrillic`).toBe(false);
      expect(extractPlaceholders(enVal), `placeholder mismatch on ${key}`).toEqual(
        extractPlaceholders(ruVal)
      );
    }

    expect(tCal('ru', 'cal.drop.moveTo', { date: '22 дек' })).toBe('Перенести на 22 дек');
    expect(tCal('en', 'cal.drop.moveTo', { date: 'Dec 22' })).toBe('Move to Dec 22');
  });
});
