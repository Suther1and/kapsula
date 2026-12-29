import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  CalendarBlank,
  Check,
  CreditCard,
  FileText,
  Image as ImageIcon,
  Key,
  LinkSimple,
  LockOpen,
  MagnifyingGlass,
  Microphone,
  Paperclip,
  ShieldCheck,
  X,
} from '@phosphor-icons/react';
import { matchesBilingualHaystack } from '@shared/bilingual-search';
import type { CalendarEvent, OrbitDef, VaultItem, VaultTaskEntry } from '@shared/types';
import { stripLeadingTitle } from '@renderer/lib/format';
import { filterItemsByQuery, stripMobileInlineMarkdown } from '../lib/mobile-helpers';
import { useMobileI18n } from '../lib/mobile-i18n';
import { pushBackHandler } from '../lib/back-stack';
import { mobileBridge } from '../native/bridge';
import { SPRING_SOFT, SPRING_SONA } from './motion-primitives';

type SearchScope = 'all' | 'items' | 'tasks' | 'calendar' | 'vault';

interface MobileSearchOverlayProps {
  open: boolean;
  query: string;
  items: VaultItem[];
  tasks: VaultTaskEntry[];
  events: CalendarEvent[];
  orbits: OrbitDef[];
  vaultLocked: boolean;
  onChangeQuery: (q: string) => void;
  onClose: () => void;
  onOpenItem: (item: VaultItem) => void;
  onOpenTask: (task: VaultTaskEntry) => void;
  onToggleTask: (task: VaultTaskEntry) => void;
  onOpenEvent: (ev: CalendarEvent) => void;
  onOpenSecret: (item: VaultItem) => void;
  onUnlockVault: () => Promise<boolean>;
}

/**
 * Full-height bilingual RU <-> EN Sona search overlay with smooth enter/exit transitions.
 * Occupies 100% of visible space above the Android keyboard with safe-area padding.
 */
