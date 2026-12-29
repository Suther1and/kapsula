import React, { useState } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import {
  Check,
  CloudCheck,
  Globe,
  Moon,
  Stack,
  Sun,
} from '@phosphor-icons/react';
import type { OnboardingOrbitPreset } from '@shared/note-templates';
import type { ThemeMode } from '@shared/types';
import { KapsulaEmblem } from '@renderer/components/ui/KapsulaEmblem';
import { useMobileI18n } from '../lib/mobile-i18n';
import { mobileBridge } from '../native/bridge';
import { SPRING_SONA } from './motion-primitives';
import { BottomSheet } from './BottomSheet';

interface MobileWelcomeSheetProps {
  open: boolean;
  isExpanded: boolean;
  hingeRightOffsetPx?: number;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  onComplete: (options: {
    selectedOrbits: OnboardingOrbitPreset[];
    createWelcomeNote: boolean;
  }) => Promise<void>;
  onOpenCloud: () => void;
  onSkip: () => void;
}

export const MobileWelcomeSheet: React.FC<MobileWelcomeSheetProps> = ({
  open,
  isExpanded,
  hingeRightOffsetPx = 0,
  theme,
  onChangeTheme,
  onComplete,
  onOpenCloud,
  onSkip,
}) => {
  const { locale, setLocale, localeOptions, t, onboardingPresets } = useMobileI18n();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [createWelcomeNote, setCreateWelcomeNote] = useState(true);
  const [busy, setBusy] = useState(false);

  const togglePreset = (id: string) => {
    mobileBridge.haptic('light');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStart = async () => {
    setBusy(true);
    try {
      const chosen = onboardingPresets.orbits.filter((o) => selectedIds.has(o.id));
      await onComplete({
        selectedOrbits: chosen,
        createWelcomeNote,
      });
      mobileBridge.haptic('success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      title={t('welcome.title')}
      subtitle={t('welcome.subtitle')}
      isExpanded={isExpanded}
      hingeRightOffsetPx={hingeRightOffsetPx}
      maxWidthClass="max-w-lg"
      onClose={onSkip}
      footer={
        <div className="px-4 pt-1 pb-4 flex items-center gap-2.5">
          <button
            type="button"
            data-testid="mobile-welcome-skip-btn"
            onClick={() => {
              mobileBridge.haptic('light');
              onSkip();
            }}
            className="k-pill-raised k-m-round px-5 h-12 text-[14px] font-semibold text-[var(--ink-2)] shrink-0"
          >
            {t('welcome.skip')}
          </button>
          <button
            type="button"
            data-testid="mobile-welcome-start-btn"
            disabled={busy}
            onClick={() => void handleStart()}
            className="k-cta-primary flex-1 h-12 text-[15px] font-bold"
          >
            {busy
              ? t('welcome.preparing')
              : selectedIds.size > 0 || createWelcomeNote
                ? t('welcome.start')
                : t('welcome.startBlank')}
          </button>
        </div>
      }
    >
      <div data-testid="mobile-welcome-sheet" className="px-4 pt-2 pb-10 space-y-3">
        {/* Hero */}
        <div className="flex items-center gap-3.5 p-3.5 rounded-[18px] bg-[color-mix(in_srgb,var(--well)_52%,transparent)]">
          <div className="w-11 h-11 rounded-[14px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] flex items-center justify-center shrink-0">
            <KapsulaEmblem size={26} />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-[var(--ink)]">
              {t('welcome.heroTitle')}
            </div>
            <p className="text-[13px] leading-snug text-[var(--ink-2)] mt-0.5">
              {t('welcome.heroBody')}
            </p>
          </div>
        </div>

        {/* Language / Язык instant toggle (flat inline directly on sheet — no extra card box) */}
        <div
          data-testid="welcome-language-selector"
          className="flex items-center justify-between gap-2.5 py-1 px-1"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Globe weight="duotone" className="w-4.5 h-4.5 text-[var(--accent)] shrink-0" />
            <span className="text-[14px] font-semibold text-[var(--ink)] truncate">
              {t('common.language')}
            </span>
          </div>
          <LayoutGroup id="k-welcome-lang">
            <div className="k-well inline-flex items-center gap-0.5 p-1 rounded-[14px] shrink-0">
              {localeOptions.map((opt) => {
                const active = locale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`welcome-lang-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setLocale(opt.id);
                    }}
                    className={`relative px-3.5 min-h-[44px] rounded-[11px] text-[13px] font-semibold transition-colors ${
                      active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="k-welcome-lang-pill"
                        style={{ borderRadius: 11 }}
                        transition={SPRING_SONA}
                        className="pointer-events-none absolute inset-0 k-raised-tab"
                      />
                    ) : null}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </div>

        {/* Already have desktop? 1-tap jump to Cloud */}
        <button
          type="button"
          onClick={() => {
            mobileBridge.haptic('light');
            onOpenCloud();
          }}
          className="k-tap w-full flex items-center justify-between gap-3 p-3.5 min-h-[56px] rounded-[18px] bg-[color-mix(in_srgb,var(--well)_54%,transparent)] text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CloudCheck weight="duotone" className="w-5 h-5 text-[var(--k-emerald)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[var(--ink)]">
                {t('welcome.cloudTitle')}
              </div>
              <div className="text-[12.5px] text-[var(--ink-3)]">
                {t('welcome.cloudSubtitle')}
              </div>
            </div>
          </div>
          <span className="text-[13px] font-semibold text-[var(--accent)] shrink-0">
            {t('welcome.signIn')}
          </span>
        </button>

        {/* Quick Theme Toggle */}
        <div className="space-y-2">
          <div className="text-[13px] font-semibold text-[var(--ink-2)] px-1">
            {t('welcome.appearanceLabel')}
          </div>
          <LayoutGroup id="k-welcome-theme">
            <div className="k-well grid grid-cols-2 gap-1 p-1 rounded-[16px]">
              <button
                type="button"
                onClick={() => {
                  mobileBridge.haptic('light');
                  onChangeTheme('dark');
                }}
                className={`relative flex items-center justify-center gap-2 h-11 rounded-[12px] text-[13.5px] font-semibold transition-colors ${
                  theme === 'dark' ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                }`}
              >
                {theme === 'dark' ? (
                  <motion.span
                    layoutId="k-welcome-theme-pill"
                    style={{ borderRadius: 12 }}
                    transition={SPRING_SONA}
                    className="pointer-events-none absolute inset-0 k-raised-tab"
                  />
                ) : null}
                <Moon weight="duotone" className="relative z-10 w-4 h-4" />
                <span className="relative z-10">{t('welcome.themeDark')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  mobileBridge.haptic('light');
                  onChangeTheme('light');
                }}
                className={`relative flex items-center justify-center gap-2 h-11 rounded-[12px] text-[13.5px] font-semibold transition-colors ${
                  theme === 'light' ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                }`}
              >
                {theme === 'light' ? (
                  <motion.span
                    layoutId="k-welcome-theme-pill"
                    style={{ borderRadius: 12 }}
                    transition={SPRING_SONA}
                    className="pointer-events-none absolute inset-0 k-raised-tab"
                  />
                ) : null}
                <Sun weight="duotone" className="relative z-10 w-4 h-4" />
                <span className="relative z-10">{t('welcome.themeLight')}</span>
              </button>
            </div>
          </LayoutGroup>
        </div>

        {/* Optional Starter Sections (opt-in — zero clutter by default) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[13px] font-semibold text-[var(--ink-2)]">
              {t('welcome.sectionsLabel')}
            </span>
            <span className="text-[12px] text-[var(--ink-3)] k-tabular">
              {selectedIds.size > 0
                ? t('welcome.selectedCount', { count: selectedIds.size })
                : t('welcome.addLater')}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {onboardingPresets.orbits.map((preset) => {
              const active = selectedIds.has(preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => togglePreset(preset.id)}
                  className={`k-tap inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[14px] text-[13.5px] font-medium transition-colors ${
                    active
                      ? 'k-well text-[var(--ink)]'
                      : 'bg-[color-mix(in_srgb,var(--k-bg-surface-2)_76%,transparent)] shadow-[inset_0_0_0_1px_var(--k-border-subtle)] text-[var(--ink-2)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: preset.color }}
                  />
                  <span>{preset.name}</span>
                  {active ? <Check weight="bold" className="w-3.5 h-3.5 text-[var(--accent)]" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional starter checklist note */}
        <button
          type="button"
          aria-pressed={createWelcomeNote}
          onClick={() => {
            mobileBridge.haptic('light');
            setCreateWelcomeNote((v) => !v);
          }}
          className={`k-tap w-full flex items-center justify-between gap-3 p-3.5 min-h-[56px] rounded-[18px] text-left transition-colors ${
            createWelcomeNote
              ? 'k-well'
              : 'bg-[color-mix(in_srgb,var(--well)_54%,transparent)]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Stack weight="duotone" className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--ink)]">
                {t('welcome.addChecklist')}
              </div>
              <div className="text-[12px] text-[var(--ink-3)]">
                {t('welcome.addChecklistHint')}
              </div>
            </div>
          </div>
          <span
            className={`w-5 h-5 rounded-[6px] flex items-center justify-center shrink-0 transition-colors ${
              createWelcomeNote
                ? 'bg-[var(--accent)] text-[var(--k-ink-on-accent)]'
                : 'bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]'
            }`}
          >
            {createWelcomeNote ? <Check weight="bold" className="w-3.5 h-3.5" /> : null}
          </span>
        </button>
      </div>
    </BottomSheet>
  );
};
