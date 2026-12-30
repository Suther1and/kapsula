import { QUICK_SONA, SPRING_SONA } from '../motion-primitives/sona';
import React, { useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  CalendarBlank,
  Check,
  CheckCircle,
  DotsThree,
  FolderPlus,
  ListChecks,
  PencilSimple,
  Plus,
  Sun,
  Trash,
  Tray,
  X,
} from '@phosphor-icons/react';
import NumberFlow from '@number-flow/react';
import type { TaskFolder, TaskFolderInput, TaskFolderUpdateInput } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import {
  TASK_FOLDER_COLOR_SWATCHES,
  TASK_FOLDER_ICONS,
  type TaskFolderIconId,
  resolveTaskFolderIconId,
} from '@shared/task-helpers';
import { ContextMenuSurface, type ContextMenuEntry } from '../ui/ContextMenuSurface';
import { PopoverSurface } from '../ui/PopoverSurface';
import { TASK_FOLDER_ICON_KEYS, TaskFolderIcon } from './TaskFolderIcon';

export type TaskSmartFolderId = 'all' | 'inbox' | 'today' | 'scheduled' | 'done';
export type ActiveTaskFolderKey = TaskSmartFolderId | `folder:${string}`;

export interface TaskFolderSmartCounts {
  all: number;
  inbox: number;
  today: number;
  scheduled: number;
  done: number;
}

interface TaskFoldersSidebarProps {
  folders: TaskFolder[];
  activeKey: ActiveTaskFolderKey;
  onSelect: (key: ActiveTaskFolderKey) => void;
  smartCounts: TaskFolderSmartCounts;
  folderCounts: Map<string, number>;
  scopedOrbitId?: string | null;
  dropTargetFolderId?: string | null;
  onCreateFolder: (input: TaskFolderInput) => Promise<void>;
  onUpdateFolder: (id: string, patch: TaskFolderUpdateInput) => Promise<void>;
  onReorderFolders: (orderedIds: string[]) => Promise<void>;
  onDeleteFolder: (folder: TaskFolder) => Promise<void>;
  onDropTaskToFolder?: (taskId: string, folderId: string | null) => void;
  compact?: boolean;
}

