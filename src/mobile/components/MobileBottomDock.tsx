import React, { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarBlank,
  CheckSquare,
  CloudCheck,
  CloudSlash,
  GearSix,
  NotePencil,
  Plus,
  ShieldCheck,
  Stack,
} from '@phosphor-icons/react';
import type { MobileDictKey } from '@shared/i18n/mobile-dict';
import type { SyncStatus } from '@shared/sync-contract';
import { QUICK_SONA, SPRING_SONA, TAP_SONA } from './motion-primitives';
import type { MobileTabId } from '../lib/mobile-helpers';
import { useMobileI18n } from '../lib/mobile-i18n';
import { mobileBridge } from '../native/bridge';

export const MOBILE_NAV_TABS: Array<{
  id: MobileTabId;
  labelKey: MobileDictKey;
  icon: typeof Stack;
}> = [
  { id: 'feed', labelKey: 'nav.feed', icon: Stack },
  { id: 'notes', labelKey: 'nav.notes', icon: NotePencil },
  { id: 'tasks', labelKey: 'nav.tasks', icon: CheckSquare },
  { id: 'calendar', labelKey: 'nav.calendar', icon: CalendarBlank },
  { id: 'vault', labelKey: 'nav.vault', icon: ShieldCheck },
];

interface MobileBottomDockProps {
  visible: boolean;
  activeTab: MobileTabId;
  activeTasksCount: number;
  showCaptureOrb: boolean;
  onSelectTab: (tab: MobileTabId) => void;
  onQuickCapture: () => void;
  onQuickVoiceCapture?: () => void;
}

type TabProps = Pick<MobileBottomDockProps, 'activeTab' | 'activeTasksCount' | 'onSelectTab'>;

