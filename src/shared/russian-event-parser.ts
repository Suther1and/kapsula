import type { AppLocale, ParsedRussianEvent } from './types';

function truncateTitle(raw: string, maxChars = 84): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean);
  if (chars.length <= maxChars) return clean;
  const head = chars.slice(0, maxChars).join('');
  const cut = head.lastIndexOf(' ');
  const base = cut >= Math.floor(head.length * 0.5) ? head.slice(0, cut) : head;
  return `${base.replace(/[,:;.\-—–\s]+$/, '')}…`;
}

export function normalizeCardExpiry(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  const sep = /^(?:0?([1-9])|(1[0-2]))\s*[\/.\-\s]\s*(?:20)?(\d{2})$/.exec(s);
  if (sep) {
    const monthNum = Number(sep[1] || sep[2]);
    const yearNum = Number(sep[3]);
    if (monthNum >= 1 && monthNum <= 12 && yearNum >= 20 && yearNum <= 49) {
      return `${String(monthNum).padStart(2, '0')}/${String(yearNum).padStart(2, '0')}`;
    }
    return undefined;
  }
  const compact = /^(0[1-9]|1[0-2])(\d{2})$/.exec(s);
  if (compact) {
    const monthNum = Number(compact[1]);
    const yearNum = Number(compact[2]);
    if (monthNum >= 1 && monthNum <= 12 && yearNum >= 20 && yearNum <= 49) {
      return `${compact[1]}/${compact[2]}`;
    }
  }
  return undefined;
}

