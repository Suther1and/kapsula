import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import {
  CheckSquare,
  Copy,
  DotsThree,
  FolderSimple,
  NotePencil,
  Plus,
  PushPin,
  Trash,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { isAnyTextNote, isDedicatedNote } from '@shared/item-helpers';
import { parseMarkdownTasks } from '@shared/task-helpers';
import type { FocusBoard, ItemRevision, OrbitDef, VaultItem } from '@shared/types';
import { stripLeadingTitle } from '@renderer/lib/format';
import { useMobileI18n } from '../lib/mobile-i18n';
import { filterItemsByQuery, stripMobileInlineMarkdown } from '../lib/mobile-helpers';
import { mobileBridge } from '../native/bridge';
import { SLIDE_SONA, SPRING_SONA } from './motion-primitives';
import { ItemActionSheet, type ActionSheetEntry } from './ItemActionSheet';
import {
  DRAFT_NOTE_ID,
  MobileNoteEditor,
  type MaterializeDraftInput,
  type NoteDraftBuffer,
} from './MobileNoteEditor';
import { MobilePickerSheet } from './MobilePickerSheet';
import { SwipeableRow } from './SwipeableRow';

interface NotesViewProps {
  items: VaultItem[];
  orbits: OrbitDef[];
  boards: FocusBoard[];
  isExpanded: boolean;
  hingeListWidthPx?: number | null;
  hingeRightOffsetPx?: number;
  searchQuery: string;
  selectedOrbitId: string | null;
  activeNoteId: string | null;
  noteDrafts: Record<string, NoteDraftBuffer>;
  ensureMediaUrl: (localName?: string | null) => Promise<string | null>;
  flushEditorRef: React.MutableRefObject<(() => Promise<void>) | null>;
  onSelectOrbit: (id: string | null) => void;
  onSelectNote: (id: string | null) => void;
  onOpenImage: (src: string, caption?: string) => void;
  onCreateOrbit?: (name: string, color: string) => Promise<string>;
  onCreateBoard?: (name: string, color: string) => Promise<string>;
  onMaterializeDraft: (input: MaterializeDraftInput) => Promise<VaultItem>;
  onDraftChange: (itemId: string, draft: NoteDraftBuffer) => void;
  onDraftSaved: (itemId: string, savedRev: number) => void;
  onSaveNote: (
    itemId: string,
    patch: Partial<
      Pick<
        VaultItem,
        'title' | 'body' | 'orbit' | 'focusBoardId' | 'isPinned' | 'tags' | 'remindAt' | 'linksOut'
      >
    >
  ) => Promise<void>;
  onInsertInlinePhoto?: (source: 'camera' | 'gallery') => Promise<string | null>;
  onAttachPhoto: (itemId: string, source: 'camera' | 'gallery') => Promise<void>;
  listRevisions?: (itemId: string) => ItemRevision[];
  onRevertRevision?: (itemId: string, revisionId: string) => Promise<VaultItem | null>;
  onTranscribeVoice?: (item: VaultItem) => Promise<void>;
  onExtractTasks?: (item: VaultItem) => Promise<void>;
  onPolishNote?: (item: VaultItem) => Promise<void>;
  onOpenExternalItem?: (itemId: string) => void;
  onDeleteNote: (itemId: string) => Promise<void>;
}

const MOBILE_PAGE_SIZE = 60;

function makeVirtualDraftItem(orbitId: string): VaultItem {
  const now = Date.now();
  return {
    id: DRAFT_NOTE_ID,
    dna: 'note',
    subKind: null,
    orbit: orbitId,
    modeCaptured: 'autopilot',
    focusBoardId: null,
    title: '',
    body: '',
    summary: '',
    url: null,
    domain: null,
    platform: null,
    imagePath: null,
    thumbPath: null,
    mediaPath: null,
    mediaType: null,
    mediaDurationSec: null,
    mediaMeta: { inNotesHub: true },
    ogImageUrl: null,
    ocrText: '',
    extractedActions: [],
    colorPalette: [],
    hasEncryptedPayload: false,
    secretMeta: null,
    tags: [],
    source: 'vault_ui',
    externalId: null,
    contentHash: '',
    aiStatus: 'local',
    aiConfidence: null,
    isPinned: false,
    isArchived: false,
    isDemo: false,
    remindAt: null,
    remindedAt: null,
    createdAt: now,
    updatedAt: now,
    contentUpdatedAt: now,
    deletedAt: null,
    canvasX: null,
    canvasY: null,
    canvasW: null,
    canvasH: null,
    canvasFrame: null,
    annotations: [],
    linksOut: [],
    syncVersion: 1,
  };
}

export const NotesView: React.FC<NotesViewProps> = ({
  items,
  orbits,
  boards,
  isExpanded,
  hingeListWidthPx,
  hingeRightOffsetPx = 0,
  searchQuery,
  selectedOrbitId,
  activeNoteId,
  noteDrafts,
  ensureMediaUrl,
  flushEditorRef,
  onSelectOrbit,
  onSelectNote,
  onOpenImage,
  onCreateOrbit,
  onCreateBoard,
  onMaterializeDraft,
  onDraftChange,
  onDraftSaved,
  onSaveNote,
  onInsertInlinePhoto,
  onAttachPhoto,
  listRevisions,
  onRevertRevision,
  onTranscribeVoice,
  onExtractTasks,
  onPolishNote,
  onOpenExternalItem,
  onDeleteNote,
}) => {
  const { t, formatDateCompact } = useMobileI18n();
  const [scope, setScope] = useState<'dedicated' | 'all_text'>('all_text');
  const [actionNote, setActionNote] = useState<VaultItem | null>(null);
  const [orbitPickerNote, setOrbitPickerNote] = useState<VaultItem | null>(null);
  const activeNoteIdRef = useRef(activeNoteId);
  activeNoteIdRef.current = activeNoteId;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const isExpandedRef = useRef(isExpanded);
  isExpandedRef.current = isExpanded;
  const onSelectNoteRef = useRef(onSelectNote);
  onSelectNoteRef.current = onSelectNote;
  const onOpenExternalItemRef = useRef(onOpenExternalItem);
  onOpenExternalItemRef.current = onOpenExternalItem;
  const onMaterializeDraftRef = useRef(onMaterializeDraft);
  onMaterializeDraftRef.current = onMaterializeDraft;
  const onDeleteNoteRef = useRef(onDeleteNote);
  onDeleteNoteRef.current = onDeleteNote;

  const orbitMap = useMemo(() => new Map(orbits.map((o) => [o.id, o])), [orbits]);

  const notes = useMemo(() => {
    let list = items.filter((it) => {
      if (it.id === activeNoteId && it.dna !== 'secret') return true;
      return scope === 'dedicated' ? isDedicatedNote(it) : isAnyTextNote(it);
    });
    if (selectedOrbitId) {
      list = list.filter((it) => it.orbit === selectedOrbitId || it.id === activeNoteId);
    }
    return filterItemsByQuery(list, searchQuery);
  }, [items, scope, selectedOrbitId, searchQuery, activeNoteId]);

  const [visibleCount, setVisibleCount] = useState(MOBILE_PAGE_SIZE);
  const notesSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(MOBILE_PAGE_SIZE);
  }, [scope, selectedOrbitId, searchQuery]);

  const renderedNotes = useMemo(
    () => notes.slice(0, visibleCount),
    [notes, visibleCount]
  );

  useEffect(() => {
    if (visibleCount >= notes.length) return;
    const el = notesSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(notes.length, prev + MOBILE_PAGE_SIZE));
        }
      },
      { rootMargin: '300px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visibleCount, notes.length]);

  const virtualDraft = useMemo(
    () => makeVirtualDraftItem(selectedOrbitId || ''),
    [selectedOrbitId]
  );

  const activeNote = useMemo(() => {
    if (!activeNoteId) return null;
    if (activeNoteId === DRAFT_NOTE_ID) return virtualDraft;
    return items.find((it) => it.id === activeNoteId && it.dna !== 'secret') ?? null;
  }, [items, activeNoteId, virtualDraft]);

  // On expanded Fold screen, auto-select the first note in the right pane if none is selected
  useEffect(() => {
    if (isExpanded && !activeNote && notes.length > 0) {
      onSelectNote(notes[0]!.id);
    }
  }, [isExpanded, activeNote, notes, onSelectNote]);

  // Deferred creation: opens virtual empty draft WITHOUT writing anything to store/cloud!
  const handleNewNote = () => {
    mobileBridge.haptic('light');
    onSelectNote(DRAFT_NOTE_ID);
  };

  const buildNoteActions = (note: VaultItem): ActionSheetEntry[] => [
    {
      id: 'pin',
      label: note.isPinned ? t('common.unpin') : t('common.pinTop'),
      icon: <PushPin weight={note.isPinned ? 'fill' : 'regular'} className="w-5 h-5" />,
      accent: note.isPinned,
      onSelect: () => {
        void onSaveNote(note.id, { isPinned: !note.isPinned });
        toast(note.isPinned ? t('common.unpinnedToast') : t('common.pinnedToast'));
      },
    },
    {
      id: 'orbit',
      label: t('feed.moveToOrbit'),
      subtitle: note.orbit ? orbitMap.get(note.orbit)?.name : t('common.noOrbit'),
      icon: <FolderSimple className="w-5 h-5" />,
      onSelect: () => setOrbitPickerNote(note),
    },
    {
      id: 'copy',
      label: t('feed.copyText'),
      icon: <Copy className="w-5 h-5" />,
      onSelect: () => {
        const text = [note.title, note.body].filter(Boolean).join('\n\n');
        void mobileBridge.copyPlain(text);
        toast.success(t('common.copied'));
      },
    },
    {
      id: 'delete',
      label: t('notes.deleteNote'),
      icon: <Trash className="w-5 h-5" />,
      danger: true,
      onSelect: () => {
        if (activeNoteId === note.id) {
          const next = notes.find((n) => n.id !== note.id);
          onSelectNote(isExpanded ? next?.id ?? null : null);
        }
        void onDeleteNote(note.id);
      },
    },
  ];

  const notesRef = useRef(notes);
  notesRef.current = notes;

  const handleOpenItemStable = useCallback((targetId: string) => {
    const target = itemsRef.current.find((i) => i.id === targetId);
    if (target && target.dna !== 'secret') {
      onSelectNoteRef.current(target.id);
    } else if (onOpenExternalItemRef.current) {
      onOpenExternalItemRef.current(targetId);
    }
  }, []);

  const handleMaterializeDraftStable = useCallback(async (input: MaterializeDraftInput) => {
    const created = await onMaterializeDraftRef.current(input);
    queueMicrotask(() => {
      if (activeNoteIdRef.current === DRAFT_NOTE_ID) {
        onSelectNoteRef.current(created.id);
      }
    });
    return created;
  }, []);

  const handleDeleteNoteStable = useCallback(async (id: string) => {
    await onDeleteNoteRef.current(id);
    const next = notesRef.current.find((n) => n.id !== id);
    onSelectNoteRef.current(isExpandedRef.current ? next?.id ?? null : null);
  }, []);

  const handleBackStable = useCallback(() => {
    onSelectNoteRef.current(null);
  }, []);

  const listVisible = isExpanded || !activeNote;
  const editorVisible = isExpanded || Boolean(activeNote);

  return (
    <div data-testid="mobile-notes-view" className="relative flex h-full min-h-0 overflow-hidden">
      {/* Left / Compact Notes List — slides softly away on compact open, stays clean & borderless on Fold */}
      <motion.div
        data-testid="notes-list-pane"
        initial={false}
        animate={
          isExpanded
            ? { x: 0, opacity: 1, scale: 1, visibility: 'visible' as const }
            : listVisible
              ? { x: 0, opacity: 1, scale: 1, visibility: 'visible' as const }
              : {
                  x: -28,
                  opacity: 0,
                  scale: 0.985,
                  transitionEnd: { visibility: 'hidden' as const },
                }
        }
        transition={SLIDE_SONA}
        aria-hidden={!listVisible}
        style={
          isExpanded && hingeListWidthPx
            ? { width: `${Math.max(240, Math.min(420, hingeListWidthPx))}px` }
            : undefined
        }
        className={`flex flex-col h-full min-h-0 ${
          listVisible ? 'pointer-events-auto' : 'pointer-events-none'
        } ${
          isExpanded
            ? `relative ${hingeListWidthPx ? '' : 'w-[292px] lg:w-[316px]'} shrink-0 bg-transparent`
            : 'absolute inset-0 w-full bg-transparent'
        }`}
      >
        <div className="px-3.5 pt-2 pb-1.5 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <LayoutGroup id="k-notes-scope-toggle">
              <div
                role="tablist"
                aria-label={t('nav.notes')}
                className="inline-flex items-center gap-0.5 min-w-0 overflow-x-auto k-no-scrollbar"
              >
                {(
                  [
                    { id: 'all_text', label: t('notes.modeAllText') },
                    { id: 'dedicated', label: t('notes.modeDedicated') },
                  ] as const
                ).map((s) => {
                  const active = scope === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        mobileBridge.haptic('light');
                        setScope(s.id);
                      }}
                      className={`relative inline-flex items-center justify-center min-h-11 ${
                        isExpanded ? 'px-3 text-[13.5px]' : 'px-3.5 text-[14px]'
                      } rounded-[15px] whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'font-bold text-[var(--ink)]'
                          : 'font-semibold text-[var(--ink-2)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="k-notes-scope-pill"
                          transition={SPRING_SONA}
                          className="pointer-events-none absolute inset-0 rounded-[15px] k-well"
                        />
                      ) : null}
                      <span className="relative z-10">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>

            <button
              type="button"
              data-testid="notes-create-btn"
              onClick={handleNewNote}
              aria-label={t('notes.newFull')}
              title={t('notes.newFull')}
              className="k-tap inline-flex items-center justify-center gap-1 px-2.5 min-h-11 h-11 rounded-[13px] text-[13.5px] font-semibold text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] shrink-0 whitespace-nowrap"
            >
              <Plus weight="bold" className="w-4 h-4 shrink-0" />
              {!isExpanded ? <span>{t('notes.newShort')}</span> : null}
            </button>
          </div>

          {orbits.length > 0 ? (
            <div className="flex items-center overflow-x-auto k-no-scrollbar k-scroll-fade-r pr-5 -mx-0.5 px-0.5">
              <button
                type="button"
                aria-pressed={selectedOrbitId === null}
                onClick={() => {
                  mobileBridge.haptic('light');
                  onSelectOrbit(null);
                }}
                className="k-feed-filter"
              >
                {t('notes.allOrbits')}
              </button>
              {orbits.map((orbit) => {
                const active = selectedOrbitId === orbit.id;
                return (
                  <button
                    key={orbit.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      onSelectOrbit(active ? null : orbit.id);
                    }}
                    className="k-feed-filter"
                  >
                    <FolderSimple
                      weight="fill"
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: orbit.color }}
                    />
                    {orbit.name}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="flex-1 min-h-0 k-scroll k-scroll-fade px-3 pt-1.5 pb-28 space-y-1">
          {notes.length === 0 ? (
            isExpanded ? (
              <div className="px-2 py-8 text-center text-[13px] text-[var(--ink-3)]">
                {t('notes.emptyTitle')}
              </div>
            ) : (
              <div className="min-h-full flex flex-col items-center justify-center text-center py-10 px-5">
                <div className="k-m-empty grid place-items-center size-16 mb-4">
                  <NotePencil weight="duotone" size={32} />
                </div>
                <div className="text-[19px] font-extrabold text-[var(--ink)]">
                  {t('notes.emptyTitle')}
                </div>
                <p className="text-[14px] text-[var(--ink-2)] mt-2 max-w-[280px] text-balance">
                  {t('notes.emptyHint')}
                </p>
                <button
                  type="button"
                  onClick={handleNewNote}
                  className="k-pill-raised k-m-round k-tap mt-5 inline-flex items-center justify-center gap-2 px-5 h-11 text-[14px] font-bold"
                >
                  <Plus weight="bold" className="w-4 h-4" />
                  {t('notes.createNote')}
                </button>
              </div>
            )
          ) : (
            renderedNotes.map((note, idx) => {
              const draft = noteDrafts[note.id];
              const displayBody = draft?.body ?? note.body ?? '';
              const explicitTitle = (draft?.title ?? note.title ?? '').trim();
              const displayTitle =
                explicitTitle ||
                displayBody.trim().split('\n')[0]?.replace(/^#+\s*/, '').slice(0, 80) ||
                t('common.untitledNote');
              const snippet = stripLeadingTitle(stripMobileInlineMarkdown(displayBody), displayTitle);
              const mdTasks = !snippet ? parseMarkdownTasks(displayBody) : [];
              const mdDoneCount = mdTasks.filter((task) => task.done).length;
              const voiceActions = !snippet ? note.mediaMeta?.actionItems ?? [] : [];
              const voiceDoneCount = (note.mediaMeta?.checkedActionIndices ?? []).length;
              const totalTasksCount = mdTasks.length + voiceActions.length;
              const doneTasksCount = mdDoneCount + voiceDoneCount;
              const hasAttachment = Boolean(
                note.imagePath || note.mediaPath || /!\[[^\]]*\]\(/.test(displayBody)
              );
              const orbit = note.orbit ? orbitMap.get(note.orbit) : null;
              const selected = activeNote?.id === note.id;
              const isActiveOnSplit = selected && isExpanded;
              const nextSelected =
                isExpanded && renderedNotes[idx + 1]?.id === activeNote?.id;
              const showHairline = !isActiveOnSplit && !nextSelected && idx < renderedNotes.length - 1;

              return (
                <SwipeableRow
                  key={note.id}
                  onLongPress={() => setActionNote(note)}
                  leftAction={{
                    label: note.isPinned ? t('common.unpin') : t('common.pin'),
                    icon: <PushPin weight="fill" className="w-4 h-4" />,
                    bgClass: 'bg-[var(--k-accent)]',
                    textClass: 'text-[var(--k-ink-on-accent)]',
                    onTrigger: () => {
                      void onSaveNote(note.id, { isPinned: !note.isPinned });
                      toast(note.isPinned ? t('common.unpinnedToast') : t('common.pinnedToast'));
                    },
                  }}
                  rightAction={{
                    label: t('common.delete'),
                    icon: <Trash weight="fill" className="w-4 h-4" />,
                    bgClass: 'bg-[var(--k-danger)]',
                    onTrigger: () => {
                      if (activeNoteId === note.id) {
                        const next = notes.find((n) => n.id !== note.id);
                        onSelectNote(isExpanded ? next?.id ?? null : null);
                      }
                      void onDeleteNote(note.id);
                    },
                  }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    data-testid={`note-row-${note.id}`}
                    data-selected={isActiveOnSplit ? 'true' : undefined}
                    onClick={() => onSelectNote(note.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectNote(note.id);
                      }
                    }}
                    className={`w-full text-left rounded-[16px] px-3.5 py-3 transition-[background-color,box-shadow,transform] duration-150 cursor-pointer active:scale-[0.99] ${
                      isActiveOnSplit
                        ? 'k-well'
                        : `bg-[var(--k-bg-canvas)] hover:bg-[var(--k-bg-surface-1)] ${
                            showHairline ? 'shadow-[inset_0_-1px_0_var(--line)]' : ''
                          }`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--ink)] truncate">
                        {displayTitle}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-3)] tabular-nums shrink-0">
                        {note.isPinned ? (
                          <PushPin weight="fill" className="w-3.5 h-3.5 text-[var(--accent)]" />
                        ) : null}
                        {!isExpanded ? (
                          <span className="whitespace-nowrap">
                            {formatDateCompact(note.contentUpdatedAt || note.createdAt)}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          data-testid={`note-row-more-${note.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            mobileBridge.haptic('light');
                            setActionNote(note);
                          }}
                          aria-label={t('notes.actionsAria')}
                          className="inline-flex items-center justify-center size-11 -mr-2.5 -my-2 rounded-full text-[var(--ink-3)] hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:text-[var(--ink)] shrink-0"
                        >
                          <DotsThree weight="bold" className="size-5" />
                        </button>
                      </span>
                    </div>

                    {snippet ? (
                      <p className="text-[13.5px] text-[var(--ink-2)] line-clamp-2 leading-[1.45] pr-1">
                        {snippet}
                      </p>
                    ) : totalTasksCount > 0 ? (
                      <p className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--ink-2)] tabular-nums">
                        <CheckSquare className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        <span>
                          {totalTasksCount === 1
                            ? doneTasksCount === 1
                              ? t('notes.taskDone')
                              : t('notes.taskOpen')
                            : t('notes.tasksProgress', { done: doneTasksCount, total: totalTasksCount })}
                        </span>
                      </p>
                    ) : hasAttachment ? (
                      <p className="text-[12.5px] text-[var(--ink-3)]">{t('common.attachment')}</p>
                    ) : (
                      <p className="text-[12.5px] text-[var(--ink-3)] italic">{t('notes.emptyNoteItalic')}</p>
                    )}

                    {orbit || isExpanded ? (
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        {orbit ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] text-[12px] font-medium text-[var(--ink)]"
                            style={{
                              background: `color-mix(in srgb, ${orbit.color} 13%, transparent)`,
                            }}
                          >
                            <FolderSimple
                              weight="fill"
                              className="w-3 h-3 shrink-0"
                              style={{ color: orbit.color }}
                            />
                            {orbit.name}
                          </span>
                        ) : <span />}
                        {isExpanded ? (
                          <span className="text-[11.5px] text-[var(--ink-3)] tabular-nums whitespace-nowrap">
                            {formatDateCompact(note.contentUpdatedAt || note.createdAt)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </SwipeableRow>
              );
            })
          )}
          {visibleCount < notes.length ? (
            <div ref={notesSentinelRef} aria-hidden="true" className="h-4 w-full" />
          ) : null}
        </div>
      </motion.div>

      {/* Continuous Single-Mount Editor Pane (never unmounts on Fold compact <-> expanded!) */}
      <motion.div
        data-testid={
          !isExpanded && activeNote
            ? 'mobile-notes-fullscreen-editor'
            : 'notes-editor-split-pane'
        }
        initial={false}
        animate={
          isExpanded
            ? { x: 0, opacity: 1, visibility: 'visible' as const }
            : editorVisible
              ? { x: 0, opacity: 1, visibility: 'visible' as const }
              : {
                  x: '100%',
                  opacity: 0,
                  transitionEnd: { visibility: 'hidden' as const },
                }
        }
        transition={SLIDE_SONA}
        aria-hidden={!editorVisible}
        className={`flex flex-col flex-1 min-w-0 h-full min-h-0 overflow-hidden ${
          editorVisible ? 'pointer-events-auto' : 'pointer-events-none'
        } ${
          isExpanded
            ? 'relative my-2 mr-3 ml-1 rounded-[22px] bg-[image:var(--face)] shadow-[var(--rise)]'
            : 'absolute inset-0 z-10 bg-[var(--k-bg-canvas)]'
        }`}
      >
        {activeNote ? (
          <MobileNoteEditor
            item={activeNote}
            allItems={items}
            draft={noteDrafts[activeNote.id]}
            orbits={orbits}
            boards={boards}
            showBackButton={!isExpanded}
            isExpanded={isExpanded}
            hingeRightOffsetPx={hingeRightOffsetPx}
            ensureMediaUrl={ensureMediaUrl}
            flushRef={flushEditorRef}
            onOpenImage={onOpenImage}
            onOpenItem={handleOpenItemStable}
            onCreateOrbit={onCreateOrbit}
            onCreateBoard={onCreateBoard}
            onMaterializeDraft={handleMaterializeDraftStable}
            onDraftChange={onDraftChange}
            onDraftSaved={onDraftSaved}
            onSave={onSaveNote}
            onInsertInlinePhoto={onInsertInlinePhoto}
            onAttachPhoto={onAttachPhoto}
            listRevisions={listRevisions}
            onRevertRevision={onRevertRevision}
            onTranscribeVoice={onTranscribeVoice}
            onExtractTasks={onExtractTasks}
            onPolishNote={onPolishNote}
            onDelete={handleDeleteNoteStable}
            onBack={handleBackStable}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 text-[var(--ink-3)]">
            <div className="k-m-empty grid place-items-center size-16 mb-4">
              <NotePencil weight="duotone" size={32} />
            </div>
            <div className="text-[17px] font-bold text-[var(--ink)] max-w-[280px] text-balance">
              {t('notes.selectPrompt')}
            </div>
            <button
              type="button"
              onClick={handleNewNote}
              className="k-pill-raised k-m-round k-tap mt-5 inline-flex items-center justify-center gap-2 px-5 h-11 text-[14px] font-semibold"
            >
              <Plus weight="bold" className="w-4 h-4" />
              {t('notes.newFull')}
            </button>
          </div>
        )}
      </motion.div>

      {/* Long-Press Action Sheet */}
      <ItemActionSheet
        open={Boolean(actionNote)}
        title={actionNote?.title || t('notes.fallbackTitle')}
        actions={actionNote ? buildNoteActions(actionNote) : []}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        onClose={() => setActionNote(null)}
      />

      {/* Move to Section Sheet */}
      <MobilePickerSheet
        open={Boolean(orbitPickerNote)}
        title={t('feed.moveToOrbit')}
        value={orbitPickerNote?.orbit || ''}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        allowCreate={Boolean(onCreateOrbit)}
        createPlaceholder={t('common.orbitNamePlaceholder')}
        onCreateNew={onCreateOrbit}
        options={[
          { value: '', label: t('common.noOrbit') },
          ...orbits.map((o) => ({
            value: o.id,
            label: o.name,
            color: o.color,
            count: o.itemCount,
          })),
        ]}
        onSelect={(val) => {
          if (!orbitPickerNote) return;
          void onSaveNote(orbitPickerNote.id, { orbit: val });
          toast.success(t('common.orbitUpdated'));
        }}
        onClose={() => setOrbitPickerNote(null)}
      />
    </div>
  );
};
