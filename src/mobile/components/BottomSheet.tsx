import React, { useEffect, useId, useRef, useState } from 'react';
import { spring } from 'motion';
import { Drawer } from '@base-ui/react/drawer';
import { X } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { pushBackHandler } from '../lib/back-stack';
import { useMobileI18n } from '../lib/mobile-i18n';
import { SPRING_SONA } from './motion-primitives';

// Base UI owns the gesture. Sample the Sona spring as a CSS transition only
// for release/entry so a second animation never competes with the finger.
const drawerSpring = String(spring({
  keyframes: [0, 1],
  duration: SPRING_SONA.duration * 1000,
  bounce: SPRING_SONA.bounce,
}));

// Some callers clear their selected record on close. Keep its last frame
// inside the exiting portal so the drawer doesn't collapse to a bare handle.
const SheetFrame = React.memo(
  ({ children }: React.PropsWithChildren<{ open: boolean }>) => <>{children}</>,
  (_, next) => !next.open
);

// Module-level open-sheet stack so stacked sheets (e.g. MobilePickerSheet over QuickCaptureSheet)
// receive monotonically increasing z-indexes, single-backdrop deduplication, and strict LIFO dismissal.
const openSheetStack: string[] = [];
const stackListeners = new Set<() => void>();
let lastNestedDismissAt = 0;

function notifySheetStack() {
  for (const listener of stackListeners) {
    listener();
  }
}

function registerSheetInStack(id: string) {
  if (!openSheetStack.includes(id)) {
    openSheetStack.push(id);
    notifySheetStack();
  }
}

function unregisterSheetFromStack(id: string) {
  const idx = openSheetStack.indexOf(id);
  if (idx !== -1) {
    if (idx > 0) {
      lastNestedDismissAt = performance.now();
    }
    openSheetStack.splice(idx, 1);
    notifySheetStack();
  }
}

function getSheetStackIndex(id: string): number {
  return openSheetStack.indexOf(id);
}

function isTopmostSheet(id: string): boolean {
  return openSheetStack.length > 0 && openSheetStack[openSheetStack.length - 1] === id;
}

