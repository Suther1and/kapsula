import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowSquareOut,
  CalendarBlank,
  SlidersHorizontal,
  Trash,
} from '@phosphor-icons/react';
import type {
  OrbitDef,
  TaskBoardColumn,
  TaskFolder,
  TaskLabel,
  TaskLabelInput,
  TaskPriority,
  VaultTaskEntry,
} from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import {
  TASK_PRIORITY_META,
  TASK_PRIORITY_ORDER,
  combineTaskDateAndTime,
  computeTaskDueAtPreset,
  formatTaskDateInputValue,
  formatTaskTimeInputValue,
  localizeTaskBoardColumnTitle,
} from '@shared/task-helpers';
import { formatReminderStamp } from '../../lib/format';
import { PopoverSurface } from '../ui/PopoverSurface';
import { SelectMenu } from '../ui/SelectMenu';
import type { TaskMetaUpdatePatch } from './TaskDetailSheet';
import { TaskRichContentSection } from './TaskRichContentSection';

interface TaskExpandedCardProps {
  task: VaultTaskEntry;
  orbits: OrbitDef[];
  folders: TaskFolder[];
  columns: TaskBoardColumn[];
  labels: TaskLabel[];
  allKnownTags: string[];
  scopedOrbitId?: string | null;
  scopedFolderId?: string | null;
  onUpdateText: (task: VaultTaskEntry, nextText: string) => Promise<void> | void;
  onUpdateMeta: (task: VaultTaskEntry, patch: TaskMetaUpdatePatch) => Promise<void> | void;
  onCreateLabel: (input: TaskLabelInput) => Promise<TaskLabel | null>;
  onDeleteLabel: (labelId: string) => Promise<void>;
  onOpenSideSheet: (taskId: string) => void;
  onOpenItem: (itemId: string) => void;
  onDelete: (task: VaultTaskEntry) => Promise<void> | void;
  onCollapse: () => void;
}

