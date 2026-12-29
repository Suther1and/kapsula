import React, { useMemo, useState } from 'react';
import { CaretDown, Check, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { SECTION_COLOR_PALETTE } from '@shared/constants';
import { useMobileI18n } from '../lib/mobile-i18n';
import { mobileBridge } from '../native/bridge';
import { BottomSheet } from './BottomSheet';

export interface MobilePickerOption {
  value: string;
  label: string;
  color?: string;
  count?: number;
  subtitle?: string;
}

interface MobilePickerSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  value: string;
  options: MobilePickerOption[];
  isExpanded: boolean;
  hingeRightOffsetPx?: number;
  allowCreate?: boolean;
  createPlaceholder?: string;
  onCreateNew?: (name: string, color: string) => Promise<string | void>;
  onSelect: (value: string) => void;
  onClose: () => void;
}

/**
 * Sona obsidian selector sheet replacing native Android <select> spinners everywhere.
 */
export const MobilePickerSheet: React.FC<MobilePickerSheetProps> = ({
  open,
  title,
  subtitle,
  value,
  options,
  isExpanded,
  hingeRightOffsetPx = 0,
  allowCreate = false,
  createPlaceholder,
  onCreateNew,
  onSelect,
  onClose,
}) => {
  const { t } = useMobileI18n();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(SECTION_COLOR_PALETTE[0] ?? '#E86A33');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) || (opt.subtitle?.toLowerCase().includes(q) ?? false)
    );
  }, [options, query]);

  const handleClose = () => {
    setQuery('');
    setCreating(false);
    setNewName('');
    onClose();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || !onCreateNew || busy) return;
    setBusy(true);
    try {
      const createdId = await onCreateNew(clean, newColor);
      if (typeof createdId === 'string') {
        onSelect(createdId);
      }
      mobileBridge.haptic('success');
      handleClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      title={title}
      subtitle={subtitle}
      isExpanded={isExpanded}
      hingeRightOffsetPx={hingeRightOffsetPx}
      maxWidthClass="max-w-md"
      onClose={handleClose}
    >
      <div className="px-4 pt-2 pb-4 space-y-3">
        {options.length > 6 ? (
          <div className="relative">
            <MagnifyingGlass className="w-4 h-4 text-[var(--ink-3)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('common.findPlaceholder')}
              className="k-well w-full h-11 pl-10 pr-3.5 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
            />
          </div>
        ) : null}

        <div className="space-y-1">
          {filtered.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value || '__empty__'}
                type="button"
                data-testid={`picker-opt-${opt.value || 'none'}`}
                onClick={() => {
                  mobileBridge.haptic('light');
                  onSelect(opt.value);
                  handleClose();
                }}
                className={`k-tap w-full flex items-center justify-between gap-3 px-3.5 min-h-[48px] py-2.5 rounded-[15px] text-left transition-colors ${
                  active
                    ? 'k-well text-[var(--ink)]'
                    : 'bg-[color-mix(in_srgb,var(--well)_46%,transparent)] hover:bg-[color-mix(in_srgb,var(--well)_72%,transparent)] text-[var(--ink)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {opt.color ? (
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ background: opt.color }}
                    />
                  ) : (
                    <span className="w-3 h-3 rounded-full shrink-0 border border-dashed border-[var(--ink-3)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-medium truncate">{opt.label}</div>
                    {opt.subtitle ? (
                      <div className="text-[12px] text-[var(--ink-3)] truncate">
                        {opt.subtitle}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {typeof opt.count === 'number' ? (
                    <span className="text-[12.5px] text-[var(--ink-3)] k-tabular">
                      {opt.count}
                    </span>
                  ) : null}
                  {active ? (
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--accent)] text-[var(--k-ink-on-accent)]">
                      <Check weight="bold" className="w-3.5 h-3.5" />
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {allowCreate && onCreateNew ? (
          creating ? (
            <form
              onSubmit={(e) => void handleCreateSubmit(e)}
              className="rounded-[18px] p-3.5 bg-[color-mix(in_srgb,var(--well)_56%,transparent)] space-y-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={createPlaceholder ?? t('common.namePlaceholder')}
                  className="k-well flex-1 min-w-0 h-11 px-3.5 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                <button
                  type="submit"
                  disabled={!newName.trim() || busy}
                  className="k-cta-primary px-4 h-11 text-[14px] font-bold shrink-0"
                >
                  {t('common.create')}
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1.5 justify-items-center">
                {SECTION_COLOR_PALETTE.slice(0, 12).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setNewColor(c);
                    }}
                    className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-full"
                    aria-label={c}
                  >
                    <span
                      style={{
                        background: c,
                        boxShadow:
                          newColor === c
                            ? '0 0 0 2px var(--k-bg-surface-1), 0 0 0 4px var(--ink)'
                            : 'none',
                      }}
                      className="w-6 h-6 rounded-full flex items-center justify-center"
                    >
                      {newColor === c ? <Check weight="bold" className="w-3 h-3 text-white" /> : null}
                    </span>
                  </button>
                ))}
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                mobileBridge.haptic('light');
                setCreating(true);
              }}
              className="k-tap w-full h-11 rounded-[15px] bg-[color-mix(in_srgb,var(--well)_65%,transparent)] text-[14px] font-semibold text-[var(--accent)] inline-flex items-center justify-center gap-1.5"
            >
              <Plus weight="bold" className="w-4 h-4" />
              {t('common.createNew')}
            </button>
          )
        ) : null}
      </div>
    </BottomSheet>
  );
};

interface PickerTriggerChipProps {
  icon?: React.ReactNode;
  colorDot?: string | null;
  label: string;
  placeholder?: boolean;
  compact?: boolean;
  onClick: () => void;
  testId?: string;
  className?: string;
}

export const PickerTriggerChip: React.FC<PickerTriggerChipProps> = ({
  icon,
  colorDot,
  label,
  placeholder = false,
  compact = false,
  onClick,
  testId,
  className = '',
}) => (
  <button
    type="button"
    data-testid={testId}
    onClick={onClick}
    className={`k-tap inline-flex items-center justify-between bg-[color-mix(in_srgb,var(--well)_65%,transparent)] hover:bg-[var(--well)] text-left transition-colors ${
      compact
        ? 'min-h-[36px] px-2.5 gap-1.5 rounded-[11px]'
        : 'min-h-[44px] px-3.5 gap-2 rounded-[14px]'
    } ${className}`}
  >
    <span className="inline-flex items-center gap-2 min-w-0">
      {icon ? (
        <span
          className="inline-flex items-center justify-center shrink-0"
          style={colorDot ? { color: colorDot } : undefined}
        >
          {icon}
        </span>
      ) : colorDot ? (
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: colorDot }} />
      ) : null}
      <span
        className={`${compact ? 'text-[12px]' : 'text-[13.5px]'} font-medium truncate ${
          placeholder ? 'text-[var(--ink-3)]' : 'text-[var(--ink)]'
        }`}
      >
        {label}
      </span>
    </span>
    <CaretDown className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[var(--ink-3)] shrink-0`} />
  </button>
);