interface BottomSheetProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  isExpanded: boolean;
  hingeRightOffsetPx?: number;
  maxWidthClass?: string;
  onClose: () => void;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Production mobile sheet powered by @base-ui/react Drawer:
 * - Keeps a single unified Drawer.Root across Compact <-> Expanded Fold transitions so folding or
 *   unfolding NEVER drops input focus, scroll position, or unsaved form state.
 * - Compact Fold (< 600dp): native swipe-down-to-dismiss with rubber-band drag, nested-scroll
 *   preservation, and `%`-based max-height that fits cleanly above Android IME.
 * - Expanded Fold (>= 600dp): centered modal card respecting vertical hinge offset, swipe disabled.
 * - Stacked sheets (e.g. pickers inside forms): automatic z-index elevation, lightweight scrim
 *   (zero double-darkening/blur), and strict topmost-only Escape / CloseWatcher handling.
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  title,
  subtitle,
  isExpanded,
  hingeRightOffsetPx = 0,
  maxWidthClass = 'max-w-lg',
  onClose,
  headerRight,
  footer,
  children,
}) => {
  const { t } = useMobileI18n();
  const sheetId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [stackIndex, setStackIndex] = useState(0);

  // Track sheet stack position synchronously while open and dismiss stale toasts
  useEffect(() => {
    if (!open) return;
    toast.dismiss();
    registerSheetInStack(sheetId);
    const sync = () => {
      const idx = getSheetStackIndex(sheetId);
      setStackIndex(idx >= 0 ? idx : 0);
    };
    sync();
    stackListeners.add(sync);
    return () => {
      stackListeners.delete(sync);
      unregisterSheetFromStack(sheetId);
    };
  }, [open, sheetId]);

  // Register on LIFO Android hardware/gesture Back stack
  useEffect(() => {
    if (!open) return;
    return pushBackHandler(() => onCloseRef.current());
  }, [open]);

  const isNested = stackIndex > 0;
  const backdropZ = 50 + stackIndex * 10;
  const viewportZ = 51 + stackIndex * 10;

  const handleOpenChange: React.ComponentProps<typeof Drawer.Root>['onOpenChange'] = (
    nextOpen,
    eventDetails
  ) => {
    if (nextOpen) return;
    // Block swipe-to-dismiss on centered expanded modal
    if (isExpanded && eventDetails.reason === 'swipe') {
      eventDetails.cancel();
      return;
    }
    // Strict topmost guard: never let Escape / CloseWatcher / outside-press dismiss a parent
    // sheet when a child picker sheet is open or just closed in the same event tick.
    const isAutoDismiss =
      eventDetails.reason === 'escape-key' ||
      eventDetails.reason === 'close-watcher' ||
      eventDetails.reason === 'outside-press';
    if (
      !isTopmostSheet(sheetId) ||
      (!isNested && isAutoDismiss && performance.now() - lastNestedDismissAt < 140)
    ) {
      eventDetails.cancel();
      return;
    }
    if (isNested) {
      lastNestedDismissAt = performance.now();
    }
    onCloseRef.current();
  };

  return (
    <Drawer.Root
      open={open}
      onOpenChange={handleOpenChange}
      swipeDirection="down"
      modal={isNested ? 'trap-focus' : true}
    >
      <Drawer.Portal>
        <Drawer.Backdrop
          style={{ zIndex: backdropZ }}
          className={
            isNested
              ? 'k-drawer-backdrop k-drawer-backdrop--nested'
              : isExpanded
                ? 'k-dialog-backdrop'
                : 'k-drawer-backdrop'
          }
        />
        <Drawer.Viewport
          style={{
            zIndex: viewportZ,
            ...(isExpanded && hingeRightOffsetPx > 0 ? { paddingLeft: hingeRightOffsetPx } : {}),
          }}
          className={isExpanded ? 'k-drawer-viewport k-drawer-viewport--expanded' : 'k-drawer-viewport'}
        >
          <Drawer.Popup
            style={{ '--k-sheet-spring': drawerSpring } as React.CSSProperties}
            data-base-ui-swipe-ignore={isExpanded ? '' : undefined}
            className={
              isExpanded
                ? `k-drawer-popup k-drawer-popup--expanded w-full ${maxWidthClass}`
                : 'k-drawer-popup'
            }
          >
            <SheetFrame open={open}>
              {/* Drawer.Content excludes gesture starts; keep the grip and title outside it. */}
              {!isExpanded ? (
                <div
                  className="flex justify-center pt-3 pb-2 shrink-0 touch-none cursor-grab active:cursor-grabbing"
                  aria-hidden="true"
                >
                  <div className="w-10 h-1 rounded-full bg-[var(--k-ink-muted)] opacity-60" />
                </div>
              ) : null}

              {title || headerRight ? (
                <div
                  className={`flex items-center justify-between gap-3 px-4 shrink-0 ${
                    isExpanded ? 'pt-4 pb-1' : 'pb-1 touch-none'
                  }`}
                >
                  <div className="min-w-0">
                    {title ? (
                      <Drawer.Title className="k-display text-[21px] font-extrabold leading-tight text-[var(--k-ink-primary)] truncate">
                        {title}
                      </Drawer.Title>
                    ) : null}
                    {subtitle ? (
                      <Drawer.Description className="text-[12px] leading-snug text-[var(--k-ink-muted)] whitespace-normal mt-0.5">
                        {subtitle}
                      </Drawer.Description>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {headerRight}
                    <Drawer.Close
                      aria-label={t('common.close')}
                      className="k-m-circle"
                    >
                      <X className="w-4 h-4" />
                    </Drawer.Close>
                  </div>
                </div>
              ) : null}

              <Drawer.Content className="flex-1 min-h-0 k-scroll k-scroll-fade-b">{children}</Drawer.Content>
              {footer ? <div className="shrink-0">{footer}</div> : null}
            </SheetFrame>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
