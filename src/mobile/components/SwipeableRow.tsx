import React, { useEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { mobileBridge } from '../native/bridge';
import { SPRING_SONA } from './motion-primitives';

export interface SwipeActionConfig {
  label: string;
  icon: React.ReactNode;
  bgClass: string;
  textClass?: string;
  tone?: 'accent' | 'success' | 'danger';
  onTrigger: () => void;
}

interface SwipeableRowProps {
  children: React.ReactNode;
  leftAction?: SwipeActionConfig; // revealed when swiping RIGHT (dx > 0)
  rightAction?: SwipeActionConfig; // revealed when swiping LEFT (dx < 0)
  onLongPress?: () => void;
  disabled?: boolean;
  className?: string;
}

const SWIPE_LOCK_PX = 14;
const SWIPE_TRIGGER_PX = 80;
const SWIPE_MAX_PX = 116;
const SWIPE_VELOCITY_TRIGGER_PX_PER_MS = 0.45;
const SWIPE_VELOCITY_MIN_DIST_PX = 42;
const LONG_PRESS_MS = 430;
const ANDROID_EDGE_GUARD_PX = 24;

function isInsideInteractiveHorizontalChild(target: EventTarget | null, boundary: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== boundary) {
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || node.getAttribute('role') === 'slider') {
      return true;
    }
    if (node.scrollWidth > node.clientWidth + 6) {
      const style = window.getComputedStyle(node);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function resolveActionSurface(action: SwipeActionConfig): {
  style?: React.CSSProperties;
  className: string;
} {
  const inferredTone =
    action.tone ??
    (action.bgClass.includes('--k-danger')
      ? 'danger'
      : action.bgClass.includes('--k-emerald')
        ? 'success'
        : action.bgClass.includes('--k-accent')
          ? 'accent'
          : null);

  if (inferredTone === 'danger') {
    return {
      style: {
        background: 'color-mix(in srgb, var(--k-danger) 16%, var(--well))',
        color: 'var(--k-danger)',
      },
      className: '',
    };
  }
  if (inferredTone === 'success') {
    return {
      style: {
        background: 'color-mix(in srgb, var(--k-emerald) 16%, var(--well))',
        color: 'var(--k-emerald)',
      },
      className: '',
    };
  }
  if (inferredTone === 'accent') {
    return {
      style: {
        background: 'color-mix(in srgb, var(--k-accent) 16%, var(--well))',
        color: 'var(--k-accent)',
      },
      className: '',
    };
  }

  return {
    className: `${action.bgClass} ${action.textClass ?? 'text-white'}`,
  };
}

/**
 * 60fps spring-driven mobile swipeable row + long-press trigger with Android & Fold safety:
 * - Drives horizontal translation purely through MotionValue (zero React re-renders during drag).
 * - Uses velocity-aware Sona spring release/snapback (interrupted cleanly on re-grab).
 * - Preserves vertical scrolling via `touch-action: pan-y` and ignores edge-back zones.
 * - Never fires actions on `touchcancel` and suppresses duplicate Android `contextmenu` events.
 */
export const SwipeableRow: React.FC<SwipeableRowProps> = ({
  children,
  leftAction,
  rightAction,
  onLongPress,
  disabled = false,
  className = '',
}) => {
  const x = useMotionValue(0);

  const leftBackdropOpacity = useTransform(x, [0, 6, SWIPE_TRIGGER_PX * 0.85], [0, 0.3, 1]);
  const leftContentOpacity = useTransform(x, [4, 24, SWIPE_TRIGGER_PX * 0.78], [0, 0.45, 1]);
  const leftContentScale = useTransform(x, [0, SWIPE_TRIGGER_PX, SWIPE_MAX_PX], [0.82, 1, 1.06]);

  const rightBackdropOpacity = useTransform(x, [-SWIPE_TRIGGER_PX * 0.85, -6, 0], [1, 0.3, 0]);
  const rightContentOpacity = useTransform(x, [-SWIPE_TRIGGER_PX * 0.78, -24, -4], [1, 0.45, 0]);
  const rightContentScale = useTransform(x, [-SWIPE_MAX_PX, -SWIPE_TRIGGER_PX, 0], [1.06, 1, 0.82]);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lastXRef = useRef(0);
  const lastTsRef = useRef(0);
  const velocityXRef = useRef(0);
  const trackingRef = useRef(false);
  const modeRef = useRef<'idle' | 'horizontal' | 'vertical'>('idle');
  const hapticFiredRef = useRef(false);
  const suppressClickUntilRef = useRef(0);
  const suppressContextMenuUntilRef = useRef(0);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);
  const activeAnimRef = useRef<ReturnType<typeof animate> | null>(null);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const stopMotion = () => {
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
  };

  const snapBack = (velocityPxPerSec = 0) => {
    stopMotion();
    const clampedVel = Math.max(-2200, Math.min(2200, velocityPxPerSec));
    activeAnimRef.current = animate(x, 0, {
      ...SPRING_SONA,
      velocity: clampedVel,
      onComplete: () => {
        activeAnimRef.current = null;
      },
    });
  };

  useEffect(() => {
    return () => {
      clearLongPress();
      stopMotion();
    };
  }, []);

  useEffect(() => {
    if (disabled && Math.abs(x.get()) > 0.5) {
      trackingRef.current = false;
      modeRef.current = 'idle';
      snapBack(0);
    }
  }, [disabled, x]);

  const resetTracking = () => {
    trackingRef.current = false;
    modeRef.current = 'idle';
    hapticFiredRef.current = false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || e.touches.length !== 1) return;
    const touch = e.touches[0]!;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (vw > 0 && (touch.clientX < ANDROID_EDGE_GUARD_PX || touch.clientX > vw - ANDROID_EDGE_GUARD_PX)) {
      return;
    }
    if (isInsideInteractiveHorizontalChild(e.target, e.currentTarget)) {
      return;
    }

    stopMotion();
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    startOffsetRef.current = x.get();
    lastXRef.current = touch.clientX;
    lastTsRef.current = performance.now();
    velocityXRef.current = 0;
    trackingRef.current = true;
    modeRef.current = 'idle';
    hapticFiredRef.current = false;
    longPressedRef.current = false;

    clearLongPress();
    if (onLongPress && Math.abs(startOffsetRef.current) < 4) {
      longPressTimerRef.current = setTimeout(() => {
        if (!trackingRef.current || modeRef.current !== 'idle') return;
        longPressedRef.current = true;
        const now = Date.now();
        suppressClickUntilRef.current = now + 550;
        suppressContextMenuUntilRef.current = now + 700;
        mobileBridge.haptic('medium');
        onLongPress();
      }, LONG_PRESS_MS);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!trackingRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0]!;
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;

    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      clearLongPress();
    }

    const now = performance.now();
    const dt = now - lastTsRef.current;
    if (dt > 0) {
      const instantVx = (touch.clientX - lastXRef.current) / dt;
      velocityXRef.current = velocityXRef.current * 0.35 + instantVx * 0.65;
      lastXRef.current = touch.clientX;
      lastTsRef.current = now;
    }

    if (modeRef.current === 'idle') {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        modeRef.current = 'vertical';
        return;
      }
      if (Math.abs(dx) > SWIPE_LOCK_PX && Math.abs(dx) > Math.abs(dy) * 1.45) {
        const intended = startOffsetRef.current + dx;
        if ((intended > 0 && !leftAction) || (intended < 0 && !rightAction)) {
          modeRef.current = 'vertical';
          return;
        }
        modeRef.current = 'horizontal';
      } else {
        return;
      }
    }

    if (modeRef.current !== 'horizontal') return;

    let rawOffset = startOffsetRef.current + dx;
    if (rawOffset > 0 && !leftAction) rawOffset = 0;
    if (rawOffset < 0 && !rightAction) rawOffset = 0;

    // Gentle rubber-band resistance beyond trigger threshold
    const abs = Math.abs(rawOffset);
    const damped =
      abs <= SWIPE_TRIGGER_PX
        ? rawOffset
        : Math.sign(rawOffset) *
          Math.min(SWIPE_MAX_PX, SWIPE_TRIGGER_PX + (abs - SWIPE_TRIGGER_PX) * 0.36);

    if (Math.abs(damped) >= SWIPE_TRIGGER_PX && !hapticFiredRef.current) {
      hapticFiredRef.current = true;
      mobileBridge.haptic('light');
    } else if (Math.abs(damped) < SWIPE_TRIGGER_PX - 12 && hapticFiredRef.current) {
      hapticFiredRef.current = false;
    }

    x.set(damped);
  };

  const handleTouchEnd = () => {
    clearLongPress();
    const wasHorizontal = modeRef.current === 'horizontal';
    const finalOffset = x.get();
    const vx = velocityXRef.current;
    resetTracking();

    if (longPressedRef.current) {
      longPressedRef.current = false;
      snapBack(0);
      return;
    }
    if (!wasHorizontal) {
      if (Math.abs(finalOffset) > 0.5) snapBack(0);
      return;
    }

    suppressClickUntilRef.current = Date.now() + 360;
    const triggeredLeft =
      Boolean(leftAction) &&
      (finalOffset >= SWIPE_TRIGGER_PX ||
        (finalOffset >= SWIPE_VELOCITY_MIN_DIST_PX && vx >= SWIPE_VELOCITY_TRIGGER_PX_PER_MS));
    const triggeredRight =
      Boolean(rightAction) &&
      (finalOffset <= -SWIPE_TRIGGER_PX ||
        (finalOffset <= -SWIPE_VELOCITY_MIN_DIST_PX && vx <= -SWIPE_VELOCITY_TRIGGER_PX_PER_MS));

    snapBack(vx * 1000);

    if (triggeredLeft && leftAction) {
      mobileBridge.haptic('success');
      leftAction.onTrigger();
    } else if (triggeredRight && rightAction) {
      mobileBridge.haptic('medium');
      rightAction.onTrigger();
    }
  };

  const handleTouchCancel = () => {
    // System gesture or interruption: safely cancel without triggering any action
    clearLongPress();
    longPressedRef.current = false;
    resetTracking();
    snapBack(0);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!onLongPress || disabled) return;
    e.preventDefault();
    if (longPressedRef.current || Date.now() < suppressContextMenuUntilRef.current) {
      return;
    }
    suppressClickUntilRef.current = Date.now() + 400;
    mobileBridge.haptic('medium');
    onLongPress();
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (Date.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const leftSurface = leftAction ? resolveActionSurface(leftAction) : null;
  const rightSurface = rightAction ? resolveActionSurface(rightAction) : null;

  return (
    <div
      style={{ touchAction: 'pan-y' }}
      className={`relative shrink-0 overflow-hidden rounded-2xl ${className}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onContextMenu={handleContextMenu}
      onClickCapture={handleClickCapture}
    >
      {leftAction && leftSurface ? (
        <motion.div
          aria-hidden="true"
          style={{
            ...leftSurface.style,
            opacity: leftBackdropOpacity,
          }}
          className={`absolute inset-0 flex items-center justify-start pl-4 rounded-2xl pointer-events-none ${leftSurface.className}`}
        >
          <motion.div
            style={{
              opacity: leftContentOpacity,
              scale: leftContentScale,
            }}
            className="inline-flex items-center gap-2 font-semibold text-[13px]"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-current/12">
              {leftAction.icon}
            </span>
            <span>{leftAction.label}</span>
          </motion.div>
        </motion.div>
      ) : null}

      {rightAction && rightSurface ? (
        <motion.div
          aria-hidden="true"
          style={{
            ...rightSurface.style,
            opacity: rightBackdropOpacity,
          }}
          className={`absolute inset-0 flex items-center justify-end pr-4 rounded-2xl pointer-events-none ${rightSurface.className}`}
        >
          <motion.div
            style={{
              opacity: rightContentOpacity,
              scale: rightContentScale,
            }}
            className="inline-flex items-center gap-2 font-semibold text-[13px]"
          >
            <span>{rightAction.label}</span>
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-current/12">
              {rightAction.icon}
            </span>
          </motion.div>
        </motion.div>
      ) : null}

      <motion.div
        style={{ x, touchAction: 'pan-y' }}
        className="relative z-10 will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
};
