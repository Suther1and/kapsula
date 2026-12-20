import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarBlank,
  CalendarCheck,
  Clock,
  MapPin,
  Plus,
  Sparkle,
} from '@phosphor-icons/react';
import { useI18n } from '@shared/i18n/react';
import { tCal, type CalendarExtraKey } from '@shared/i18n/calendar-extra';
import { buildQuickRescheduleOptions } from '@shared/calendar-reschedule';
import { parseRussianEvent } from '@shared/russian-event-parser';
import { PopoverSurface } from '../ui/PopoverSurface';

const QUICK_COLORS = ['#E86A33', '#10B981', '#3B82F6', '#A855F7', '#F59E0B', '#EF4444'];
const QUICK_TIME_PRESETS = ['09:00', '11:00', '14:00', '18:00', '19:00'] as const;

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

function toLocalDateStr(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface CalendarQuickCreatePayload {
  title: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
  hasEndTime: boolean;
  location: string;
  notes: string;
  color: string;
}

interface CalendarQuickCreatePopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  day: Date;
  trigger: React.ReactElement;
  onCreate: (payload: CalendarQuickCreatePayload) => Promise<void>;
  onOpenFullEditor: (draft: {
    rawText: string;
    day: Date;
    selectedTime: string | null;
    allDay: boolean;
    color: string;
  }) => void;
}

