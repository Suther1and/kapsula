import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  testId?: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (val: T) => void;
  options: Array<SegmentedOption<T>>;
  size?: 'xs' | 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
}

interface ThumbRect {
  left: number;
  width: number;
  ready: boolean;
  animate: boolean;
}

/**
 * Local-coordinate segmented control: the active thumb is positioned strictly relative
 * to its own tablist container and animates ONLY when `value` changes — so switching
 * sections or resizing the window never causes the pill to fly across the screen.
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'sm',
  fullWidth = false,
  className = '',
}: SegmentedControlProps<T>) {
  const prefersReduced = useReducedMotion();
  const listRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const prevValueRef = useRef<T>(value);
  const [thumb, setThumb] = useState<ThumbRect>({ left: 0, width: 0, ready: false, animate: false });

  const measureActive = useCallback(
    (shouldAnimate: boolean) => {
      const btn = btnRefs.current.get(value);
      if (!btn) return;
      const nextLeft = Math.round(btn.offsetLeft);
      const nextWidth = Math.round(btn.offsetWidth);
      // A resize observation with unchanged geometry must not cancel a running slide.
      setThumb((prev) =>
        prev.ready && prev.left === nextLeft && prev.width === nextWidth
          ? prev
          : { left: nextLeft, width: nextWidth, ready: true, animate: shouldAnimate && !prefersReduced }
      );
    },
    [value, prefersReduced]
  );

  useLayoutEffect(() => {
    const valueChanged = prevValueRef.current !== value;
    prevValueRef.current = value;
    measureActive(valueChanged);
  }, [value, options, size, fullWidth, measureActive]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureActive(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureActive]);

  return (
    <div
      ref={listRef}
      role="tablist"
      className={`relative ${fullWidth ? 'flex w-full' : 'inline-flex'} items-center k-segments rounded-[11px] bg-[var(--k-seg-track-bg)] gap-0.5 p-[3px] ${className}`}
    >
      {thumb.ready ? (
        <span
          aria-hidden="true"
          data-testid="segmented-thumb"
          style={{
            transform: `translate3d(${thumb.left}px, 0, 0)`,
            width: `${thumb.width}px`,
            transition: thumb.animate
              ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), width 220ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
          }}
          className="pointer-events-none absolute top-[3px] bottom-[3px] left-0 rounded-[8px] bg-[var(--k-seg-thumb-bg)] shadow-[var(--k-seg-thumb-shadow)]"
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.value === value;
        const iconOnly = !opt.label;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              if (el) btnRefs.current.set(opt.value, el);
              else btnRefs.current.delete(opt.value);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={opt.testId}
            aria-label={opt.ariaLabel || (iconOnly ? opt.title || opt.value : undefined)}
            title={opt.title || opt.ariaLabel}
            onClick={() => onChange(opt.value)}
            className={`group relative ${fullWidth ? 'flex-1' : ''} inline-flex items-center justify-center rounded-[8px] font-medium whitespace-nowrap cursor-pointer select-none transition-colors duration-[150ms] ease-[var(--k-ease-out)] ${
              size === 'xs'
                ? iconOnly
                  ? 'h-[26px] w-[26px] text-[11.5px]'
                  : 'h-[26px] px-2 text-[11.5px]'
                : size === 'sm'
                  ? iconOnly
                    ? 'h-[28px] w-[28px] text-[12.5px]'
                    : 'h-[28px] px-2.5 text-[12.5px]'
                  : iconOnly
                    ? 'h-8 w-8 text-[13px]'
                    : 'h-8 px-3 text-[13px]'
            } ${
              active
                ? 'text-[var(--k-ink-primary)]'
                : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)]'
            }`}
          >
            <span
              className={`relative z-10 inline-flex items-center justify-center gap-1 transition-transform duration-[100ms] ease-[var(--k-ease-out)] ${
                active ? '' : 'group-active:scale-[0.97]'
              }`}
            >
              {opt.icon ? (
                <span className={`shrink-0 transition-colors duration-[130ms] ${active ? 'text-[var(--k-accent)]' : ''}`}>
                  {opt.icon}
                </span>
              ) : null}
              {opt.label ? <span>{opt.label}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