function NavigationTabs({ activeTab, activeTasksCount, onSelectTab, rail = false }: TabProps & { rail?: boolean }) {
  const { t } = useMobileI18n();
  const activeIdx = Math.max(0, MOBILE_NAV_TABS.findIndex((tab) => tab.id === activeTab));

  return (
    <div
      className={
        rail
          ? 'relative w-full grid gap-1'
          : 'relative w-full grid grid-cols-5'
      }
    >
      {/* Dedicated z-0 sliding underlay — NEVER paints over inactive tab icons/labels mid-flight */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={
          rail
            ? { y: `calc(${activeIdx * 100}% + ${activeIdx * 4}px)` }
            : { x: `${activeIdx * 100}%` }
        }
        transition={SPRING_SONA}
        style={
          rail
            ? {
                borderRadius: 16,
                height: `calc((100% - ${(MOBILE_NAV_TABS.length - 1) * 4}px) / ${MOBILE_NAV_TABS.length})`,
                top: 0,
              }
            : {
                borderRadius: 24,
                width: `${100 / MOBILE_NAV_TABS.length}%`,
              }
        }
        className={
          rail
            ? 'k-m-inset absolute inset-x-0 z-0 pointer-events-none'
            : 'k-m-inset absolute inset-y-0 left-0 z-0 pointer-events-none'
        }
      />

      {MOBILE_NAV_TABS.map(({ id, labelKey, icon: Icon }) => {
        const active = activeTab === id;
        return (
          <motion.button
            key={id}
            type="button"
            data-testid={`nav-tab-${id}`}
            aria-current={active ? 'page' : undefined}
            aria-label={t(labelKey)}
            whileTap={TAP_SONA}
            onClick={() => {
              if (!active) mobileBridge.haptic('light');
              React.startTransition(() => onSelectTab(id));
            }}
            className="k-m-tab relative z-10"
          >
            <Icon weight={active ? 'fill' : 'regular'} className="relative size-[21px]" />
            <span
              className="k-m-tab-label relative text-[11px] font-bold tracking-[-0.02em] leading-none"
              data-testid={!rail && active ? 'dock-active-label' : undefined}
            >
              {t(labelKey)}
            </span>
            {id === 'tasks' && activeTasksCount > 0 && (
              <span className="absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[11px] font-bold">
                {activeTasksCount > 99 ? '99+' : activeTasksCount}
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

export const MobileBottomDock: React.FC<MobileBottomDockProps> = ({
  visible,
  activeTab,
  activeTasksCount,
  showCaptureOrb,
  onSelectTab,
  onQuickCapture,
  onQuickVoiceCapture,
}) => {
  const { t } = useMobileI18n();
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  const clearLongPress = React.useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearLongPress, [visible, showCaptureOrb, clearLongPress]);

  const handleOrbPointerDown = () => {
    longPressedRef.current = false;
    clearLongPress();
    if (!onQuickVoiceCapture) return;
    longPressTimerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      mobileBridge.haptic('medium');
      onQuickVoiceCapture();
    }, 440);
  };

  const handleOrbClick = () => {
    clearLongPress();
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    mobileBridge.haptic('light');
    onQuickCapture();
  };

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="kapsula-floating-dock-wrap"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20, transition: QUICK_SONA }}
          transition={SPRING_SONA}
          className="k-m-dock-wrap fixed inset-x-0 bottom-0 z-30 pointer-events-none"
        >
          <div className="relative flex items-center justify-center gap-2.5">
            <nav
              data-testid="fold-bottom-nav"
              aria-label={t('nav.bottomNavAria')}
              className="k-m-dock pointer-events-auto min-w-0 flex-1 max-w-[390px] p-1 rounded-full"
            >
              <NavigationTabs {...{ activeTab, activeTasksCount, onSelectTab }} />
            </nav>
            <AnimatePresence initial={false} mode="popLayout">
              {showCaptureOrb && (
                <motion.button
                  key="capture"
                  type="button"
                  data-testid="compact-quick-capture-fab"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9, transition: QUICK_SONA }}
                  transition={SPRING_SONA}
                  onPointerDown={handleOrbPointerDown}
                  onPointerUp={clearLongPress}
                  onPointerCancel={clearLongPress}
                  onPointerLeave={clearLongPress}
                  onClick={handleOrbClick}
                  aria-label={t('nav.quickCaptureAria')}
                  title={t('nav.quickCaptureHint')}
                  className="k-cta-primary pointer-events-auto shrink-0 size-14 grid place-items-center"
                >
                  <Plus weight="bold" className="size-6" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};

interface MobileNavRailProps extends TabProps {
  syncStatus: SyncStatus;
  syncDotColor: string;
  onQuickCapture: () => void;
  onOpenSettings: () => void;
}

/** Expanded Galaxy Z Fold Left Navigation Rail with fluid spring pill indicator */
export const MobileNavRail: React.FC<MobileNavRailProps> = ({
  activeTab,
  activeTasksCount,
  syncStatus,
  syncDotColor,
  onSelectTab,
  onQuickCapture,
  onOpenSettings,
}) => {
  const { t } = useMobileI18n();

  return (
    <nav
      data-testid="fold-nav-rail"
      aria-label={t('nav.mainNavAria')}
      className="k-m-rail m-2 w-20 shrink-0 rounded-[22px] flex flex-col items-center gap-4 px-1.5 py-3 overflow-y-auto k-no-scrollbar"
    >
      <button
        type="button"
        data-testid="rail-quick-capture-btn"
        onClick={() => {
          mobileBridge.haptic('light');
          onQuickCapture();
        }}
        aria-label={t('nav.quickCapture')}
        className="k-cta-primary size-12 shrink-0 grid place-items-center"
      >
        <Plus weight="bold" className="size-[22px]" />
      </button>
      <div className="w-full">
        <NavigationTabs rail {...{ activeTab, activeTasksCount, onSelectTab }} />
      </div>
      <button
        type="button"
        data-testid="cloud-settings-btn"
        onClick={onOpenSettings}
        aria-label={t('nav.cloudAndSettings')}
        className="k-tap relative grid place-items-center size-11 shrink-0 mt-auto rounded-full text-[var(--ink-2)] hover:text-[var(--ink)]"
      >
        <GearSix className="size-6" />
        {syncStatus.state === 'offline' || syncStatus.state === 'error' ? (
          <CloudSlash weight="fill" className="absolute top-0 right-0 size-4" style={{ color: syncDotColor }} />
        ) : syncStatus.state === 'synced' ? (
          <CloudCheck weight="fill" className="absolute top-0 right-0 size-4" style={{ color: syncDotColor }} />
        ) : null}
      </button>
    </nav>
  );
};
