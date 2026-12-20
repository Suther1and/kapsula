import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowSquareOut,
  Check,
  Copy,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileDoc,
  FilePdf,
  FileText,
  FileVideo,
  FolderOpen,
  GlobeSimple,
  Hash,
  ImageSquare,
  LinkSimple,
  Paperclip,
  Plus,
  SpinnerGap,
  Tag,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import type {
  TaskAttachment,
  TaskLabel,
  TaskLabelInput,
  TaskLink,
  VaultTaskEntry,
} from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import {
  TASK_LABEL_COLOR_SWATCHES,
  extractDomainFromUrl,
  formatTaskAttachmentSize,
  getScopedTaskLabels,
  normalizeTaskLinkUrl,
  normalizeTaskTag,
} from '@shared/task-helpers';
import { getMediaUrl, friendlyErrorMessage } from '../../lib/format';
import { MAX_UPLOAD_VIDEO_BYTES, readFileAsBytes } from '../../lib/file-bytes';
import { PopoverSurface } from '../ui/PopoverSurface';

export interface TaskRichUpdatePatch {
  attachments?: TaskAttachment[];
  links?: TaskLink[];
  tags?: string[];
  labelIds?: string[];
}

interface TaskRichContentSectionProps {
  task: VaultTaskEntry;
  labels: TaskLabel[];
  allKnownTags: string[];
  scopedOrbitId?: string | null;
  scopedFolderId?: string | null;
  compact?: boolean;
  onUpdateRich: (task: VaultTaskEntry, patch: TaskRichUpdatePatch) => Promise<void> | void;
  onCreateLabel: (input: TaskLabelInput) => Promise<TaskLabel | null>;
  onDeleteLabel: (labelId: string) => Promise<void>;
  externalUploadFilesRef?: React.MutableRefObject<((files: FileList | File[]) => Promise<void>) | null>;
}

function renderFileKindIcon(att: TaskAttachment) {
  const mime = (att.mimeType || '').toLowerCase();
  const ext = (att.originalName || att.filename).split('.').pop()?.toLowerCase() ?? '';
  if (mime.includes('pdf') || ext === 'pdf') {
    return <FilePdf weight="duotone" className="w-4 h-4 text-[#EF4444] shrink-0" />;
  }
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext) || mime.includes('word')) {
    return <FileDoc weight="duotone" className="w-4 h-4 text-[#3B82F6] shrink-0" />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext) || mime.includes('zip') || mime.includes('archive')) {
    return <FileArchive weight="duotone" className="w-4 h-4 text-[#F59E0B] shrink-0" />;
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'flac'].includes(ext)) {
    return <FileAudio weight="duotone" className="w-4 h-4 text-[#8B5CF6] shrink-0" />;
  }
  if (mime.startsWith('video/') || ['mp4', 'mov', 'webm', 'mkv'].includes(ext)) {
    return <FileVideo weight="duotone" className="w-4 h-4 text-[#EC4899] shrink-0" />;
  }
  if (['ts', 'tsx', 'js', 'jsx', 'json', 'py', 'rs', 'go', 'css', 'html', 'sql'].includes(ext)) {
    return <FileCode weight="duotone" className="w-4 h-4 text-[#14B8A6] shrink-0" />;
  }
  if (['txt', 'md', 'csv'].includes(ext) || mime.startsWith('text/')) {
    return <FileText weight="duotone" className="w-4 h-4 text-[#94A3B8] shrink-0" />;
  }
  return <File weight="duotone" className="w-4 h-4 text-[var(--k-ink-secondary)] shrink-0" />;
}

const LinkFavicon: React.FC<{ url?: string | null; className?: string }> = ({
  url,
  className = 'w-3.5 h-3.5',
}) => {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <GlobeSimple weight="duotone" className={`${className} text-[var(--k-accent)] shrink-0`} />;
  }
  return (
    <img
      src={url}
      alt=""
      onError={() => setFailed(true)}
      className={`${className} rounded-sm object-contain shrink-0`}
    />
  );
};