export const TaskFoldersSidebar: React.FC<TaskFoldersSidebarProps> = ({
  folders,
  activeKey,
  onSelect,
  smartCounts,
  folderCounts,
  scopedOrbitId = null,
  dropTargetFolderId = null,
  onCreateFolder,
  onUpdateFolder,
  onReorderFolders,
  onDeleteFolder,
  onDropTaskToFolder,
  compact = false,
}) => {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();

  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(TASK_FOLDER_COLOR_SWATCHES[0]);
  const [newIcon, setNewIcon] = useState<TaskFolderIconId>('folder');
  const [submitting, setSubmitting] = useState(false);

  const [editingFolder, setEditingFolder] = useState<TaskFolder | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<string>(TASK_FOLDER_COLOR_SWATCHES[0]);
  const [editIcon, setEditIcon] = useState<TaskFolderIconId>('folder');

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [dragHoverId, setDragHoverId] = useState<string | null>(null);

  const smartItems: Array<{
    key: TaskSmartFolderId;
    label: string;
    count: number;
    icon: React.ReactNode;
    accentColor?: string;
    dropFolderId?: string;
  }> = [
    {
      key: 'all',
      label: t('tasks.folders.smartAll'),
      count: smartCounts.all,
      icon: <ListChecks weight="duotone" className="w-4 h-4 shrink-0" />,
    },
    {
      key: 'inbox',
      label: t('tasks.folders.smartInbox'),
      count: smartCounts.inbox,
      icon: <Tray weight="duotone" className="w-4 h-4 shrink-0" />,
      dropFolderId: '__inbox__',
    },
    {
      key: 'today',
      label: t('tasks.folders.smartToday'),
      count: smartCounts.today,
      icon: <Sun weight="duotone" className="w-4 h-4 shrink-0" />,
    },
    {
      key: 'scheduled',
      label: t('tasks.folders.smartScheduled'),
      count: smartCounts.scheduled,
      icon: <CalendarBlank weight="duotone" className="w-4 h-4 shrink-0" />,
    },
    {
      key: 'done',
      label: t('tasks.folders.smartDone'),
      count: smartCounts.done,
      icon: <CheckCircle weight="duotone" className="w-4 h-4 shrink-0" />,
    },
  ];

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      await onCreateFolder({
        name: clean,
        color: newColor,
        icon: newIcon,
        orbitId: scopedOrbitId ?? null,
      });
      setNewName('');
      setNewIcon('folder');
      setNewColor(
        TASK_FOLDER_COLOR_SWATCHES[(folders.length + 1) % TASK_FOLDER_COLOR_SWATCHES.length]!
      );
      setCreatingOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const startEditFolder = (folder: TaskFolder) => {
    setOpenMenuId(null);
    setEditingFolder(folder);
    setEditName(folder.name);
    setEditColor(folder.color);
    setEditIcon(resolveTaskFolderIconId(folder.icon));
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFolder) return;
    const clean = editName.trim();
    if (!clean) return;
    await onUpdateFolder(editingFolder.id, {
      name: clean,
      color: editColor,
      icon: editIcon,
    });
    setEditingFolder(null);
  };

  const handleStepFolder = async (folderId: string, delta: -1 | 1) => {
    const idx = folders.findIndex((f) => f.id === folderId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= folders.length) return;
    const copy = [...folders];
    const [moved] = copy.splice(idx, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    setOpenMenuId(null);
    await onReorderFolders(copy.map((f) => f.id));
  };

  const handleNativeDragOver = (e: React.DragEvent, targetId: string) => {
    if (!e.dataTransfer.types.includes('application/x-kapsula-task-id')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragHoverId !== targetId) setDragHoverId(targetId);
  };

  const handleNativeDrop = (e: React.DragEvent, folderId: string | null) => {
    const taskId = e.dataTransfer.getData('application/x-kapsula-task-id');
    setDragHoverId(null);
    if (!taskId) return;
    e.preventDefault();
    onDropTaskToFolder?.(taskId, folderId);
  };

  const buildFolderContextEntries = (folder: TaskFolder, idx: number): ContextMenuEntry[] => [
    {
      type: 'item',
      id: 'edit',
      label: t('tasks.folders.editTitle'),
      icon: <PencilSimple className="w-3.5 h-3.5" />,
      onSelect: () => startEditFolder(folder),
    },
    {
      type: 'item',
      id: 'up',
      label: t('tasks.folders.moveUp'),
      icon: <ArrowUp className="w-3.5 h-3.5" />,
      disabled: idx === 0,
      onSelect: () => void handleStepFolder(folder.id, -1),
    },
    {
      type: 'item',
      id: 'down',
      label: t('tasks.folders.moveDown'),
      icon: <ArrowDown className="w-3.5 h-3.5" />,
      disabled: idx === folders.length - 1,
      onSelect: () => void handleStepFolder(folder.id, 1),
    },
    { type: 'separator', id: 'sep' },
    {
      type: 'item',
      id: 'delete',
      label: t('tasks.folders.delete'),
      icon: <Trash className="w-3.5 h-3.5" />,
      danger: true,
      onSelect: () => void onDeleteFolder(folder),
    },
  ];

  const renderFolderForm = (opts: {
    title: string;
    name: string;
    setName: (v: string) => void;
    color: string;
    setColor: (v: string) => void;
    icon: TaskFolderIconId;
    setIcon: (v: TaskFolderIconId) => void;
    onSubmit: (e: React.FormEvent) => void;
    onCancel: () => void;
    submitLabel: string;
    testIdPrefix: string;
  }) => (
    <form onSubmit={opts.onSubmit} className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold text-[var(--k-ink-primary)]">
          {opts.title}
        </span>
        <button
          type="button"
          onClick={opts.onCancel}
          className="w-5.5 h-5.5 rounded-md inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span
          className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 border border-[var(--k-border-hairline)]"
          style={{ backgroundColor: `${opts.color}1E` }}
        >
          <TaskFolderIcon icon={opts.icon} color={opts.color} className="w-4 h-4" />
        </span>
        <input
          autoFocus
          type="text"
          data-testid={`${opts.testIdPrefix}-name-input`}
          value={opts.name}
          onChange={(e) => opts.setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') opts.onCancel();
          }}
          placeholder={t('tasks.folders.namePlaceholder')}
          className="flex-1 min-w-0 h-7.5 px-2.5 rounded-lg border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] text-[13px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none focus:border-[var(--k-border-focus)]"
        />
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {TASK_FOLDER_COLOR_SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => opts.setColor(hex)}
            style={{ backgroundColor: hex }}
            className={`w-4.5 h-4.5 rounded-full cursor-pointer inline-flex items-center justify-center transition-transform ${
              opts.color.toLowerCase() === hex.toLowerCase()
                ? 'ring-[1.5px] ring-[var(--k-ink-primary)] ring-offset-[1.5px] ring-offset-[var(--k-bg-surface-1)] scale-105'
                : 'opacity-80 hover:opacity-100'
            }`}
          >
            {opts.color.toLowerCase() === hex.toLowerCase() ? (
              <Check weight="bold" className="w-2.5 h-2.5 text-white" />
            ) : null}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-6 gap-1">
        {TASK_FOLDER_ICONS.map((opt) => {
          const active = opts.icon === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              title={t(TASK_FOLDER_ICON_KEYS[opt.id])}
              aria-label={t(TASK_FOLDER_ICON_KEYS[opt.id])}
              onClick={() => opts.setIcon(opt.id)}
              className={`k-interactive h-7 rounded-lg inline-flex items-center justify-center border cursor-pointer ${
                active
                  ? 'border-[var(--k-accent)] bg-[var(--k-accent-soft)]'
                  : 'border-transparent hover:bg-[var(--k-bg-surface-2)]'
              }`}
            >
              <TaskFolderIcon icon={opt.id} color={opts.color} className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={opts.onCancel}
          className="k-interactive h-7 px-2.5 rounded-lg text-[12px] text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] cursor-pointer"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          data-testid={`${opts.testIdPrefix}-submit-btn`}
          disabled={!opts.name.trim() || submitting}
          className="k-interactive h-7 px-3 rounded-lg bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[12px] font-medium cursor-pointer disabled:opacity-45"
        >
          {opts.submitLabel}
        </button>
      </div>
    </form>
  );

  // Compact horizontal Sona tab strip mode (default clean layout — zero double sidebar)
  if (compact) {
    return (
      <LayoutGroup id="task-folders-strip-group">
      <div
        data-testid="task-folders-strip"
        className="flex items-center gap-0.5 overflow-x-auto pb-0.5 k-scroll-hidden"
      >
        {smartItems.map((item) => {
          const active = activeKey === item.key;
          const isDropHot =
            Boolean(item.dropFolderId) &&
            (dropTargetFolderId === item.dropFolderId || dragHoverId === item.dropFolderId);
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              data-pill-managed={!prefersReduced && active && !isDropHot ? 'true' : undefined}
              data-testid={`task-folder-nav-${item.key}`}
              data-task-folder-drop-id={item.dropFolderId}
              onDragOver={item.dropFolderId ? (e) => handleNativeDragOver(e, item.dropFolderId!) : undefined}
              onDragLeave={() => setDragHoverId(null)}
              onDrop={item.dropFolderId ? (e) => handleNativeDrop(e, null) : undefined}
              onClick={() => onSelect(item.key)}
              className={`k-sona-tab ${
                isDropHot ? '!bg-[var(--k-accent-soft)] !text-[var(--k-accent)] ring-1 ring-[var(--k-accent)]/40' : ''
              }`}
            >
              {active && !isDropHot && !prefersReduced ? (
                <motion.span
                  layoutId="task-folder-strip-pill"
                  transition={SPRING_SONA}
                  aria-hidden="true"
                  className="k-nav-active-pill !rounded-[10px] pointer-events-none absolute inset-0"
                />
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <span className={active ? 'text-[var(--k-accent)]' : 'opacity-75'}>{item.icon}</span>
                <span>{item.label}</span>
                {item.count > 0 ? <span className="k-sona-tab-count">{item.count}</span> : null}
              </span>
            </button>
          );
        })}

        {folders.length > 0 ? (
          <span aria-hidden="true" className="k-toolbar-sep" />
        ) : null}

        {folders.map((folder, idx) => {
          const key: ActiveTaskFolderKey = `folder:${folder.id}`;
          const active = activeKey === key;
          const count = folderCounts.get(folder.id) ?? 0;
          const isDropHot = dropTargetFolderId === folder.id || dragHoverId === folder.id;
          return (
            <ContextMenuSurface key={folder.id} entries={buildFolderContextEntries(folder, idx)}>
              <button
                type="button"
                aria-pressed={active}
                data-pill-managed={!prefersReduced && active && !isDropHot ? 'true' : undefined}
                data-testid={`task-folder-item-${folder.id}`}
                data-task-folder-drop-id={folder.id}
                onDragOver={(e) => handleNativeDragOver(e, folder.id)}
                onDragLeave={() => setDragHoverId(null)}
                onDrop={(e) => handleNativeDrop(e, folder.id)}
                onClick={() => onSelect(key)}
                className={`k-sona-tab ${
                  isDropHot ? '!bg-[var(--k-accent-soft)] !text-[var(--k-accent)] ring-1 ring-[var(--k-accent)]/40' : ''
                }`}
              >
                {active && !isDropHot && !prefersReduced ? (
                  <motion.span
                    layoutId="task-folder-strip-pill"
                    transition={SPRING_SONA}
                    aria-hidden="true"
                    className="k-nav-active-pill !rounded-[10px] pointer-events-none absolute inset-0"
                  />
                ) : null}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <TaskFolderIcon icon={folder.icon} color={folder.color} className="w-3.5 h-3.5 shrink-0 opacity-85" />
                  <span className="max-w-[140px] truncate">{folder.name}</span>
                  {count > 0 ? <span className="k-sona-tab-count">{count}</span> : null}
                </span>
              </button>
            </ContextMenuSurface>
          );
        })}

        <PopoverSurface
          open={creatingOpen}
          onOpenChange={setCreatingOpen}
          align="start"
          widthClass="w-64 !p-3"
          trigger={
            <button
              type="button"
              data-testid="task-folder-add-btn"
              title={t('tasks.folders.addBtn')}
              aria-label={t('tasks.folders.addBtn')}
              className="k-btn-subtle w-8 h-8 shrink-0 cursor-pointer ml-0.5"
            >
              <Plus weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" />
            </button>
          }
        >
          {renderFolderForm({
            title: t('tasks.folders.createTitle'),
            name: newName,
            setName: setNewName,
            color: newColor,
            setColor: setNewColor,
            icon: newIcon,
            setIcon: setNewIcon,
            onSubmit: (e) => void handleSubmitCreate(e),
            onCancel: () => setCreatingOpen(false),
            submitLabel: t('common.create'),
            testIdPrefix: 'task-folder-create',
          })}
        </PopoverSurface>
      </div>
      </LayoutGroup>
    );
  }

  return (
    <LayoutGroup id="task-folders-sidebar">
    <aside
      data-testid="task-folders-sidebar"
      className="w-[168px] shrink-0 flex flex-col gap-3 self-start sticky top-3"
    >
      {/* Smart Built-in Views */}
      <nav className="flex flex-col gap-0.5">
        {smartItems.map((item) => {
          const active = activeKey === item.key;
          const isDropHot =
            Boolean(item.dropFolderId) &&
            (dropTargetFolderId === item.dropFolderId || dragHoverId === item.dropFolderId);
          return (
            <button
              key={item.key}
              type="button"
              data-testid={`task-folder-nav-${item.key}`}
              data-task-folder-drop-id={item.dropFolderId}
              onDragOver={item.dropFolderId ? (e) => handleNativeDragOver(e, item.dropFolderId!) : undefined}
              onDragLeave={() => setDragHoverId(null)}
              onDrop={item.dropFolderId ? (e) => handleNativeDrop(e, null) : undefined}
              onClick={() => onSelect(item.key)}
              className={`relative w-full h-10 px-2.5 rounded-xl flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer select-none transition-colors ${
                isDropHot
                  ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] ring-1 ring-[var(--k-accent)]'
                  : active
                    ? 'text-[var(--k-ink-primary)]'
                    : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)]/65'
              }`}
            >
              {active && !isDropHot ? (
                <motion.span
                  layoutId="task-folder-active-pill"
                  transition={SPRING_SONA}
                  className="pointer-events-none absolute inset-0 rounded-xl k-nav-active-pill"
                />
              ) : null}
              <span className="relative z-10 flex items-center gap-2 min-w-0">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              <span className="relative z-10 text-[11px] k-tabular text-[var(--k-ink-muted)] shrink-0">
                <NumberFlow
                  value={item.count}
                  spinTiming={{ duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                  transformTiming={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </span>
            </button>
          );
        })}
      </nav>

      {/* Divider + Custom Folders Heading */}
      <div className="pt-2.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between px-1.5">
          <span className="text-[12px] font-semibold text-[var(--k-ink-muted)]">
            {t('tasks.folders.heading')}
          </span>
          <button
            type="button"
            data-testid="task-folder-add-btn"
            title={t('tasks.folders.addBtn')}
            aria-label={t('tasks.folders.addBtn')}
            onClick={() => {
              setEditingFolder(null);
              setCreatingOpen((v) => !v);
            }}
            className="k-interactive w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-accent)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
          >
            <Plus weight="bold" className="w-3.5 h-3.5" />
          </button>
        </div>

        <AnimatePresence initial={false}>
          {creatingOpen ? (
            <motion.div
              key="create-folder-inline"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={QUICK_SONA}
              className="k-popover-card p-2.5"
            >
              {renderFolderForm({
                title: t('tasks.folders.createTitle'),
                name: newName,
                setName: setNewName,
                color: newColor,
                setColor: setNewColor,
                icon: newIcon,
                setIcon: setNewIcon,
                onSubmit: (e) => void handleSubmitCreate(e),
                onCancel: () => setCreatingOpen(false),
                submitLabel: t('common.create'),
                testIdPrefix: 'task-folder-create',
              })}
            </motion.div>
          ) : null}

          {editingFolder ? (
            <motion.div
              key={`edit-folder-${editingFolder.id}`}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={QUICK_SONA}
              className="k-popover-card p-2.5"
            >
              {renderFolderForm({
                title: t('tasks.folders.editTitle'),
                name: editName,
                setName: setEditName,
                color: editColor,
                setColor: setEditColor,
                icon: editIcon,
                setIcon: setEditIcon,
                onSubmit: (e) => void handleSubmitEdit(e),
                onCancel: () => setEditingFolder(null),
                submitLabel: t('common.save'),
                testIdPrefix: 'task-folder-edit',
              })}
            </motion.div>
          ) : null}
        </AnimatePresence>

        {folders.length === 0 && !creatingOpen ? (
          <button
            type="button"
            onClick={() => setCreatingOpen(true)}
            className="k-interactive rounded-xl hover:bg-[var(--k-bg-surface-2)] px-2.5 py-2 text-left flex items-start gap-2 text-[12px] text-[var(--k-ink-muted)] hover:text-[var(--k-ink-secondary)] cursor-pointer transition-colors"
          >
            <FolderPlus weight="duotone" className="w-4 h-4 shrink-0 mt-0.5 text-[var(--k-accent)]" />
            <span className="leading-snug">{t('tasks.folders.addBtn')}</span>
          </button>
        ) : (
          <div className="flex flex-col gap-0.5">
            {folders.map((folder, idx) => {
              const key: ActiveTaskFolderKey = `folder:${folder.id}`;
              const active = activeKey === key;
              const count = folderCounts.get(folder.id) ?? 0;
              const isDropHot = dropTargetFolderId === folder.id || dragHoverId === folder.id;

              return (
                <ContextMenuSurface
                  key={folder.id}
                  entries={buildFolderContextEntries(folder, idx)}
                >
                  <div
                    data-testid={`task-folder-item-${folder.id}`}
                    data-task-folder-drop-id={folder.id}
                    onDragOver={(e) => handleNativeDragOver(e, folder.id)}
                    onDragLeave={() => setDragHoverId(null)}
                    onDrop={(e) => handleNativeDrop(e, folder.id)}
                    onClick={() => onSelect(key)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(key);
                      }
                    }}
                    className={`group relative w-full h-8.5 px-2 rounded-xl flex items-center justify-between gap-1.5 text-[13px] font-medium cursor-pointer select-none transition-colors ${
                      isDropHot
                        ? 'bg-[var(--k-accent-soft)] text-[var(--k-accent)] ring-1 ring-[var(--k-accent)]'
                        : active
                          ? 'text-[var(--k-ink-primary)]'
                          : 'text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)]/65'
                    }`}
                  >
                    {active && !isDropHot ? (
                      <motion.span
                        layoutId="task-folder-active-pill"
                        transition={SPRING_SONA}
                        className="pointer-events-none absolute inset-0 rounded-xl k-well"
                      />
                    ) : null}

                    <span className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-5.5 h-5.5 rounded-lg inline-flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${folder.color}1C` }}
                      >
                        <TaskFolderIcon
                          icon={folder.icon}
                          color={folder.color}
                          className="w-3.5 h-3.5"
                        />
                      </span>
                      <span className="truncate">{folder.name}</span>
                    </span>

                    <div className="relative z-10 flex items-center gap-1 shrink-0">
                      <span className="text-[11px] k-tabular text-[var(--k-ink-muted)]">
                        <NumberFlow
                          value={count}
                          spinTiming={{ duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                          transformTiming={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                        />
                      </span>
                      <div
                        className={`${
                          openMenuId === folder.id ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
                        } items-center`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <PopoverSurface
                          open={openMenuId === folder.id}
                          onOpenChange={(open) => setOpenMenuId(open ? folder.id : null)}
                          align="end"
                          widthClass="w-44 !p-1"
                          trigger={
                            <button
                              type="button"
                              data-testid={`task-folder-menu-${folder.id}`}
                              aria-label={t('tasks.folders.menuAria', { name: folder.name })}
                              className="w-5.5 h-5.5 rounded-md inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
                            >
                              <DotsThree weight="bold" className="w-3.5 h-3.5" />
                            </button>
                          }
                        >
                          <div className="space-y-0.5 text-[12px]">
                            <button
                              type="button"
                              onClick={() => startEditFolder(folder)}
                              className="k-interactive w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
                            >
                              <PencilSimple className="w-3.5 h-3.5 opacity-80" />
                              <span>{t('tasks.folders.editTitle')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleStepFolder(folder.id, -1)}
                              className="k-interactive w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] cursor-pointer disabled:opacity-40"
                            >
                              <ArrowUp className="w-3.5 h-3.5 opacity-80" />
                              <span>{t('tasks.folders.moveUp')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={idx === folders.length - 1}
                              onClick={() => void handleStepFolder(folder.id, 1)}
                              className="k-interactive w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] cursor-pointer disabled:opacity-40"
                            >
                              <ArrowDown className="w-3.5 h-3.5 opacity-80" />
                              <span>{t('tasks.folders.moveDown')}</span>
                            </button>
                            <div className="my-1 border-t border-[var(--k-border-hairline)]" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onDeleteFolder(folder);
                              }}
                              className="k-interactive w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>{t('tasks.folders.delete')}</span>
                            </button>
                          </div>
                        </PopoverSurface>
                      </div>
                    </div>
                  </div>
                </ContextMenuSurface>
              );
            })}
          </div>
        )}
      </div>
    </aside>
    </LayoutGroup>
  );
};