export const MobileSearchOverlay: React.FC<MobileSearchOverlayProps> = ({
  open,
  query,
  items,
  tasks,
  events,
  orbits,
  vaultLocked,
  onChangeQuery,
  onClose,
  onOpenItem,
  onOpenTask,
  onToggleTask,
  onOpenEvent,
  onOpenSecret,
  onUnlockVault,
}) => {
  const { t, formatDateCompact, intlLocale } = useMobileI18n();
  const [scope, setScope] = useState<SearchScope>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    const removeBack = pushBackHandler(() => onCloseRef.current());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void mobileBridge.hideKeyboard();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(id);
      removeBack();
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const orbitMap = useMemo(() => new Map(orbits.map((o) => [o.id, o])), [orbits]);
  const trimmed = query.trim();

  const nonSecretItems = useMemo(() => items.filter((it) => it.dna !== 'secret'), [items]);
  const secretItems = useMemo(() => items.filter((it) => it.dna === 'secret'), [items]);

  const matchedItems = useMemo(
    () => (trimmed ? filterItemsByQuery(nonSecretItems, trimmed) : nonSecretItems.slice(0, 6)),
    [nonSecretItems, trimmed]
  );

  const matchedTasks = useMemo(() => {
    if (!trimmed) return tasks.filter((task) => !task.done).slice(0, 5);
    return tasks.filter((task) =>
      matchesBilingualHaystack(`${task.text} ${task.itemTitle}`.toLowerCase(), trimmed)
    );
  }, [tasks, trimmed]);

  const matchedEvents = useMemo(() => {
    if (!trimmed) {
      const now = Date.now() - 86_400_000;
      return events.filter((e) => e.endAt >= now).slice(0, 5);
    }
    return events.filter((e) =>
      matchesBilingualHaystack(
        `${e.title} ${e.notes || ''} ${e.location || ''}`.toLowerCase(),
        trimmed
      )
    );
  }, [events, trimmed]);

  const matchedSecrets = useMemo(() => {
    if (vaultLocked) return [];
    if (!trimmed) return secretItems.slice(0, 4);
    return filterItemsByQuery(secretItems, trimmed);
  }, [secretItems, trimmed, vaultLocked]);

  const totalCount =
    matchedItems.length + matchedTasks.length + matchedEvents.length + matchedSecrets.length;

  const showItems = (scope === 'all' || scope === 'items') && matchedItems.length > 0;
  const showTasks = (scope === 'all' || scope === 'tasks') && matchedTasks.length > 0;
  const showEvents = (scope === 'all' || scope === 'calendar') && matchedEvents.length > 0;
  const showSecrets = (scope === 'all' || scope === 'vault') && matchedSecrets.length > 0;

  const closeAndBlur = () => {
    void mobileBridge.hideKeyboard();
    onClose();
  };

  const scopeChips: Array<{ id: SearchScope; label: string; count?: number }> = [
    { id: 'all', label: t('search.tabAll'), count: trimmed ? totalCount : undefined },
    { id: 'items', label: t('search.tabNotes'), count: matchedItems.length },
    { id: 'tasks', label: t('search.tabTasks'), count: matchedTasks.length },
    { id: 'calendar', label: t('search.tabCalendar'), count: matchedEvents.length },
    { id: 'vault', label: t('search.tabVault'), count: vaultLocked ? undefined : matchedSecrets.length },
  ];

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="mobile-search-overlay"
          data-testid="mobile-search-overlay"
          initial={{ backgroundColor: 'rgba(0, 0, 0, 0)' }}
          animate={{ backgroundColor: 'rgba(0, 0, 0, 0.52)' }}
          exit={{ backgroundColor: 'rgba(0, 0, 0, 0)' }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-40 overflow-hidden"
        >
          <motion.div
            initial={{ y: 112, borderRadius: 24 }}
            animate={{ y: 0, borderRadius: 0 }}
            exit={{ y: 72, opacity: 0, borderRadius: 24 }}
            transition={SPRING_SOFT}
            className="relative h-full w-full flex flex-col bg-[var(--k-bg-canvas)] overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] shadow-[var(--k-shadow-sheet)]"
          >
          {/* Ambient Sona obsidian glow */}
          <div aria-hidden="true" data-section="feed" className="top-aurora -z-10" />

          {/* Seamless Search Header */}
          <div className="shrink-0 px-3 pt-2.5 pb-1.5 space-y-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                data-testid="mobile-search-close"
                onClick={closeAndBlur}
                aria-label={t('search.closeAria')}
                className="k-m-circle shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="k-well relative flex-1 min-w-0 h-11 rounded-full flex items-center">
                <MagnifyingGlass className="w-4.5 h-4.5 text-[var(--accent)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="search"
                  data-testid="mobile-search-input"
                  value={query}
                  onChange={(e) => onChangeQuery(e.target.value)}
                  placeholder={t('search.placeholder')}
                  className="w-full h-full bg-transparent pl-10 pr-11 outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      mobileBridge.haptic('light');
                      onChangeQuery('');
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    aria-label={t('search.clearAria')}
                    className="k-tap absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-full text-[var(--ink-3)] hover:text-[var(--ink)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Borderless Scope Chips */}
            <div className="flex items-center gap-0.5 overflow-x-auto k-no-scrollbar k-scroll-fade-r pr-10">
              {scopeChips.map((chip) => {
                const active = scope === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setScope(chip.id);
                    }}
                    className="k-feed-filter !px-2.5"
                  >
                    <span>{chip.label}</span>
                    {typeof chip.count === 'number' && chip.count > 0 ? (
                      <span className="text-[12px] text-[var(--ink-3)] k-tabular">{chip.count}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full-Height Results Area (lead -> support choreography) */}
          <motion.div
            data-testid="mobile-search-results"
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING_SONA, delay: 0.04 }}
            className="flex-1 min-h-0 k-scroll k-scroll-fade-b px-4 py-3 space-y-5"
          >
            {!trimmed ? (
              <div className="text-[13px] text-[var(--ink-3)] px-1">
                {t('search.recentHint')}
              </div>
            ) : null}

            {trimmed && totalCount === 0 && !vaultLocked ? (
              <div className="flex flex-col items-center justify-center text-center py-14 px-6">
                <div className="k-m-empty grid place-items-center size-16 mb-4">
                  <MagnifyingGlass weight="duotone" className="w-8 h-8" />
                </div>
                <div className="text-[17px] font-bold text-[var(--ink)]">
                  {t('search.emptyTitle', { query: trimmed })}
                </div>
                <p className="text-[13.5px] text-[var(--ink-2)] mt-1.5 max-w-xs">
                  {t('search.emptyHint')}
                </p>
              </div>
            ) : null}

            {/* Items / Notes / Links */}
            {showItems ? (
              <section className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink-2)] px-1 k-tabular">
                  {t('search.notesHeading')} · {matchedItems.length}
                </h3>
                <div className="space-y-1.5">
                  {matchedItems.slice(0, 20).map((item) => {
                    const orbit = item.orbit ? orbitMap.get(item.orbit) : null;
                    const preview = stripLeadingTitle(
                      stripMobileInlineMarkdown(item.body || item.summary || ''),
                      item.title
                    );
                    const Icon =
                      item.dna === 'link'
                        ? LinkSimple
                        : item.dna === 'shot'
                          ? ImageIcon
                          : item.dna === 'voice'
                            ? Microphone
                            : item.dna === 'doc'
                              ? Paperclip
                              : FileText;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`search-result-item-${item.id}`}
                        onClick={() => {
                          mobileBridge.haptic('light');
                          closeAndBlur();
                          onOpenItem(item);
                        }}
                        className="k-tap w-full text-left flex items-start gap-3 p-3.5 rounded-[16px] bg-[color-mix(in_srgb,var(--well)_50%,transparent)] hover:bg-[color-mix(in_srgb,var(--well)_74%,transparent)] active:bg-[var(--well)] transition-colors"
                      >
                        <span className="inline-flex items-center justify-center w-9 h-9 rounded-[12px] bg-[color-mix(in_srgb,var(--accent)_13%,transparent)] text-[var(--accent)] shrink-0 mt-0.5">
                          <Icon weight="duotone" className="w-4.5 h-4.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[15px] font-semibold text-[var(--ink)] truncate">
                              {item.title || t('common.noTitle')}
                            </span>
                            <span className="text-[12px] text-[var(--ink-3)] shrink-0 k-tabular">
                              {formatDateCompact(item.contentUpdatedAt || item.createdAt)}
                            </span>
                          </div>
                          {preview ? (
                            <p className="text-[13px] text-[var(--ink-2)] line-clamp-1 mt-0.5">
                              {preview}
                            </p>
                          ) : null}
                          {orbit ? (
                            <span
                              className="inline-flex items-center gap-1.5 mt-1.5 px-2 py-0.5 rounded-[8px] text-[12px] font-medium text-[var(--ink)]"
                              style={{
                                background: `color-mix(in srgb, ${orbit.color} 13%, transparent)`,
                              }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ background: orbit.color }}
                              />
                              {orbit.name}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Tasks */}
            {showTasks ? (
              <section className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink-2)] px-1">
                  {t('search.tasksHeading', { count: matchedTasks.length })}
                </h3>
                <div className="space-y-1.5">
                  {matchedTasks.slice(0, 12).map((task) => (
                    <div
                      key={task.id}
                      onClick={() => {
                        mobileBridge.haptic('light');
                        closeAndBlur();
                        onOpenTask(task);
                      }}
                      className="k-tap flex items-center gap-2 px-3 py-2 min-h-[54px] rounded-[16px] bg-[color-mix(in_srgb,var(--well)_50%,transparent)] hover:bg-[color-mix(in_srgb,var(--well)_74%,transparent)] active:bg-[var(--well)] cursor-pointer transition-colors"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          mobileBridge.haptic(task.done ? 'light' : 'success');
                          onToggleTask(task);
                        }}
                        aria-label={task.done ? t('tasks.actionUncheck') : t('tasks.actionDone')}
                        className="inline-flex items-center justify-center w-11 h-11 -ml-1.5 shrink-0"
                      >
                        <span
                          className={`w-5 h-5 rounded-[6px] flex items-center justify-center transition-colors ${
                            task.done
                              ? 'bg-[var(--k-emerald)] text-white'
                              : 'bg-[color-mix(in_srgb,var(--ink)_12%,transparent)]'
                          }`}
                        >
                          {task.done ? <Check weight="bold" className="w-3 h-3" /> : null}
                        </span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[14.5px] truncate ${
                            task.done
                              ? 'line-through text-[var(--ink-3)]'
                              : 'text-[var(--ink)] font-medium'
                          }`}
                        >
                          {task.text}
                        </div>
                        <div className="text-[12px] text-[var(--ink-3)] truncate">
                          {task.itemTitle}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Calendar Events */}
            {showEvents ? (
              <section className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink-2)] px-1">
                  {t('search.calendarHeading', { count: matchedEvents.length })}
                </h3>
                <div className="space-y-1.5">
                  {matchedEvents.slice(0, 10).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        mobileBridge.haptic('light');
                        closeAndBlur();
                        onOpenEvent(ev);
                      }}
                      className="k-tap w-full text-left flex items-center gap-3 p-3.5 min-h-[54px] rounded-[16px] bg-[color-mix(in_srgb,var(--well)_50%,transparent)] hover:bg-[color-mix(in_srgb,var(--well)_74%,transparent)] active:bg-[var(--well)] transition-colors"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: ev.color || 'var(--accent)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold text-[var(--ink)] truncate">
                          {ev.title}
                        </div>
                        <div className="text-[12px] text-[var(--ink-3)] k-tabular">
                          {new Date(ev.startAt).toLocaleDateString(intlLocale, {
                            day: 'numeric',
                            month: 'short',
                          })}
                          {!ev.allDay
                            ? ` · ${new Date(ev.startAt).toLocaleTimeString(intlLocale, {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : t('search.allDaySuffix')}
                        </div>
                      </div>
                      <CalendarBlank className="w-4.5 h-4.5 text-[var(--ink-3)] shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Vault Secrets */}
            {scope === 'all' || scope === 'vault' ? (
              vaultLocked ? (
                secretItems.length > 0 && (trimmed || scope === 'vault') ? (
                  <button
                    type="button"
                    onClick={() => void onUnlockVault()}
                    className="k-tap w-full flex items-center justify-between gap-3 p-4 min-h-[60px] rounded-[18px] bg-[image:var(--face)] shadow-[var(--rise)] text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ShieldCheck weight="duotone" className="w-5.5 h-5.5 text-[var(--accent)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-semibold text-[var(--ink)]">
                          {t('search.unlockVaultTitle')}
                        </div>
                        <div className="text-[12.5px] text-[var(--ink-3)]">
                          {t('search.unlockVaultHint')}
                        </div>
                      </div>
                    </div>
                    <LockOpen className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  </button>
                ) : null
              ) : showSecrets ? (
                <section className="space-y-2">
                  <h3 className="text-[13px] font-semibold text-[var(--ink-2)] px-1">
                    {t('search.vaultHeading', { count: matchedSecrets.length })}
                  </h3>
                  <div className="space-y-1.5">
                    {matchedSecrets.slice(0, 10).map((sec) => {
                      const isCard = sec.secretMeta?.kind === 'bank_card';
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => {
                            mobileBridge.haptic('light');
                            closeAndBlur();
                            onOpenSecret(sec);
                          }}
                          className="k-tap w-full text-left flex items-center gap-3 p-3.5 min-h-[54px] rounded-[16px] bg-[color-mix(in_srgb,var(--well)_50%,transparent)] hover:bg-[color-mix(in_srgb,var(--well)_74%,transparent)] active:bg-[var(--well)] transition-colors"
                        >
                          <span className="inline-flex items-center justify-center w-9 h-9 rounded-[12px] bg-[color-mix(in_srgb,var(--accent)_13%,transparent)] text-[var(--accent)] shrink-0">
                            {isCard ? <CreditCard className="w-4.5 h-4.5" /> : <Key className="w-4.5 h-4.5" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[15px] font-semibold text-[var(--ink)] truncate">
                              {sec.title}
                            </div>
                            <div className="text-[12px] text-[var(--ink-3)] truncate k-tabular">
                              {isCard
                                ? `•••• ${sec.secretMeta?.last4 || '••••'}`
                                : sec.secretMeta?.loginHint || sec.secretMeta?.service || t('search.secretFallback')}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null
            ) : null}
          </motion.div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