export const TaskRichContentSection: React.FC<TaskRichContentSectionProps> = ({
  task,
  labels,
  allKnownTags,
  scopedOrbitId = null,
  scopedFolderId = null,
  compact = false,
  onUpdateRich,
  onCreateLabel,
  onDeleteLabel,
  externalUploadFilesRef,
}) => {
  const { t, locale } = useI18n();
  const prefersReduced = useReducedMotion();

  const attachments = task.attachments ?? [];
  const links = task.links ?? [];
  const tags = task.tags ?? [];
  const labelIds = task.labelIds ?? [];

  const [uploading, setUploading] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [previewImage, setPreviewImage] = useState<TaskAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [linkDraft, setLinkDraft] = useState('');
  const [unfurlingIds, setUnfurlingIds] = useState<Set<string>>(() => new Set());

  const [labelPickerOpen, setLabelPickerOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState<string>(TASK_LABEL_COLOR_SWATCHES[5]!);
  const [newLabelScoped, setNewLabelScoped] = useState(true);

  const [tagDraft, setTagDraft] = useState('');
  const [tagFocused, setTagFocused] = useState(false);

  const taskRef = useRef(task);
  taskRef.current = task;

  const effectiveScopeOrbit = scopedOrbitId ?? task.orbit ?? null;
  const effectiveScopeFolder = scopedFolderId ?? task.folderId ?? null;
  const hasLocalScope = Boolean(effectiveScopeOrbit || effectiveScopeFolder);

  const scopedLabels = useMemo(
    () =>
      getScopedTaskLabels(labels, {
        orbitId: effectiveScopeOrbit,
        folderId: effectiveScopeFolder,
      }),
    [labels, effectiveScopeOrbit, effectiveScopeFolder]
  );

  const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);

  const assignedLabels = useMemo(
    () =>
      labelIds
        .map((id) => labelMap.get(id))
        .filter((l): l is TaskLabel => Boolean(l && !l.deletedAt)),
    [labelIds, labelMap]
  );

  const imageAttachments = useMemo(
    () => attachments.filter((a) => a.kind === 'image'),
    [attachments]
  );
  const fileAttachments = useMemo(
    () => attachments.filter((a) => a.kind !== 'image'),
    [attachments]
  );

  const tagSuggestions = useMemo(() => {
    const q = normalizeTaskTag(tagDraft) ?? '';
    const existingSet = new Set(tags);
    return allKnownTags
      .filter((tg) => !existingSet.has(tg) && (!q || tg.includes(q)))
      .slice(0, 6);
  }, [allKnownTags, tags, tagDraft]);

  const uploadFiles = useCallback(
    async (filesInput: FileList | File[]) => {
      const files = Array.from(filesInput).filter((f) => f && f.size >= 0);
      if (files.length === 0) return;
      setUploading(true);
      try {
        const added: TaskAttachment[] = [];
        for (const file of files) {
          if (file.size > MAX_UPLOAD_VIDEO_BYTES) {
            toast.error(t('tasks.attachments.errTooLarge'));
            continue;
          }
          const bytes = await readFileAsBytes(file, MAX_UPLOAD_VIDEO_BYTES, undefined, locale);
          if (typeof window.kapsula?.saveTaskAttachment === 'function') {
            const saved = await window.kapsula.saveTaskAttachment({
              bytes,
              fileName: file.name || (file.type.startsWith('image/') ? 'screenshot.png' : 'file.bin'),
              mimeType: file.type || 'application/octet-stream',
            });
            added.push(saved);
          } else {
            // Graceful browser fallback when Electron preload isn't present
            added.push({
              id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              filename: file.name || 'file.bin',
              originalName: file.name || 'file.bin',
              mimeType: file.type || 'application/octet-stream',
              size: bytes.byteLength,
              kind: file.type.startsWith('image/') ? 'image' : 'file',
              addedAt: Date.now(),
            });
          }
        }
        if (added.length > 0) {
          const cur = taskRef.current;
          const next = [...(cur.attachments ?? []), ...added];
          await onUpdateRich(cur, { attachments: next });
          toast.success(
            added.length === 1
              ? t('tasks.attachments.toastAdded', { name: added[0]!.originalName })
              : t('tasks.attachments.toastAddedMany', { count: added.length })
          );
        }
      } catch (err) {
        toast.error(friendlyErrorMessage(err, t('tasks.attachments.errAdd'), locale));
      } finally {
        setUploading(false);
      }
    },
    [onUpdateRich, t, locale]
  );

  useEffect(() => {
    if (externalUploadFilesRef) {
      externalUploadFilesRef.current = uploadFiles;
      return () => {
        externalUploadFilesRef.current = null;
      };
    }
    return undefined;
  }, [externalUploadFilesRef, uploadFiles]);

  const handlePickAttachments = async () => {
    if (uploading) return;
    if (typeof window.kapsula?.pickTaskAttachments === 'function') {
      setUploading(true);
      try {
        const picked = await window.kapsula.pickTaskAttachments();
        if (Array.isArray(picked) && picked.length > 0) {
          const cur = taskRef.current;
          const next = [...(cur.attachments ?? []), ...picked];
          await onUpdateRich(cur, { attachments: next });
          toast.success(
            picked.length === 1
              ? t('tasks.attachments.toastAdded', { name: picked[0]!.originalName })
              : t('tasks.attachments.toastAddedMany', { count: picked.length })
          );
        }
      } catch (err) {
        toast.error(friendlyErrorMessage(err, t('tasks.attachments.errAdd'), locale));
      } finally {
        setUploading(false);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleRemoveAttachment = async (attId: string) => {
    const cur = taskRef.current;
    const next = (cur.attachments ?? []).filter((a) => a.id !== attId);
    await onUpdateRich(cur, { attachments: next });
    if (previewImage?.id === attId) setPreviewImage(null);
    toast(t('tasks.attachments.toastRemoved'));
  };

  const handleAddLink = async (rawInput: string) => {
    const normalized = normalizeTaskLinkUrl(rawInput);
    if (!normalized) {
      toast.error(t('tasks.links.invalidUrl'));
      return;
    }
    const cur = taskRef.current;
    const currentLinks = cur.links ?? [];
    if (currentLinks.some((l) => l.url === normalized)) {
      toast.info(t('tasks.links.alreadyAdded'));
      setLinkDraft('');
      return;
    }

    const domain = extractDomainFromUrl(normalized);
    let fallbackFavicon: string | null = null;
    try {
      fallbackFavicon = `${new URL(normalized).origin}/favicon.ico`;
    } catch {
      fallbackFavicon = null;
    }
    const linkId = `lnk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const initialLink: TaskLink = {
      id: linkId,
      url: normalized,
      title: domain,
      domain,
      faviconUrl: fallbackFavicon,
      addedAt: Date.now(),
    };
    setLinkDraft('');
    const withAdded = [...currentLinks, initialLink];
    await onUpdateRich(cur, { links: withAdded });
    toast.success(t('tasks.links.toastAdded'));

    // Asynchronously unfurl rich link title & metadata
    if (typeof window.kapsula?.unfurlTaskLink === 'function') {
      setUnfurlingIds((prev) => new Set(prev).add(linkId));
      try {
        const res = await window.kapsula.unfurlTaskLink(normalized);
        if (res && (res.title || res.ogImageUrl || res.faviconUrl)) {
          const latest = taskRef.current;
          const latestLinks = latest.links ?? withAdded;
          if (latestLinks.some((l) => l.id === linkId)) {
            const enriched = latestLinks.map((l) =>
              l.id === linkId
                ? {
                    ...l,
                    title: res.title || l.title,
                    domain: res.domain || l.domain,
                    faviconUrl: res.faviconUrl ?? l.faviconUrl,
                    ogImageUrl: res.ogImageUrl ?? l.ogImageUrl,
                  }
                : l
            );
            await onUpdateRich(latest, { links: enriched });
          }
        }
      } catch {
        // Keep domain fallback silently
      } finally {
        setUnfurlingIds((prev) => {
          const next = new Set(prev);
          next.delete(linkId);
          return next;
        });
      }
    }
  };

  const handleRemoveLink = async (linkId: string) => {
    const cur = taskRef.current;
    const next = (cur.links ?? []).filter((l) => l.id !== linkId);
    await onUpdateRich(cur, { links: next });
  };

  const handleToggleLabel = async (labelId: string) => {
    const cur = taskRef.current;
    const prev = cur.labelIds ?? [];
    const next = prev.includes(labelId)
      ? prev.filter((id) => id !== labelId)
      : [...prev, labelId];
    await onUpdateRich(cur, { labelIds: next });
  };

  const handleCreateLabelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLabelName.trim();
    if (!clean) return;
    const created = await onCreateLabel({
      name: clean,
      color: newLabelColor,
      scopeOrbitId: newLabelScoped ? effectiveScopeOrbit : null,
      scopeFolderId: newLabelScoped ? effectiveScopeFolder : null,
    });
    if (created) {
      setNewLabelName('');
      const cur = taskRef.current;
      const prev = cur.labelIds ?? [];
      if (!prev.includes(created.id)) {
        await onUpdateRich(cur, { labelIds: [...prev, created.id] });
      }
    }
  };

  const handleAddTag = async (raw: string) => {
    const clean = normalizeTaskTag(raw);
    setTagDraft('');
    if (!clean) return;
    const cur = taskRef.current;
    const prev = cur.tags ?? [];
    if (prev.includes(clean)) return;
    await onUpdateRich(cur, { tags: [...prev, clean] });
  };

  const handleRemoveTag = async (tag: string) => {
    const cur = taskRef.current;
    const next = (cur.tags ?? []).filter((tg) => tg !== tag);
    await onUpdateRich(cur, { tags: next });
  };

  useEffect(() => {
    if (!previewImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPreviewImage(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewImage]);

  return (
    <div
      data-testid={`task-rich-section-${task.id}`}
      className={compact ? 'space-y-2' : 'space-y-4'}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          if (!dropActive) setDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDropActive(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setDropActive(false);
          void uploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden file input fallback for drag-drop / browser environments */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        data-testid={`task-attachment-file-input-${task.id}`}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void uploadFiles(e.target.files);
          }
          e.currentTarget.value = '';
        }}
      />

      {/* 1. Scoped Labels & Global #Tags */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--k-ink-muted)]">
            <Tag size={13} />
            <span>{t('tasks.labels.heading')}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {assignedLabels.map((lbl) => (
            <span
              key={lbl.id}
              data-testid={`task-assigned-label-${lbl.id}`}
              style={{
                backgroundColor: `${lbl.color}1F`,
                borderColor: `${lbl.color}4A`,
                color: lbl.color,
              }}
              className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-full border text-[11px] font-medium"
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: lbl.color }} />
              <span className="max-w-[140px] truncate">{lbl.name}</span>
              <button
                type="button"
                aria-label={t('common.delete')}
                onClick={() => void handleToggleLabel(lbl.id)}
                className="w-4 h-4 rounded-full inline-flex items-center justify-center hover:bg-black/15 cursor-pointer"
              >
                <X weight="bold" className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}

          {/* Label Picker Popover */}
          <PopoverSurface
            open={labelPickerOpen}
            onOpenChange={setLabelPickerOpen}
            align="start"
            widthClass="w-64 !p-2.5"
            trigger={
              <button
                type="button"
                data-testid={`task-label-picker-btn-${task.id}`}
                className="k-interactive h-6 px-2 rounded-full border border-dashed border-[var(--k-border-strong)] bg-[var(--k-bg-surface-2)]/70 hover:bg-[var(--k-bg-surface-2)] text-[11px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus weight="bold" className="w-2.5 h-2.5 text-[var(--k-accent)]" />
                <span>{t('tasks.labels.addBtn')}</span>
              </button>
            }
          >
            <div className="space-y-2.5">
              {scopedLabels.length === 0 ? (
                <div className="text-[11.5px] text-[var(--k-ink-muted)] py-1">
                  {t('tasks.labels.emptyPicker')}
                </div>
              ) : (
                <div className="max-h-[164px] overflow-y-auto space-y-0.5 pr-0.5">
                  {scopedLabels.map((lbl) => {
                    const checked = labelIds.includes(lbl.id);
                    return (
                      <div
                        key={lbl.id}
                        className="group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)]"
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleLabel(lbl.id)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: lbl.color }}
                          />
                          <span className="text-[12px] text-[var(--k-ink-primary)] truncate">
                            {lbl.name}
                          </span>
                          {checked ? (
                            <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)] ml-auto shrink-0" />
                          ) : null}
                        </button>
                        <button
                          type="button"
                          title={t('tasks.labels.deleteLabel')}
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteLabel(lbl.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 w-5.5 h-5.5 rounded-md inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer shrink-0"
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <form
                onSubmit={(e) => void handleCreateLabelSubmit(e)}
                className="pt-2 border-t border-[var(--k-border-hairline)] space-y-2"
              >
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--k-ink-muted)]">
                  {t('tasks.labels.createHeading')}
                </div>
                <input
                  type="text"
                  data-testid={`task-label-create-input-${task.id}`}
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder={t('tasks.labels.namePlaceholder')}
                  className="w-full h-7.5 px-2.5 rounded-lg border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] text-[12px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none focus:border-[var(--k-border-focus)]"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TASK_LABEL_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewLabelColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-4.5 h-4.5 rounded-full cursor-pointer inline-flex items-center justify-center ${
                        newLabelColor === hex
                          ? 'ring-[1.5px] ring-[var(--k-ink-primary)] ring-offset-[1.5px] ring-offset-[var(--k-bg-elevated)]'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      {newLabelColor === hex ? <Check weight="bold" className="w-2.5 h-2.5 text-white" /> : null}
                    </button>
                  ))}
                </div>
                {hasLocalScope ? (
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--k-ink-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newLabelScoped}
                      onChange={(e) => setNewLabelScoped(e.target.checked)}
                      className="rounded accent-[var(--k-accent)]"
                    />
                    <span>{t('tasks.labels.scopeCurrent')}</span>
                  </label>
                ) : null}
                <button
                  type="submit"
                  data-testid={`task-label-create-submit-${task.id}`}
                  disabled={!newLabelName.trim()}
                  className="k-interactive w-full h-7 rounded-lg bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[11.5px] font-medium cursor-pointer disabled:opacity-45"
                >
                  {t('tasks.labels.createBtn')}
                </button>
              </form>
            </div>
          </PopoverSurface>

          {/* Global #Tags */}
          {tags.map((tg) => (
            <span
              key={tg}
              data-testid={`task-tag-pill-${tg}`}
              className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-full bg-[var(--k-bg-surface-2)] border border-[var(--k-border-hairline)] text-[11px] text-[var(--k-ink-secondary)]"
            >
              <Hash className="w-2.5 h-2.5 opacity-65 shrink-0" />
              <span>{tg}</span>
              <button
                type="button"
                aria-label={t('tasks.tags.removeAria', { tag: tg })}
                onClick={() => void handleRemoveTag(tg)}
                className="w-4 h-4 rounded-full inline-flex items-center justify-center hover:bg-[var(--k-bg-surface-3)] hover:text-[var(--k-ink-primary)] cursor-pointer"
              >
                <X weight="bold" className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}

          <div className="relative">
            <input
              type="text"
              data-testid={`task-tag-input-${task.id}`}
              aria-label={t('tasks.tags.addAria')}
              value={tagDraft}
              onFocus={() => setTagFocused(true)}
              onBlur={() => setTimeout(() => setTagFocused(false), 140)}
              onChange={(e) => {
                const v = e.target.value;
                if (v.includes(',')) {
                  const parts = v.split(',');
                  const toAdd = parts[0] ?? '';
                  if (toAdd.trim()) void handleAddTag(toAdd);
                  setTagDraft(parts.slice(1).join(''));
                } else {
                  setTagDraft(v);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (tagDraft.trim()) void handleAddTag(tagDraft);
                } else if (e.key === 'Escape') {
                  setTagDraft('');
                  setTagFocused(false);
                }
              }}
              placeholder={t('tasks.tags.placeholder')}
              className="h-6 w-[84px] focus:w-[120px] px-2 rounded-full bg-[var(--k-bg-surface-2)]/70 border border-[var(--k-border-hairline)] focus:border-[var(--k-border-focus)] text-[11px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none transition-[width,border-color] duration-150"
            />
            {tagFocused && tagSuggestions.length > 0 ? (
              <div className="absolute left-0 top-7 z-30 min-w-[140px] rounded-xl border border-[var(--k-border-strong)] bg-[var(--k-bg-elevated)] p-1 shadow-[var(--k-shadow-sheet)] flex flex-col gap-0.5">
                {tagSuggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleAddTag(sug);
                    }}
                    className="w-full text-left px-2 py-1 rounded-lg text-[11.5px] text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] flex items-center gap-1 cursor-pointer"
                  >
                    <Hash className="w-3 h-3 opacity-60" />
                    <span className="truncate">{sug}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* 2. File & Image Attachments */}
      <div
        className={`rounded-xl border transition-colors ${compact ? 'p-2 space-y-1.5' : 'p-2.5 space-y-2'} ${
          dropActive
            ? 'border-[var(--k-accent)] bg-[var(--k-accent-soft)]/35 border-dashed'
            : 'border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)]/50'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--k-ink-muted)]">
            <Paperclip size={13} />
            <span>{t('tasks.attachments.heading')}</span>
            {attachments.length > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-[var(--k-bg-surface-2)] text-[10px] k-tabular text-[var(--k-ink-secondary)]">
                {attachments.length}
              </span>
            ) : null}
          </span>

          <button
            type="button"
            data-testid={`task-attach-btn-${task.id}`}
            disabled={uploading}
            onClick={() => void handlePickAttachments()}
            className="k-interactive h-6.5 px-2.5 rounded-lg bg-[var(--k-bg-surface-1)] hover:bg-[var(--k-bg-surface-3)] border border-[var(--k-border-hairline)] text-[11px] font-medium text-[var(--k-ink-primary)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-55"
          >
            {uploading ? (
              <SpinnerGap className="w-3 h-3 animate-spin text-[var(--k-accent)]" />
            ) : (
              <UploadSimple className="w-3 h-3 text-[var(--k-accent)]" />
            )}
            <span>{uploading ? t('tasks.attachments.adding') : t('tasks.attachments.addBtn')}</span>
          </button>
        </div>

        {attachments.length === 0 ? (
          <button
            type="button"
            onClick={() => void handlePickAttachments()}
            className="w-full py-2.5 px-3 rounded-lg border border-dashed border-[var(--k-border-hairline)] hover:border-[var(--k-border-strong)] text-[11.5px] text-[var(--k-ink-muted)] hover:text-[var(--k-ink-secondary)] text-center cursor-pointer transition-colors"
          >
            {dropActive ? t('tasks.expand.dropFilesOverlay') : t('tasks.attachments.empty')}
          </button>
        ) : (
          <div className="space-y-2">
            {/* Image Thumbnails Grid */}
            {imageAttachments.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {imageAttachments.map((att) => {
                  const thumbSrc = getMediaUrl(att.thumbFilename || att.filename);
                  return (
                    <div
                      key={att.id}
                      data-testid={`task-attachment-img-${att.id}`}
                      className={`group relative ${compact ? 'w-[84px] h-[60px]' : 'w-[92px] h-[70px]'} rounded-xl overflow-hidden border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-1)] shrink-0`}
                    >
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={att.originalName}
                          onClick={() => setPreviewImage(att)}
                          className="w-full h-full object-cover cursor-zoom-in transition-transform duration-150 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPreviewImage(att)}
                          className="w-full h-full flex flex-col items-center justify-center gap-1 text-[var(--k-ink-muted)] cursor-pointer"
                        >
                          <ImageSquare weight="duotone" className="w-5 h-5" />
                        </button>
                      )}
                      <div className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-gradient-to-t from-black/75 to-transparent text-[9.5px] text-white truncate pointer-events-none">
                        {att.originalName}
                      </div>
                      <button
                        type="button"
                        title={t('tasks.attachments.remove')}
                        aria-label={t('tasks.attachments.remove')}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveAttachment(att.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 w-5 h-5 rounded-md bg-black/65 text-white hover:bg-[#EF4444] inline-flex items-center justify-center cursor-pointer transition-opacity"
                      >
                        <X weight="bold" className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Document / File Chips */}
            {fileAttachments.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {fileAttachments.map((att) => (
                  <div
                    key={att.id}
                    data-testid={`task-attachment-file-${att.id}`}
                    className="group max-w-full inline-flex items-center gap-1.5 h-8 pl-2 pr-1 rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-1)] hover:border-[var(--k-border-strong)] transition-colors"
                  >
                    <button
                      type="button"
                      title={`${t('tasks.attachments.open')}: ${att.originalName}`}
                      onClick={() => void window.kapsula?.openMediaFile?.(att.filename)}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
                    >
                      {renderFileKindIcon(att)}
                      <span className="text-[12px] font-medium text-[var(--k-ink-primary)] truncate max-w-[170px]">
                        {att.originalName}
                      </span>
                      <span className="text-[10.5px] text-[var(--k-ink-muted)] k-tabular shrink-0">
                        {formatTaskAttachmentSize(att.size, locale)}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={t('tasks.attachments.reveal')}
                      aria-label={t('tasks.attachments.reveal')}
                      onClick={() => void window.kapsula?.revealMediaFile?.(att.filename)}
                      className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title={t('tasks.attachments.remove')}
                      aria-label={t('tasks.attachments.remove')}
                      onClick={() => void handleRemoveAttachment(att.id)}
                      className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer shrink-0"
                    >
                      <X weight="bold" className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* 3. Rich Links inside Task */}
      <div className={`rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)]/50 ${compact ? 'p-2 space-y-1.5' : 'p-2.5 space-y-2'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--k-ink-muted)]">
            <LinkSimple size={13} />
            <span>{t('tasks.links.heading')}</span>
            {links.length > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-[var(--k-bg-surface-2)] text-[10px] k-tabular text-[var(--k-ink-secondary)]">
                {links.length}
              </span>
            ) : null}
          </span>
        </div>

        {links.length > 0 ? (
          <div className="space-y-1.5">
            {links.map((lnk) => {
              const isLoading = unfurlingIds.has(lnk.id);
              return (
                <div
                  key={lnk.id}
                  data-testid={`task-link-card-${lnk.id}`}
                  className="group flex items-center justify-between gap-2 rounded-xl border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-1)] hover:border-[var(--k-border-strong)] px-2.5 py-1.5 transition-colors"
                >
                  <button
                    type="button"
                    title={lnk.url}
                    onClick={() => void window.kapsula?.openExternal?.(lnk.url)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {isLoading ? (
                      <SpinnerGap className="w-3.5 h-3.5 animate-spin text-[var(--k-accent)] shrink-0" />
                    ) : (
                      <LinkFavicon url={lnk.faviconUrl} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-[var(--k-ink-primary)] truncate">
                        {isLoading ? t('tasks.links.loadingTitle') : lnk.title || lnk.domain || lnk.url}
                      </div>
                      <div className="text-[10.5px] text-[var(--k-ink-muted)] truncate">
                        {lnk.domain || extractDomainFromUrl(lnk.url)}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title={t('tasks.links.copy')}
                      aria-label={t('tasks.links.copy')}
                      onClick={() => {
                        void window.kapsula?.copyText?.(lnk.url);
                        toast.success(t('tasks.links.copied'));
                      }}
                      className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title={t('tasks.links.open')}
                      aria-label={t('tasks.links.open')}
                      onClick={() => void window.kapsula?.openExternal?.(lnk.url)}
                      className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-accent)] hover:bg-[var(--k-accent-soft)] cursor-pointer"
                    >
                      <ArrowSquareOut className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title={t('tasks.links.remove')}
                      aria-label={t('tasks.links.remove')}
                      onClick={() => void handleRemoveLink(lnk.id)}
                      className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer"
                    >
                      <X weight="bold" className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (linkDraft.trim()) void handleAddLink(linkDraft);
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            data-testid={`task-link-input-${task.id}`}
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData?.getData('text/plain')?.trim();
              if (text && normalizeTaskLinkUrl(text) && !linkDraft.trim()) {
                e.preventDefault();
                void handleAddLink(text);
              }
            }}
            placeholder={t('tasks.links.placeholder')}
            className="flex-1 min-w-0 h-7.5 px-2.5 rounded-lg border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-1)] text-[12px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none focus:border-[var(--k-border-focus)]"
          />
          <button
            type="submit"
            data-testid={`task-link-add-btn-${task.id}`}
            disabled={!linkDraft.trim()}
            className="k-interactive h-7.5 px-2.5 rounded-lg bg-[var(--k-bg-surface-1)] hover:bg-[var(--k-bg-surface-3)] border border-[var(--k-border-hairline)] text-[11.5px] font-medium text-[var(--k-ink-primary)] cursor-pointer disabled:opacity-45 shrink-0"
          >
            {t('tasks.links.addBtn')}
          </button>
        </form>
      </div>

      {/* Image Preview Lightbox Portal */}
      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {previewImage ? (
                <motion.div
                  key="task-attachment-lightbox"
                  data-testid="task-attachment-lightbox"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  onClick={() => setPreviewImage(null)}
                  className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center p-6"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="max-w-[90vw] max-h-[86vh] flex flex-col items-center gap-3"
                  >
                    <div className="w-full flex items-center justify-between gap-4 px-3 py-2 rounded-xl bg-[var(--k-bg-surface-1)]/90 border border-[var(--k-border-strong)]">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--k-ink-primary)] truncate">
                          {previewImage.originalName}
                        </div>
                        <div className="text-[11px] text-[var(--k-ink-muted)] k-tabular">
                          {formatTaskAttachmentSize(previewImage.size, locale)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title={t('tasks.attachments.copyImage')}
                          onClick={async () => {
                            const ok = await window.kapsula?.copyImage?.(previewImage.filename);
                            if (ok) toast.success(t('tasks.attachments.copiedImage'));
                          }}
                          className="k-interactive h-8 px-2.5 rounded-lg bg-[var(--k-bg-surface-2)] text-[12px] text-[var(--k-ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t('tasks.attachments.copyImage')}</span>
                        </button>
                        <button
                          type="button"
                          title={t('tasks.attachments.reveal')}
                          onClick={() => void window.kapsula?.revealMediaFile?.(previewImage.filename)}
                          className="k-interactive w-8 h-8 rounded-lg bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] inline-flex items-center justify-center cursor-pointer"
                        >
                          <FolderOpen className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title={t('tasks.attachments.open')}
                          onClick={() => void window.kapsula?.openMediaFile?.(previewImage.filename)}
                          className="k-interactive w-8 h-8 rounded-lg bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowSquareOut className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title={t('common.close')}
                          onClick={() => setPreviewImage(null)}
                          className="k-interactive w-8 h-8 rounded-lg bg-[var(--k-bg-surface-2)] text-[var(--k-ink-primary)] inline-flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <motion.img
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      src={getMediaUrl(previewImage.filename) || ''}
                      alt={previewImage.originalName}
                      className="max-w-[88vw] max-h-[72vh] rounded-2xl object-contain border border-white/15 shadow-2xl"
                    />
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </div>
  );
};
