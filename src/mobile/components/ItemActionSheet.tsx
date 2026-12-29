import React from 'react';
import { BottomSheet } from './BottomSheet';

export interface ActionSheetEntry {
  id: string;
  label: string;
  subtitle?: string;
  icon: React.ReactNode;
  danger?: boolean;
  accent?: boolean;
  onSelect: () => void;
}

interface ItemActionSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  actions: ActionSheetEntry[];
  isExpanded: boolean;
  hingeRightOffsetPx?: number;
  onClose: () => void;
}

/**
 * Tactile Sona mobile action sheet opened on long-press (~430ms) or `⋯` button.
 */
export const ItemActionSheet: React.FC<ItemActionSheetProps> = ({
  open,
  title,
  subtitle,
  actions,
  isExpanded,
  hingeRightOffsetPx = 0,
  onClose,
}) => {
  const regularActions = actions.filter((a) => !a.danger);
  const dangerActions = actions.filter((a) => a.danger);

  return (
    <BottomSheet
      open={open}
      title={title}
      subtitle={subtitle}
      isExpanded={isExpanded}
      hingeRightOffsetPx={hingeRightOffsetPx}
      maxWidthClass="max-w-sm"
      onClose={onClose}
    >
      <div data-testid="item-action-sheet" className="px-4 pt-2 pb-4 space-y-2.5">
        {regularActions.length > 0 ? (
          <div className="rounded-[18px] bg-[color-mix(in_srgb,var(--well)_56%,transparent)] p-1.5 space-y-0.5">
            {regularActions.map((act) => (
              <button
                key={act.id}
                type="button"
                data-testid={`action-sheet-${act.id}`}
                onClick={() => {
                  onClose();
                  act.onSelect();
                }}
                className="k-tap w-full flex items-center gap-3 px-3.5 min-h-[48px] py-2.5 rounded-[14px] text-left hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] active:bg-[var(--well)] transition-colors"
              >
                <span
                  className={`shrink-0 inline-flex items-center justify-center w-6 ${
                    act.accent ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {act.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium text-[var(--ink)] truncate">
                    {act.label}
                  </div>
                  {act.subtitle ? (
                    <div className="text-[12.5px] text-[var(--ink-3)] truncate">
                      {act.subtitle}
                    </div>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        ) : null}

        {dangerActions.length > 0 ? (
          <div className="rounded-[18px] bg-[var(--k-danger-soft)] p-1.5 space-y-0.5">
            {dangerActions.map((act) => (
              <button
                key={act.id}
                type="button"
                data-testid={`action-sheet-${act.id}`}
                onClick={() => {
                  onClose();
                  act.onSelect();
                }}
                className="k-tap w-full flex items-center gap-3 px-3.5 min-h-[48px] py-2.5 rounded-[14px] text-left text-[var(--k-danger)] active:bg-[color-mix(in_srgb,var(--k-danger)_14%,transparent)] transition-colors"
              >
                <span className="shrink-0 inline-flex items-center justify-center w-6">
                  {act.icon}
                </span>
                <span className="text-[15px] font-semibold">{act.label}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </BottomSheet>
  );
};