export const CalendarQuickCreatePopover: React.FC<CalendarQuickCreatePopoverProps> = ({
  open,
  onOpenChange,
  day,
  trigger,
  onCreate,
  onOpenFullEditor,
}) => {
  const { t, locale, dateLocale } = useI18n();
  const [text, setText] = useState('');
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [allDay, setAllDay] = useState(false);
  const [color, setColor] = useState('#E86A33');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    setSelectedTime(null);
    setAllDay(false);
    setColor('#E86A33');
    setSubmitting(false);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open, day]);

  const parsed = useMemo(() => {
    const clean = text.trim();
    if (clean.length < 2) return null;
    return parseRussianEvent(clean, Date.now(), day.getTime(), locale);
  }, [text, day, locale]);

  const dayHeading = useMemo(() => {
    const raw = day.toLocaleDateString(dateLocale, {
      day: 'numeric',
      month: 'long',
      weekday: 'short',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [day, dateLocale]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      const hasExplicitTimeInText =
        /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/.test(clean) ||
        /(?:^|[^\p{L}\d])(?:в|at|around)\s+\d{1,2}/iu.test(clean);

      if (parsed && (hasExplicitTimeInText || (!selectedTime && !allDay))) {
        let startAt = parsed.startAt;
        let endAt = parsed.endAt;
        let resolvedAllDay = parsed.allDay;
        let resolvedHasEndTime = parsed.hasEndTime;

        if (!hasExplicitTimeInText && !allDay && !selectedTime) {
          // Default quick-create on day without explicit time: all-day if parsed says allDay, else 10:00
          resolvedAllDay = parsed.allDay;
        }
        await onCreate({
          title: parsed.title || clean,
          startAt,
          endAt,
          allDay: resolvedAllDay,
          hasEndTime: resolvedHasEndTime,
          location: parsed.location || '',
          notes: parsed.notes || '',
          color,
        });
      } else {
        const base = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0);
        if (allDay || !selectedTime) {
          const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 0);
          await onCreate({
            title: clean,
            startAt: base.getTime(),
            endAt: end.getTime(),
            allDay: true,
            hasEndTime: false,
            location: '',
            notes: '',
            color,
          });
        } else {
          const [h = 10, m = 0] = selectedTime.split(':').map(Number);
          base.setHours(h, m, 0, 0);
          await onCreate({
            title: clean,
            startAt: base.getTime(),
            endAt: base.getTime() + 3_600_000,
            allDay: false,
            hasEndTime: true,
            location: '',
            notes: '',
            color,
          });
        }
      }
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PopoverSurface
      open={open}
      onOpenChange={onOpenChange}
      align="start"
      side="bottom"
      widthClass="w-[312px]"
      trigger={trigger}
    >
      <form
        data-testid="calendar-quick-create-popover"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--k-ink-primary)] min-w-0">
            <CalendarBlank weight="fill" className="w-3.5 h-3.5 shrink-0" style={{ color }} />
            <span className="truncate">{dayHeading}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {QUICK_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={t('nav.pickColor', { hex })}
                onClick={() => setColor(hex)}
                className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                  color === hex ? 'scale-125 ring-2 ring-[var(--k-ink-primary)]/40' : 'opacity-65 hover:opacity-100'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div className="relative">
          <Sparkle
            weight="fill"
            className="w-3.5 h-3.5 text-[var(--k-accent)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            data-testid="calendar-quick-create-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={tCal(locale, 'cal.quickPop.placeholder')}
            className="w-full h-9 pl-8 pr-3 rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] text-[13px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none focus:border-[var(--k-border-focus)]"
          />
        </div>

        {parsed && text.trim().length >= 2 ? (
          <div
            data-testid="calendar-quick-create-preview"
            className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[var(--k-accent-soft)]/60 border border-[var(--k-accent)]/20 text-[11px]"
          >
            <span className="k-mono font-semibold text-[var(--k-accent)]">{parsed.label}</span>
            <span className="text-[var(--k-ink-primary)] font-medium truncate max-w-[165px]">
              {parsed.title}
            </span>
            {parsed.location ? (
              <span className="inline-flex items-center gap-0.5 text-[var(--k-ink-secondary)] truncate max-w-[140px]">
                <MapPin className="w-3 h-3 shrink-0" />
                {parsed.location}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-1">
          <div className="text-[10.5px] font-medium text-[var(--k-ink-muted)] inline-flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {tCal(locale, 'cal.quickPop.timePresets')}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setAllDay((v) => !v);
                setSelectedTime(null);
              }}
              className={`k-interactive h-6.5 px-2 rounded-lg border text-[11px] font-medium cursor-pointer ${
                allDay
                  ? 'bg-[var(--k-accent-soft)] border-[var(--k-accent)]/45 text-[var(--k-accent)]'
                  : 'bg-[var(--k-bg-surface-2)] border-[var(--k-border-hairline)] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)]'
              }`}
            >
              {t('common.allDay')}
            </button>
            {QUICK_TIME_PRESETS.map((preset) => {
              const active = !allDay && selectedTime === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAllDay(false);
                    setSelectedTime((prev) => (prev === preset ? null : preset));
                  }}
                  className={`k-interactive k-mono h-6.5 px-2 rounded-lg border text-[11px] font-medium cursor-pointer ${
                    active
                      ? 'bg-[var(--k-accent-soft)] border-[var(--k-accent)]/45 text-[var(--k-accent)]'
                      : 'bg-[var(--k-bg-surface-2)] border-[var(--k-border-hairline)] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)]'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--k-border-hairline)]">
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onOpenFullEditor({ rawText: text.trim(), day, selectedTime, allDay, color });
            }}
            className="k-interactive text-[11.5px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer"
          >
            {tCal(locale, 'cal.quickPop.fullEditor')}
          </button>
          <button
            type="submit"
            data-testid="calendar-quick-create-submit"
            disabled={!text.trim() || submitting}
            className="k-interactive h-7.5 px-3 rounded-lg bg-[var(--k-accent)] hover:bg-[var(--k-accent-hover)] text-[var(--k-ink-on-accent)] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <Plus weight="bold" className="w-3.5 h-3.5" />
            <span>{tCal(locale, 'cal.quickPop.createBtn')}</span>
          </button>
        </div>
      </form>
    </PopoverSurface>
  );
};

interface CalendarQuickReschedulePopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentStartAt: number;
  trigger: React.ReactElement;
  onReschedule: (targetDay: Date) => Promise<void> | void;
}

export const CalendarQuickReschedulePopover: React.FC<CalendarQuickReschedulePopoverProps> = ({
  open,
  onOpenChange,
  currentStartAt,
  trigger,
  onReschedule,
}) => {
  const { locale, dateLocale } = useI18n();
  const [dateVal, setDateVal] = useState(() => toLocalDateStr(currentStartAt));

  useEffect(() => {
    if (open) {
      setDateVal(toLocalDateStr(currentStartAt));
    }
  }, [open, currentStartAt]);

  const options = useMemo(
    () => buildQuickRescheduleOptions(currentStartAt),
    [currentStartAt]
  );

  const pickDay = async (target: Date) => {
    onOpenChange(false);
    await onReschedule(target);
  };

  return (
    <PopoverSurface
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      side="bottom"
      widthClass="w-[244px]"
      trigger={trigger}
    >
      <div
        data-testid="calendar-quick-reschedule-popover"
        onClick={(e) => e.stopPropagation()}
        className="space-y-2.5"
      >
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--k-ink-primary)]">
          <CalendarCheck weight="fill" className="w-3.5 h-3.5 text-[var(--k-accent)]" />
          <span>{tCal(locale, 'cal.shift.title')}</span>
        </div>

        <div className="space-y-1">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`quick-shift-${opt.id}`}
              onClick={() => void pickDay(opt.targetDay)}
              className="k-interactive w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--k-bg-surface-2)]/70 hover:bg-[var(--k-accent-soft)] text-[12px] text-[var(--k-ink-primary)] hover:text-[var(--k-accent)] cursor-pointer transition-colors"
            >
              <span className="font-medium">{tCal(locale, SHIFT_LABEL_KEYS[opt.id])}</span>
              <span className="k-mono text-[10.5px] text-[var(--k-ink-muted)]">
                {opt.targetDay.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })}
              </span>
            </button>
          ))}
        </div>

        <div className="pt-2 border-t border-[var(--k-border-hairline)] space-y-1">
          <label className="text-[10.5px] font-medium text-[var(--k-ink-muted)] block">
            {tCal(locale, 'cal.shift.pickDate')}
          </label>
          <input
            type="date"
            data-testid="quick-shift-date-input"
            value={dateVal}
            onChange={(e) => {
              const nextVal = e.target.value;
              setDateVal(nextVal);
              if (/^\d{4}-\d{2}-\d{2}$/.test(nextVal)) {
                const parsed = new Date(`${nextVal}T00:00:00`);
                if (Number.isFinite(parsed.getTime())) {
                  void pickDay(parsed);
                }
              }
            }}
            className="w-full h-8 rounded-lg border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] px-2.5 text-[12px] text-[var(--k-ink-primary)] outline-none focus:border-[var(--k-border-focus)]"
          />
        </div>
      </div>
    </PopoverSurface>
  );
};
