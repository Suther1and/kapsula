import React from 'react';
import NumberFlow from '@number-flow/react';
import { Check, Checks, EyeSlash, GridFour, ListBullets, Swatches } from '@phosphor-icons/react';
import type { ViewLayoutMode } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { PopoverSurface } from '../../ui/PopoverSurface';
import { SelectMenu } from '../../ui/SelectMenu';
import { SegmentedControl } from '../../ui/SegmentedControl';
import type { MuteFilterMode, SortMode } from './WorkspaceShellControls';

export interface FeedToolbarProps {
  quickFilterChips: React.ReactNode;
  selectableVisibleIds: string[];
  selectedIds: string[];
  onSelectedIdsChange: (next: string[]) => void;
  assistantOpen: boolean;
  visibleCount: number;
  filterMuteMode: MuteFilterMode;
  onFilterMuteModeChange: (mode: MuteFilterMode) => void;
  scopedMutedCount: number;
  sortOrder: SortMode;
  onSortOrderChange: (sort: SortMode) => void;
  effectiveLayoutMode: ViewLayoutMode;
  onLayoutChange: (mode: ViewLayoutMode) => void;
}

export const FeedToolbar: React.FC<FeedToolbarProps> = ({
  quickFilterChips,
  selectableVisibleIds,
  selectedIds,
  onSelectedIdsChange,
  assistantOpen,
  visibleCount,
  filterMuteMode,
  onFilterMuteModeChange,
  scopedMutedCount,
  sortOrder,
  onSortOrderChange,
  effectiveLayoutMode,
  onLayoutChange,
}) => {
  const { t } = useI18n();

  const selectionLabel = selectedIds.length === selectableVisibleIds.length
    ? t('workspace.selectToggleOff')
    : selectedIds.length > 0
      ? t('workspace.selectResetCount', { count: selectedIds.length })
      : t('common.select');

  return (
    <div
      data-testid="feed-toolbar-row"
      data-assistant={assistantOpen}
      className="k-feed-tools flex items-center justify-between gap-2 min-w-0"
    >
      <div
        className="flex flex-nowrap items-center gap-2 min-w-0 flex-1"
        data-testid="feed-quick-filters"
      >
        <div
          data-testid="feed-quick-filters-scroll"
          className="flex flex-nowrap items-center gap-1.5 min-w-0 overflow-x-auto k-scroll-hidden py-0.5 -my-0.5"
        >
          {quickFilterChips}
        </div>

        {selectableVisibleIds.length > 0 ? (
          <button
            type="button"
            data-testid="feed-select-toggle-btn"
            onClick={() => {
              if (selectedIds.length === selectableVisibleIds.length) {
                onSelectedIdsChange([]);
              } else {
                onSelectedIdsChange(selectableVisibleIds);
              }
            }}
            title={selectionLabel}
            aria-label={selectionLabel}
            aria-pressed={selectedIds.length > 0}
            className={`k-interactive inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-[12px] font-medium cursor-pointer shrink-0 whitespace-nowrap ${
              selectedIds.length > 0
                ? 'bg-[color-mix(in_srgb,var(--k-accent)_16%,transparent)] text-[var(--k-accent)]'
                : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]'
            }`}
          >
            <Checks size={15} weight={selectedIds.length > 0 ? 'bold' : 'regular'} className="shrink-0" />
            <span className={selectedIds.length > 0 ? 'inline k-tabular' : 'hidden @[700px]:inline'}>
              {selectionLabel}
            </span>
          </button>
        ) : null}
      </div>

      <div
        data-testid="feed-toolbar-controls"
        className="flex items-center gap-2 shrink-0 ml-auto"
      >
        <span
          data-testid="feed-visible-count"
          className="min-w-[22px] text-right text-[12px] text-[var(--k-ink-muted)] k-tabular hidden sm:inline-block shrink-0"
        >
          <NumberFlow value={visibleCount} />
        </span>

        <PopoverSurface
          align="end"
          side="bottom"
          widthClass="w-[196px] !p-1.5"
          trigger={
            <button
              type="button"
              data-testid="feed-mute-filter-select"
              title={
                filterMuteMode === 'all'
                  ? t('workspace.filter.muteAll')
                  : filterMuteMode === 'active'
                    ? t('workspace.filter.muteHide')
                    : t('workspace.filter.muteOnly')
              }
              aria-label={t('workspace.filter.muteAll')}
              className={`k-interactive inline-flex items-center justify-center gap-0.5 h-8 rounded-xl text-[12px] font-medium cursor-pointer shrink-0 ${
                filterMuteMode === 'active' ? 'px-2.5' : 'w-[36px] px-1'
              } ${
                filterMuteMode !== 'all'
                  ? 'bg-[color-mix(in_srgb,var(--k-accent)_16%,transparent)] text-[var(--k-accent)]'
                  : 'text-[var(--k-ink-secondary)] hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:text-[var(--k-ink-primary)]'
              }`}
            >
              <EyeSlash
                weight={filterMuteMode === 'muted' ? 'fill' : 'regular'}
                className="w-3.5 h-3.5 shrink-0"
              />
              {filterMuteMode === 'muted' && scopedMutedCount > 0 ? (
                <span className="k-tabular text-[11px]">{scopedMutedCount}</span>
              ) : filterMuteMode === 'active' ? (
                <span className="text-[11px] max-w-[72px] truncate">
                  {t('workspace.filter.muteHide')}
                </span>
              ) : scopedMutedCount > 0 ? (
                <span className="k-tabular text-[11px] opacity-75">{scopedMutedCount}</span>
              ) : null}
            </button>
          }
        >
          <div className="space-y-0.5 text-[13px]">
            {(
              [
                { id: 'all', label: t('workspace.filter.muteAll') },
                { id: 'active', label: t('workspace.filter.muteHide') },
                {
                  id: 'muted',
                  label:
                    scopedMutedCount > 0
                      ? t('workspace.filter.muteOnlyCount', { count: scopedMutedCount })
                      : t('workspace.filter.muteOnly'),
                },
              ] as const
            ).map((opt) => {
              const active = filterMuteMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onFilterMuteModeChange(opt.id)}
                  className={`k-interactive w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left cursor-pointer ${
                    active
                      ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-medium'
                      : 'text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active ? <Check weight="bold" className="w-3.5 h-3.5 shrink-0" /> : null}
                </button>
              );
            })}
          </div>
        </PopoverSurface>

        <SelectMenu
          value={sortOrder}
          onChange={(v) => onSortOrderChange(v as SortMode)}
          options={[
            { value: 'flow', label: t('workspace.sort.flow') },
            { value: 'created_desc', label: t('workspace.sort.createdDesc') },
            { value: 'created_asc', label: t('workspace.sort.createdAsc') },
            { value: 'updated_desc', label: t('workspace.sort.updatedDesc') },
            { value: 'title_asc', label: t('workspace.sort.titleAsc') },
            { value: 'media_first', label: t('workspace.sort.mediaFirst') },
          ]}
          size="sm"
          align="end"
          className="w-auto min-w-[132px] max-w-[184px] !px-2.5 !gap-1.5 !bg-transparent hover:!bg-[var(--k-bg-surface-2)]"
          data-testid="feed-sort-select"
        />

        <SegmentedControl
          value={effectiveLayoutMode}
          onChange={onLayoutChange}
          size="sm"
          options={[
            { value: 'grid', label: '', ariaLabel: t('workspace.view.grid'), icon: <GridFour size={16} /> },
            { value: 'list', label: '', ariaLabel: t('workspace.view.list'), icon: <ListBullets size={16} /> },
            { value: 'board', label: '', ariaLabel: t('workspace.view.board'), icon: <Swatches size={16} /> },
          ]}
        />
      </div>
    </div>
  );
};