export const TaskExpandedCard: React.FC<TaskExpandedCardProps> = ({
  task,
  orbits,
  folders,
  columns,
  labels,
  allKnownTags,
  scopedOrbitId = null,
  scopedFolderId = null,
  onUpdateText,
  onUpdateMeta,
  onCreateLabel,
  onDeleteLabel,
  onOpenSideSheet,
  onOpenItem,
  onDelete,
  onCollapse,
}) => {
  const { t, locale } = useI18n();
  const prefersReduced = useReducedMotion();

  const [notesDraft, setNotesDraft] = useState(task.notes ?? '');
  const [duePopoverOpen, setDuePopoverOpen] = useState(false);
  const [dateInput, setDateInput] = useState(formatTaskDateInputValue(task.dueAt ?? task.remindAt));
  const [timeInput, setTimeInput] = useState(formatTaskTimeInputValue(task.dueAt ?? task.remindAt));
  const uploadFilesRef = useRef<((files: FileList | File[]) => Promise<void>) | null>(null);

  useEffect(() => {
    setNotesDraft(task.notes ?? '');
    const eff = task.dueAt ?? task.remindAt ?? null;
    setDateInput(formatTaskDateInputValue(eff));
    setTimeInput(formatTaskTimeInputValue(eff));
  }, [task.id, task.notes, task.dueAt, task.remindAt]);

  const flushNotes = () => {
    const clean = notesDraft.trim();
    const prev = (task.notes ?? '').trim();
    if (clean !== prev) {
      void onUpdateMeta(task, { notes: clean || null });
    }
  };

  void onUpdateText;

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it && it.kind === 'file') {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0 && uploadFilesRef.current) {
      e.preventDefault();
      e.stopPropagation();
      void uploadFilesRef.current(files);
    }
  };

  const effectiveDue = task.dueAt ?? task.remindAt ?? null;
  const activeColId = task.columnId ?? (task.done ? 'done' : 'inbox');

  return (
    <motion.div
      data-testid={`task-expanded-panel-${task.id}`}
      data-no-detail="true"
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={prefersReduced ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      onPaste={handlePaste}
      className="overflow-hidden border-t border-[var(--k-border-hairline)] bg-[var(--k-bg-rail)]/55"
    >
      <div className="px-3.5 py-2.5 space-y-2.5">
        {/* Editable Description */}
        <textarea
          data-testid={`task-expanded-notes-${task.id}`}
          value={notesDraft}
          rows={2}
          onChange={(e) => setNotesDraft(e.target.value)}
          onBlur={flushNotes}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              flushNotes();
              onCollapse();
            }
          }}
          placeholder={t('tasks.sheet.notesPlaceholder')}
          className="w-full resize-y min-h-[46px] rounded-xl px-2.5 py-1.5 text-[12.5px] leading-relaxed bg-[var(--k-bg-surface-1)] border border-[var(--k-border-hairline)] focus:border-[var(--k-border-focus)] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none"
        />

        {/* Inline Metadata Strip: Folder, Orbit, Column, Priority, Due Date, Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <SelectMenu
            size="sm"
            data-testid={`task-expanded-folder-${task.id}`}
            value={task.folderId || ''}
            onChange={(nextFolder) => void onUpdateMeta(task, { folderId: nextFolder || null })}
            className="min-w-[126px] max-w-[168px]"
            options={[
              { value: '', label: t('tasks.folders.noFolder') },
              ...folders.map((f) => ({
                value: f.id,
                label: f.name,
                dotColor: f.color,
              })),
            ]}
          />

          {orbits.length > 0 ? (
            <SelectMenu
              size="sm"
              data-testid={`task-expanded-orbit-${task.id}`}
              value={task.orbit || ''}
              onChange={(nextOrbit) => void onUpdateMeta(task, { orbit: nextOrbit || '' })}
              className="min-w-[120px] max-w-[160px]"
              options={[
                { value: '', label: t('tasks.ctx.noSection') },
                ...orbits.map((o) => ({
                  value: o.id,
                  label: o.name,
                  dotColor: o.color,
                })),
              ]}
            />
          ) : null}

          <SelectMenu
            size="sm"
            data-testid={`task-expanded-column-${task.id}`}
            value={activeColId}
            onChange={(nextCol) => {
              if (nextCol && nextCol !== activeColId) {
                void onUpdateMeta(task, { columnId: nextCol });
              }
            }}
            className="min-w-[114px] max-w-[150px]"
            options={columns.map((c) => ({
              value: c.id,
              label: localizeTaskBoardColumnTitle(c, locale),
              dotColor: c.color,
            }))}
          />

          <SelectMenu
            size="sm"
            data-testid={`task-expanded-priority-${task.id}`}
            value={task.priority ?? 'none'}
            onChange={(p) => void onUpdateMeta(task, { priority: p as TaskPriority })}
            className="min-w-[106px] max-w-[136px]"
            options={TASK_PRIORITY_ORDER.map((p) => ({
              value: p,
              label: t(TASK_PRIORITY_META[p].labelKey),
              dotColor: TASK_PRIORITY_META[p].dotColor,
            }))}
          />

          <PopoverSurface
            open={duePopoverOpen}
            onOpenChange={(open) => {
              if (open) {
                setDateInput(formatTaskDateInputValue(effectiveDue));
                setTimeInput(formatTaskTimeInputValue(effectiveDue));
              }
              setDuePopoverOpen(open);
            }}
            align="start"
            widthClass="w-56 !p-2"
            trigger={
              <button
                type="button"
                className={`k-interactive h-7.5 px-2.5 rounded-lg border text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer ${
                  effectiveDue
                    ? 'border-[var(--k-accent)]/40 bg-[var(--k-accent-soft)] text-[var(--k-accent)] font-medium'
                    : 'border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-1)] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)]'
                }`}
              >
                <CalendarBlank className="w-3.5 h-3.5" />
                <span>
                  {effectiveDue ? formatReminderStamp(effectiveDue, locale) : t('tasks.quickAdd.dateLabel')}
                </span>
              </button>
            }
          >
            <div className="space-y-1.5 text-[12px]">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateMeta(task, { dueAt: computeTaskDueAtPreset('today') });
                    setDuePopoverOpen(false);
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[var(--k-bg-surface-2)] hover:bg-[var(--k-bg-surface-3)] text-left cursor-pointer"
                >
                  {t('tasks.ctx.tonight')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateMeta(task, { dueAt: computeTaskDueAtPreset('tomorrow') });
                    setDuePopoverOpen(false);
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[var(--k-bg-surface-2)] hover:bg-[var(--k-bg-surface-3)] text-left cursor-pointer"
                >
                  {t('tasks.ctx.tomorrow10')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--k-border-hairline)]">
                <input
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="h-7 px-1.5 rounded-lg bg-[var(--k-bg-surface-2)] border border-[var(--k-border-hairline)] text-[11px]"
                />
                <input
                  type="time"
                  value={timeInput}
                  onChange={(e) => setTimeInput(e.target.value)}
                  className="h-7 px-1.5 rounded-lg bg-[var(--k-bg-surface-2)] border border-[var(--k-border-hairline)] text-[11px]"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateMeta(task, { dueAt: null });
                    setDuePopoverOpen(false);
                  }}
                  className="text-[11px] text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] px-1.5 py-1 cursor-pointer"
                >
                  {t('tasks.ctx.clearDue')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ts = combineTaskDateAndTime(dateInput, timeInput);
                    if (ts !== null) void onUpdateMeta(task, { dueAt: ts });
                    setDuePopoverOpen(false);
                  }}
                  className="h-6.5 px-2.5 rounded-lg bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[11px] font-medium cursor-pointer"
                >
                  {t('tasks.quickAdd.applyDate')}
                </button>
              </div>
            </div>
          </PopoverSurface>

          <div className="ml-auto flex items-center gap-1">
            {!task.isStandaloneTask ? (
              <button
                type="button"
                onClick={() => onOpenItem(task.itemId)}
                className="k-interactive h-7 px-2 rounded-lg text-[11px] font-medium text-[var(--k-accent)] bg-[var(--k-accent-soft)] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{t('tasks.sheet.openNoteBtn')}</span>
                <ArrowSquareOut className="w-3 h-3" />
              </button>
            ) : null}
            <button
              type="button"
              title={t('tasks.expand.openPanel')}
              onClick={() => onOpenSideSheet(task.id)}
              className="k-interactive h-7 px-2 rounded-lg text-[11px] text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] inline-flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('tasks.expand.openPanel')}</span>
            </button>
            <button
              type="button"
              title={t('tasks.ctx.deleteTask')}
              onClick={() => void onDelete(task)}
              className="k-interactive w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer"
            >
              <Trash className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Rich Content: Labels/Tags, File & Image Attachments, Links */}
        <TaskRichContentSection
          task={task}
          labels={labels}
          allKnownTags={allKnownTags}
          scopedOrbitId={scopedOrbitId}
          scopedFolderId={scopedFolderId}
          compact
          onUpdateRich={(tk, patch) => onUpdateMeta(tk, patch)}
          onCreateLabel={onCreateLabel}
          onDeleteLabel={onDeleteLabel}
          externalUploadFilesRef={uploadFilesRef}
        />
      </div>
    </motion.div>
  );
};