export function formatCardExpiryDraft(raw: string): string {
  const cleaned = String(raw ?? '').replace(/[^0-9/.]/g, '');
  if (!cleaned) return '';
  if (cleaned.includes('/') || cleaned.includes('.')) {
    const parts = cleaned.split(/[/.]/);
    let mm = (parts[0] || '').replace(/\D/g, '').slice(0, 2);
    const yy = (parts[1] || '').replace(/\D/g, '').slice(0, 2);
    if (mm.length === 1 && Number(mm) > 1 && Number(mm) <= 9) {
      mm = `0${mm}`;
    }
    return parts.length > 1 ? `${mm}/${yy}` : mm;
  }
  const digits = cleaned.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1 && Number(digits) <= 9) {
    return `0${digits}/`;
  }
  if (digits.length >= 2 && Number(digits[0]) > 1) {
    return `0${digits[0]}/${digits.slice(1, 3)}`;
  }
  if (digits.length === 2 && cleaned.length >= 2 && Number(digits) >= 1 && Number(digits) <= 12) {
    return digits;
  }
  if (digits.length > 2) {
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}`;
  }
  return digits;
}

export function recoverBankCardExpiry(expiry?: string | null, notes?: string | null): string | undefined {
  return (
    normalizeCardExpiry(expiry) ||
    normalizeCardExpiry(notes?.match(/\b(0?[1-9]|1[0-2])\s*[\/.\-]\s*(?:20)?(\d{2})\b/)?.[0])
  );
}

const MONTH_STEMS: Array<[RegExp, number]> = [
  [/^(?:январ(?:[ьяеюа]|ем|ём)?|янва[яеюь]|jan)/iu, 0],
  [/^(?:феврал(?:[ьяеюа]|ем|ём)?|февра[яеюь]|feb)/iu, 1],
  [/^(?:март(?:ом|[аеуо])?|mar)/iu, 2],
  [/^(?:апрел(?:[ьяеюа]|ем|ём)?|апре[яеюь]|apr)/iu, 3],
  [/^(?:ма[йяе]|may)$/iu, 4],
  [/^(?:июн(?:[ьяеюа]|ем)?|jun)/iu, 5],
  [/^(?:июл(?:[ьяеюа]|ем)?|jul)/iu, 6],
  [/^(?:август(?:ом|[аеуо])?|авгус[аеу]?|авгут[аеу]?|aug)/iu, 7],
  [/^(?:сентябр(?:[ьяеюа]|ем|ём)?|сентяб[яеюь]|сентяр[яеюь]|sep)/iu, 8],
  [/^(?:октябр(?:[ьяеюа]|ем|ём)?|октяб[яеюь]|октяр[яеюь]|oct)/iu, 9],
  [/^(?:ноябр(?:[ьяеюа]|ем|ём)?|нояб[яеюь]|нояр[яеюь]|nov)/iu, 10],
  [/^(?:декабр(?:[ьяеюа]|ем|ём)?|декаб[яеюь]|декар[яеюь]|dec)/iu, 11],
];

const SHORT_MONTH_MAP: Record<string, number> = {
  янв: 0, фев: 1, мар: 2, апр: 3, май: 4, июн: 5, июл: 6, авг: 7, сен: 8, сент: 8, окт: 9, ноя: 10, нояб: 10, дек: 11,
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

const WD_PRE = '(?:в\\s+(?:эт[уот]\\s+|следующ[уюийе]+\\s+)?|во\\s+|на\\s+|ближайш[уюийе]+\\s+)?';
const EN_WD_PRE = '(?:(?:on|next|this)\\s+)?';

const WEEKDAY_SPECS: Array<{ re: RegExp; dow: number }> = [
  ...([['понедельник', 1], ['вторник', 2], ['сред[ау]', 3], ['четверг', 4], ['пятниц[ау]', 5], ['суббот[ау]', 6], ['воскресенье', 0]] as const).map(
    ([w, dow]) => ({ re: new RegExp(`(?:^|[^\\p{L}])${WD_PRE}${w}(?=$|[^\\p{L}])`, 'iu'), dow })
  ),
  { re: /(?:^|[^\p{L}])(?:в|во|на)\s+(пн|вт|ср|чт|пт|сб|вс)\.?(?=$|[^\p{L}])/iu, dow: -1 },
  { re: /(?:^|[\s,(\[])(пн|вт|ср|чт|пт|сб|вс)\.?(?=[\s,.)\]!?;:]|$)/iu, dow: -1 },
  ...([['monday', 1], ['tuesday', 2], ['wednesday', 3], ['thursday', 4], ['friday', 5], ['saturday', 6], ['sunday', 0]] as const).map(
    ([w, dow]) => ({ re: new RegExp(`${EN_WD_PRE}\\b${w}\\b`, 'i'), dow })
  ),
  { re: new RegExp(`${EN_WD_PRE}\\b(mon|tue|tues|wed|thu|thurs|fri|sat|sun)\\.?(?=[\\s,.)\\]!?;:]|$)`, 'i'), dow: -1 },
];

const WD_WORD =
  '(?:понедельник|вторник|сред[ау]|четверг|пятниц[ау]|суббот[ау]|воскресенье|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:пн|вт|ср|чт|пт|сб|вс|mon|tue|tues|wed|thu|thurs|fri|sat|sun)\\.?)';

const COMPANION_WEEKDAY_BEFORE_RE = new RegExp(
  `(?:^|[\\s,.;:(\\[—–\\-])(?:${WD_PRE}${WD_WORD}|${EN_WD_PRE}${WD_WORD}|послезавтра|завтра|сегодня|day\\s+after\\s+tomorrow|tomorrow|today)[\\s,.;:\\-—–()\\[\\]]*$`,
  'iu'
);

const COMPANION_WEEKDAY_AFTER_RE = new RegExp(
  `^[\\s,.;:\\-—–]*(?:\\(\\s*(?:(?:в|во|на|on)\\s+)?${WD_WORD}\\s*\\)|\\[\\s*(?:(?:в|во|на|on)\\s+)?${WD_WORD}\\s*\\]|(?:(?:в|во|на|on)\\s+)?${WD_WORD})(?=$|[\\s,.;:)\\]!?\\-—–])`,
  'iu'
);

const SHORT_DOW: Record<string, number> = {
  пн: 1, вт: 2, ср: 3, чт: 4, пт: 5, сб: 6, вс: 0,
  mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thurs: 4, fri: 5, sat: 6, sun: 0,
};

const ACTION_EVENT_CUE_RE =
  /(?:^|[^\p{L}])(?:напомн\p{L}*|не\s+забыть|запис(?:ь|и|ью|ать(?:ся)?|ан\p{L}*|ал(?:ся|ась|ись)|ыва\p{L}*|уй\p{L}*|ись|ите)?|запиши|при[её]м\p{L}*|созвон\p{L}*|звонок\p{L}*|позвонить|встреч\p{L}*|митинг\p{L}*|дедлайн\p{L}*|релиз\p{L}*|вылет\p{L}*|поезд\p{L}*|рейс\p{L}*|врач\p{L}*|стоматолог\p{L}*|чистк\p{L}*|парикмахер\p{L}*|тренировк\p{L}*|стрим\p{L}*|концерт\p{L}*|экзамен\p{L}*|бронь|доставк\p{L}*|оплатить|отправить|сдать|remind|call|sync|meeting|standup|deadline|release|flight|doctor|dentist|delivery|submit)(?=$|[^\p{L}])/iu;

const EXPLICIT_REMINDER_CMD_RE =
  /^\s*(?:[-*•]\s*(?:\[[ xX]\]\s*)?)?(?:напомни(?:ть)?|не\s+забыть|запиши|запланируй|remind\s+me|schedule)\b/iu;

const PAST_REPORT_OR_BUG_CUE_RE =
  /(?:^|[^\p{L}])(?:появил(?:ся|ась|ось|ись)|случил(?:ся|ась|ось)|произош(?:ёл|ел|ла|ло|ли)|выяснил(?:ся|ась|ось)?|сломал(?:ся|ась|ось|ись)|перенести\s+нельзя|не\s+работает|не\s+сохранил(?:ся|ась|ось)|в\s+календаре\s+появил|баг(?:и|ов|а)?|ошибк[аиу]|вчера\s+(?:был|была|были|ходил|ездил|писал|записал)|appeared|happened|bug\s+report|broken)(?=$|[^\p{L}])/iu;

const VERSION_PREFIX_RE =
  /(?:верси[яию]|вер\.?|ver\.?|version|rev\.?|build|release|релиз|сборк[аиу]|патч|обновлени[ея]|update|chrome|firefox|safari|edge|opera|node(?:\.js)?|react|electron|android|ios|iphone|ipad|windows|win|macos|linux|ubuntu|python|swift|java|kotlin|docker|kapsula|v\.?)\s*$/iu;

const SHORT_DURATION_CUE_RE =
  /(?:чистк|врач|стоматолог|доктор|клиник|при[её]м|звонок|созвон|позвонить|дейли|стендап|стрижк|маникюр|call|sync|standup|daily|dentist)/iu;

function removeSpan(src: string, match: RegExpMatchArray | null): string {
  if (!match || match.index === undefined) return src;
  return `${src.slice(0, match.index)} ${src.slice(match.index + match[0].length)}`;
}

function cutSpan(src: string, match: RegExpMatchArray | null): { text: string; cutIndex: number } {
  if (!match || match.index === undefined) return { text: src, cutIndex: -1 };
  const raw = match[0];
  let start = match.index;
  if (raw.length > 1 && /^[(\[,.;:!?]/.test(raw)) start += 1;
  return { text: `${src.slice(0, start)} ${src.slice(match.index + raw.length)}`, cutIndex: start };
}

function applyMeridiem(h: number, rawMod?: string): number {
  const mod = rawMod?.toLowerCase() ?? '';
  if ((mod === 'дня' || mod === 'вечера' || mod === 'pm') && h >= 1 && h <= 11) return h + 12;
  if ((mod === 'am' || mod === 'ночи') && h === 12) return 0;
  return h;
}

function stripCompanionWeekdayAround(src: string, cutIndex: number): string {
  if (cutIndex < 0) return src;
  let left = src.slice(0, cutIndex);
  let right = src.slice(cutIndex);
  const before = left.match(COMPANION_WEEKDAY_BEFORE_RE);
  if (before && before.index !== undefined) {
    const ch = before[0][0] ?? '';
    left = `${left.slice(0, before.index)}${/^[(\[]/.test(ch) ? ch : ' '}`;
  }
  const after = right.match(COMPANION_WEEKDAY_AFTER_RE);
  if (after) right = ` ${right.slice(after[0].length)}`;
  return `${left}${right}`;
}

function parseMonthWord(rawMonth: string): number | null {
  const mText = rawMonth.toLowerCase();
  const shortHit = SHORT_MONTH_MAP[mText];
  if (shortHit !== undefined) return shortHit;
  for (const [stem, month] of MONTH_STEMS) {
    if (stem.test(mText)) return month;
  }
  return null;
}

function containsAnotherExplicitDate(text: string): boolean {
  if (/\b(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/.test(text)) return true;
  for (const m of text.matchAll(/(?:^|[^\d])(0?[1-9]|[12]\d|3[01])\s+([а-яёa-z]{3,10})\.?(?=$|[^\p{L}\d])/giu)) {
    if (m[2] && parseMonthWord(m[2]) !== null) return true;
  }
  for (const m of text.matchAll(/\b([a-z]{3,9})\.?\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?(?=$|[^\p{L}\d])/giu)) {
    if (m[1] && parseMonthWord(m[1]) !== null) return true;
  }
  for (const m of text.matchAll(/(?:^|[^\d.])(0?[1-9]|[12]\d|3[01])([./])(0?[1-9]|1[0-2])(?:[./](?:(?:19|20)\d{2}|\d{2}))?(?=$|[^\d.])/g)) {
    if (m[2] === '.' && (m[3]?.length === 1 || VERSION_PREFIX_RE.test(text.slice(0, m.index ?? 0)))) continue;
    return true;
  }
  return false;
}

function countNarrativeSentences(text: string): number {
  const sanitized = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b(?:ул|пр|пер|д|кв|каб|оф|г|обл|т\.д|т\.п|др|мин|сек|дек|нояб|окт|сент|авг|июл|июн|апр|мар|фев|янв|пн|вт|ср|чт|пт|сб|вс|mr|mrs|ms|dr|st|vs|etc)\./giu, ' ');
  return sanitized.split(/[.!?]+(?:\s+|$)/).filter((p) => p.trim().length >= 3).length;
}

function cleanExtractedTitle(raw: string): string {
  let s = (raw || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  s = s
    .replace(/^[-*•]\s*(?:\[[ xX]\]\s*)?/, '')
    .replace(/^(?:привет|добрый\s+(?:день|вечер)|здравствуйте|hi|hello|hey)[,!.\s]*/iu, '')
    .replace(/^(?:напомина(?:ю|ем)[,\s]*(?:что\s+)?|вы\s+записан[аы]?\s+на\s+|записан[аы]?\s+на\s+|reminder[:\s]*)/iu, '')
    .replace(/^(?:напомни(?:ть)?(?:\s+мне)?|не\s+забыть|запиши|событие|remind\s+me(?:\s+to)?|schedule|event)\s*[:—-]?\s*/iu, '')
    .replace(/\(\s*[,.;:\-—–]*\s*\)/g, ' ')
    .replace(/\[\s*[,.;:\-—–]*\s*\]/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[,;:\-—–]+\s*([.!?])/g, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/([.!?])\s*[,;:]+/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.—–\-()\[\]\/]+/, '')
    .trim();

  let prev = '';
  while (s !== prev) {
    prev = s;
    s = s
      .replace(/[\s,;:.—–\-]+(?:в|во|на|с|по|к|около|at|on|for|around|from|to)$/iu, '')
      .replace(/[\s,;—–:\-]+$/, '')
      .replace(/^[\s,;:.—–\-]+/, '')
      .trim();
  }

  if (!s || s.length < 2) return '';
  return truncateTitle(s.charAt(0).toUpperCase() + s.slice(1), 84);
}

export function parseRussianEvent(
  rawText: string,
  nowMs = Date.now(),
  fallbackDayMs?: number,
  locale: AppLocale = 'ru'
): ParsedRussianEvent | null {
  const input = (rawText || '').trim();
  if (!input || input.length < 3 || /^https?:\/\/\S+$/i.test(input)) return null;

  const base = new Date(nowMs);
  let remaining = input;

  let hour = 10;
  let minute = 0;
  let hasExplicitTime = false;
  let endHour: number | null = null;
  let endMinute: number | null = null;
  let hasEndTime = false;
  let explicitDurationMin: number | null = null;
  let explicitYear: number | null = null;
  let explicitMonth: number | null = null;
  let explicitDay: number | null = null;
  let resolvedDate: Date | null = null;
  let isRelativeOffset = false;
  let isNamedDay = false;
  let isWeekday = false;

  // 1. Call/meeting URL
  let location = '';
  const callLinkMatch = remaining.match(
    /https?:\/\/(?:[\w.-]*zoom\.us|meet\.google\.com|teams\.microsoft\.com|telemost\.yandex\.\w+|t\.me\/\+)\S+/i
  );
  if (callLinkMatch) {
    location = callLinkMatch[0].replace(/[),.;]+$/, '');
    remaining = removeSpan(remaining, callLinkMatch);
  }

  // 2. Time ranges & explicit times
  const rangeMatch = remaining.match(
    /(?:^|[^\d])(?:(?:с|from)\s+)?([01]?\d|2[0-3])([:.])([0-5]\d)\s*(?:-|–|—|до|to)\s*([01]?\d|2[0-3])([:.])([0-5]\d)(?!\d)/iu
  );
  const rangeValid =
    Boolean(rangeMatch) &&
    !(rangeMatch![2] === '.' && rangeMatch![5] === '.' && VERSION_PREFIX_RE.test(remaining.slice(0, rangeMatch!.index ?? 0)));
  if (rangeMatch && rangeValid) {
    hour = Number(rangeMatch[1]);
    minute = Number(rangeMatch[3]);
    endHour = Number(rangeMatch[4]);
    endMinute = Number(rangeMatch[6]);
    hasExplicitTime = true;
    hasEndTime = true;
    remaining = cutSpan(remaining, rangeMatch).text;
  } else {
    const colonTime = remaining.match(
      /(?:^|[^\d])(?:(?:в|во|к|около|at|around)\s*)?([01]?\d|2[0-3]):([0-5]\d)(?:\s*(утра|дня|вечера|ночи|am|pm))?(?!\d)/iu
    );
    const dotPrefixedTime = !colonTime
      ? remaining.match(
          /(?:^|[^\d])(?:в|во|к|около|at|around)\s+([01]?\d|2[0-3])\.([0-5]\d)(?:\s*(утра|дня|вечера|ночи|am|pm))?(?!\d)/iu
        )
      : null;

    let bareDotTime: RegExpMatchArray | null = null;
    if (!colonTime && !dotPrefixedTime) {
      const cand = remaining.match(
        /(?:^|[^\d.$€₽])([01]?\d|2[0-3])\.(00|[1-5]\d)(?:\s*(утра|дня|вечера|ночи|am|pm))?(?=$|[^\d.])/iu
      );
      if (cand?.[1] && cand[2] && (cand[2] === '00' || Number(cand[2]) > 12)) {
        const idx = cand.index ?? 0;
        const following = remaining.slice(idx + cand[0].length);
        const isUnit = /^\s*(?:₽|\$|€|руб\p{L}*|р\.|usd|eur|%|процент\p{L}*|кг|г\b|м\b|см|мм|км|л\b|шт|px|mb|gb|kb|tb|hz|ghz|fps|ms|sec)/iu.test(following);
        if (!VERSION_PREFIX_RE.test(remaining.slice(0, idx + 1)) && !isUnit) {
          bareDotTime = cand;
        }
      }
    }

    const hitTime = colonTime || dotPrefixedTime || bareDotTime;
    if (hitTime) {
      hour = applyMeridiem(Number(hitTime[1]), hitTime[3]);
      minute = Number(hitTime[2]);
      hasExplicitTime = true;
      remaining = cutSpan(remaining, hitTime).text;
    } else {
      const wordTime = remaining.match(
        /(?:^|[^\p{L}\d])(?:(?:в|во|at|around)\s+(?:(\d{1,2})\s*(утра|дня|вечера|ночи|час\p{L}*|am|pm)?|полдень|noon)|(\d{1,2})\s*(am|pm))(?=$|[^\p{L}\d])/iu
      );
      if (wordTime) {
        if (/полдень|noon/i.test(wordTime[0])) {
          hour = 12;
          minute = 0;
          hasExplicitTime = true;
          remaining = cutSpan(remaining, wordTime).text;
        } else {
          const rawH = wordTime[1] || wordTime[3];
          const rawMod = wordTime[2] || wordTime[4];
          if (rawH) {
            const candidateH = Number(rawH);
            const after = remaining.slice((wordTime.index ?? 0) + wordTime[0].length);
            const isCountUnit = /^\s*(?:клик|этап|шаг|раз|пункт|раздел|уровн|режим|ряд|сло[йев]|человек|дн|недел|мес|год|лет|процент|click|step|item|day|week|month|year|percent)/iu.test(after);
            if (candidateH >= 0 && candidateH <= 23 && (Boolean(rawMod) || !isCountUnit)) {
              hour = applyMeridiem(candidateH, rawMod);
              minute = 0;
              hasExplicitTime = true;
              remaining = cutSpan(remaining, wordTime).text;
            }
          }
        }
      }
    }
  }

  // 3. Explicit duration
  const halfHourDur = remaining.match(/(?:^|[^\p{L}])(?:на\s+полчаса|for\s+half\s+an\s+hour)(?=$|[^\p{L}])/iu);
  if (halfHourDur) {
    explicitDurationMin = 30;
    hasEndTime = true;
    remaining = cutSpan(remaining, halfHourDur).text;
  } else {
    const durMatch = remaining.match(
      /(?:^|[^\p{L}])(?:на|for)\s+(\d+(?:[.,]\d+)?)\s*(мин\p{L}*|час\p{L}*|minutes?|mins?|hours?|hrs?|[мчmh](?=$|[^\p{L}\d]))/iu
    );
    if (durMatch?.[1] && durMatch[2]) {
      const val = Number(durMatch[1].replace(',', '.'));
      if (Number.isFinite(val) && val > 0 && val <= 720) {
        explicitDurationMin = /^[мm]/i.test(durMatch[2]) ? Math.round(val) : Math.round(val * 60);
        hasEndTime = true;
        remaining = cutSpan(remaining, durMatch).text;
      }
    }
  }

  // 4. Relative offsets
  const relMatch = remaining.match(
    /(?:^|[^\p{L}])(?:через|in)\s+(\d+(?:[.,]\d+)?|пол(?:часа)?|одн[уо]?|пару|an?|half\s+an?)?\s*(минут[уы]?|мин|час(?:а|ов)?|ч(?=$|[^\p{L}])|д(?:ень|ня|ней)|недел[юи]|minutes?|mins?|hours?|hrs?|days?|weeks?)(?=$|[^\p{L}])/iu
  );
  if (relMatch) {
    isRelativeOffset = true;
    const rawQty = (relMatch[1] || '1').toLowerCase().replace(',', '.');
    const qty =
      rawQty.startsWith('пол') || rawQty.startsWith('half')
        ? 0.5
        : rawQty.startsWith('пар')
          ? 2
          : rawQty.startsWith('одн') || rawQty === 'a' || rawQty === 'an'
            ? 1
            : Number(rawQty) || 1;
    const unit = (relMatch[2] || '').toLowerCase();
    if (unit.startsWith('мин') || unit.startsWith('min')) {
      const target = new Date(nowMs + Math.round(qty * 60_000));
      resolvedDate = target;
      hour = target.getHours();
      minute = target.getMinutes();
      hasExplicitTime = true;
    } else if (unit.startsWith('ч') || unit.startsWith('h')) {
      const target = new Date(nowMs + Math.round(qty * 3_600_000));
      resolvedDate = target;
      if (!hasExplicitTime) {
        hour = target.getHours();
        minute = target.getMinutes();
        hasExplicitTime = true;
      }
    } else if (unit.startsWith('д') || unit.startsWith('d')) {
      resolvedDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + Math.round(qty), hour, minute, 0, 0);
    } else if (unit.startsWith('нед') || unit.startsWith('w')) {
      resolvedDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + Math.round(qty * 7), hour, minute, 0, 0);
    }
    remaining = cutSpan(remaining, relMatch).text;
  }

  // 5. Explicit Month-Name dates (ALWAYS before weekdays! Scans all candidates so "Dec 22 Product" or "3 билета 22 декабря" never false-fails)
  if (!resolvedDate) {
    let hitMonth: { match: RegExpMatchArray; day: number; month: number; year: number | null } | null = null;
    for (const m of remaining.matchAll(
      /(?:^|[^\d])(?:(?:на|on)\s+)?(0?[1-9]|[12]\d|3[01])\s+([а-яёa-z]{3,10})\.?(?:\s*((?:19|20)\d{2}))?(?=$|[^\p{L}\d])/giu
    )) {
      const fm = m[2] ? parseMonthWord(m[2]) : null;
      if (m[1] && fm !== null) {
        hitMonth = { match: m, day: Number(m[1]), month: fm, year: m[3] ? Number(m[3]) : null };
        break;
      }
    }
    if (!hitMonth) {
      for (const m of remaining.matchAll(
        /(?:^|[^\p{L}\d])(?:(?:on|for)\s+)?([a-z]{3,9})\.?\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?(?:,?\s*((?:19|20)\d{2}))?(?=$|[^\p{L}\d])/giu
      )) {
        const fm = m[1] ? parseMonthWord(m[1]) : null;
        if (m[2] && fm !== null) {
          hitMonth = { match: m, day: Number(m[2]), month: fm, year: m[3] ? Number(m[3]) : null };
          break;
        }
      }
    }
    if (hitMonth) {
      explicitDay = hitMonth.day;
      explicitMonth = hitMonth.month;
      explicitYear = hitMonth.year;
      const removed = cutSpan(remaining, hitMonth.match);
      remaining = stripCompanionWeekdayAround(removed.text, removed.cutIndex);
    }
  }

  // 6. Explicit Numeric dates (ALWAYS before weekdays!)
  if (!resolvedDate && explicitMonth === null) {
    const isoMatch = remaining.match(/(?:^|[^\d])(?:(?:на|on)\s+)?((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?=$|[^\d])/iu);
    const dmyMatch = !isoMatch
      ? remaining.match(/(?:^|[^\d.])(?:(?:на|on)\s+)?(0?[1-9]|[12]\d|3[01])([./])(0?[1-9]|1[0-2])(?:[./]((?:19|20)\d{2}|\d{2}))?(?=$|[^\d.])/iu)
      : null;
    if (isoMatch) {
      explicitYear = Number(isoMatch[1]);
      explicitMonth = Number(isoMatch[2]) - 1;
      explicitDay = Number(isoMatch[3]);
      const removed = cutSpan(remaining, isoMatch);
      remaining = stripCompanionWeekdayAround(removed.text, removed.cutIndex);
    } else if (dmyMatch?.[1] && dmyMatch[2] && dmyMatch[3]) {
      const sep = dmyMatch[2];
      const rawMonth = dmyMatch[3];
      const rawY = dmyMatch[4];
      const dateToken = `${dmyMatch[1]}${sep}${rawMonth}${rawY ? `${sep}${rawY}` : ''}`;
      const preceding = remaining.slice(0, (dmyMatch.index ?? 0) + Math.max(0, dmyMatch[0].lastIndexOf(dateToken)));
      const isBareDecimal = sep === '.' && !rawY && (rawMonth.length === 1 || VERSION_PREFIX_RE.test(preceding));
      if (!isBareDecimal) {
        explicitDay = Number(dmyMatch[1]);
        explicitMonth = Number(rawMonth) - 1;
        if (rawY) explicitYear = rawY.length === 2 ? 2000 + Number(rawY) : Number(rawY);
        const removed = cutSpan(remaining, dmyMatch);
        remaining = stripCompanionWeekdayAround(removed.text, removed.cutIndex);
      }
    }
  }

  // 7. Named days
  if (!resolvedDate && explicitMonth === null) {
    const namedDay = remaining.match(
      /(?:^|[^\p{L}\d])(?:(?:на|on)\s+)?(послезавтра|завтра|сегодня|day\s+after\s+tomorrow|tomorrow|today)(?=$|[^\p{L}\d])/iu
    );
    if (namedDay?.[1]) {
      const tok = namedDay[1].toLowerCase().replace(/\s+/g, ' ');
      const addDays = tok === 'послезавтра' || tok === 'day after tomorrow' ? 2 : tok === 'завтра' || tok === 'tomorrow' ? 1 : 0;
      isNamedDay = true;
      resolvedDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays, hour, minute, 0, 0);
      remaining = cutSpan(remaining, namedDay).text;
    }
  }

  // 8. Standalone Weekdays (only if no explicit date or named day)
  if (!resolvedDate && explicitMonth === null) {
    for (const spec of WEEKDAY_SPECS) {
      const m = remaining.match(spec.re);
      if (!m) continue;
      const dow = spec.dow === -1 && m[1] ? (SHORT_DOW[m[1].toLowerCase()] ?? -1) : spec.dow;
      if (dow >= 0) {
        isWeekday = true;
        let delta = (dow - base.getDay() + 7) % 7;
        const explicitNext = /следующ|next/iu.test(m[0]);
        if (delta === 0) {
          if (explicitNext || (hasExplicitTime && hour * 60 + minute <= base.getHours() * 60 + base.getMinutes())) delta = 7;
        } else if (explicitNext && delta < 7) {
          delta += 7;
        }
        resolvedDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta, hour, minute, 0, 0);
        remaining = cutSpan(remaining, m).text;
        break;
      }
    }
  }

  const allDayPhrase = remaining.match(/(?:^|[^\p{L}])(?:на\s+)?(?:весь\s+день|all[\s-]day)(?=$|[^\p{L}])/iu);
  if (allDayPhrase) remaining = cutSpan(remaining, allDayPhrase).text;

  // 9. Venue/address
  if (!location) {
    const addrMatch = remaining.match(
      /(?:^|[\s,;(])(?:по\s+адресу|адрес|место|локация|клиника|офис|каб\.?|location|venue|address|room|clinic|office)\s*[:—-]?\s*([^\n;,]+)/iu
    );
    if (addrMatch?.[1]) {
      location = addrMatch[1].replace(/[.,]+$/, '').trim().slice(0, 100);
      remaining = removeSpan(remaining, addrMatch);
    } else {
      const streetMatch = remaining.match(
        /(?:^|[\s,])(?:на\s+(?:ул\.?\s*)?|по\s+|ул\.?\s+|пр-т\.?\s+|пр\.?\s+)([А-ЯЁ][а-яё]{2,}(?:\s+[А-ЯЁ]?[а-яё]+)?\s+\d+[а-яА-Я0-9/\-]*)/u
      );
      if (streetMatch?.[1]) {
        location = streetMatch[1].trim().slice(0, 100);
        remaining = removeSpan(remaining, streetMatch);
      }
    }
  }

  if (!resolvedDate && explicitMonth !== null && explicitDay !== null) {
    if (explicitDay < 1 || explicitMonth < 0 || explicitMonth > 11) return null;
    let yr = explicitYear ?? base.getFullYear();
    const candidate = new Date(yr, explicitMonth, explicitDay, hour, minute, 0, 0);
    if (candidate.getFullYear() !== yr || candidate.getMonth() !== explicitMonth || candidate.getDate() !== explicitDay) return null;
    if (!explicitYear && candidate.getTime() < nowMs - 2 * 86_400_000) yr += 1;
    const finalDate = new Date(yr, explicitMonth, explicitDay, hour, minute, 0, 0);
    if (finalDate.getFullYear() !== yr || finalDate.getMonth() !== explicitMonth || finalDate.getDate() !== explicitDay) return null;
    resolvedDate = finalDate;
  }

  if (!resolvedDate && fallbackDayMs !== undefined) {
    const fb = new Date(fallbackDayMs);
    resolvedDate = new Date(fb.getFullYear(), fb.getMonth(), fb.getDate(), hour, minute, 0, 0);
  }
  if (!resolvedDate) return null;

  const allDay = (Boolean(allDayPhrase) && !hasExplicitTime) || (!hasExplicitTime && fallbackDayMs === undefined);
  const startDate = allDay
    ? new Date(resolvedDate.getFullYear(), resolvedDate.getMonth(), resolvedDate.getDate(), 0, 0, 0, 0)
    : resolvedDate;
  const startAt = startDate.getTime();

  let durationMin = explicitDurationMin ?? 60;
  let endAt: number;
  if (allDay) {
    durationMin = 1440;
    endAt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 23, 59, 59, 0).getTime();
  } else if (hasEndTime && endHour !== null && endMinute !== null) {
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), endHour, endMinute, 0, 0);
    if (endDate.getTime() <= startAt) endDate.setDate(endDate.getDate() + 1);
    endAt = endDate.getTime();
    durationMin = Math.max(15, Math.round((endAt - startAt) / 60_000));
  } else if (explicitDurationMin) {
    endAt = startAt + explicitDurationMin * 60_000;
  } else {
    durationMin = SHORT_DURATION_CUE_RE.test(input) ? 30 : 60;
    endAt = startAt + durationMin * 60_000;
  }

  const extractedTitle = cleanExtractedTitle(remaining);
  const title = extractedTitle || (locale === 'en' ? 'Event' : 'Событие');
  const hasActionCue = ACTION_EVENT_CUE_RE.test(input);
  const hasExplicitDate = explicitMonth !== null && explicitDay !== null;
  const hasValidYear = explicitYear === null || explicitYear >= base.getFullYear();
  const hasExplicitReminderCmd = EXPLICIT_REMINDER_CMD_RE.test(input);
  const sentenceCount = countNarrativeSentences(input);
  const looksLikeDateRange =
    sentenceCount <= 1 && /(?:(?:^|\s)с\s+\d{1,2}.*\s+(?:по|до)\s+\d{1,2}|from\s+.*\s+to\s+)/iu.test(input);
  const looksLikeNewsOrArticle =
    input.length > 420 ||
    /(?:опубликовано|подписаться|читать далее|выш(?:ел|ла|ли)|выпустил\p{L}*|анонсировал\p{L}*|состоял(?:ся|ась|ось)|http\S+.*\n.*http)/iu.test(input);
  const isNoisyProseNote =
    fallbackDayMs === undefined &&
    (looksLikeNewsOrArticle ||
      (hasExplicitDate && containsAnotherExplicitDate(remaining) && !looksLikeDateRange) ||
      (!hasExplicitReminderCmd && PAST_REPORT_OR_BUG_CUE_RE.test(input)) ||
      (!hasExplicitReminderCmd && sentenceCount >= 3));

  const isEventIntent =
    !isNoisyProseNote &&
    hasValidYear &&
    (isRelativeOffset ||
      fallbackDayMs !== undefined ||
      (input.length <= 240 &&
        (hasExplicitTime ||
          hasActionCue ||
          ((hasExplicitDate || isWeekday || isNamedDay) && extractedTitle.length >= 2))));

  const datePart = startDate.toLocaleDateString(locale === 'en' ? 'en-US' : 'ru-RU', {
    day: 'numeric',
    month: 'short',
  });
  const timePart = `${String(startDate.getHours()).padStart(2, '0')}:${String(startDate.getMinutes()).padStart(2, '0')}`;
  const allDaySuffix = locale === 'en' ? ' (all day)' : ' (весь день)';
  const label = allDay ? `${datePart}${allDaySuffix}` : `${datePart}, ${timePart}`;

  return {
    title,
    startAt,
    endAt,
    allDay,
    hasEndTime,
    durationMin,
    location,
    notes: input.length > title.length + 12 ? input : '',
    label,
    isEventIntent,
  };
}
