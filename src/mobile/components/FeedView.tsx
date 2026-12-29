import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QUICK_SONA, SPRING_SONA, SPRING_SOFT } from './motion-primitives';
import {
  ArrowClockwise,
  ArrowSquareOut,
  ArrowsDownUp,
  Check,
  CheckSquareOffset,
  Copy,
  DotsThree,
  FileText,
  FolderSimple,
  Globe,
  Image as ImageIcon,
  LinkSimple,
  LockSimple,
  Microphone,
  NotePencil,
  Paperclip,
  Plus,
  Stack,
  PushPin,
  EyeSlash,
  Swatches,
  Trash,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { extractInlineMediaFilenames } from '@shared/sync-contract';
import type { ContentDna, FocusBoard, OrbitDef, VaultItem } from '@shared/types';
import type { MobileDictKey } from '@shared/i18n/mobile-dict';
import { stripLeadingTitle } from '@renderer/lib/format';
import { useMobileI18n } from '../lib/mobile-i18n';
import {
  filterItemsByQuery,
  isMediaItem,
  stripMobileInlineMarkdown,
} from '../lib/mobile-helpers';
import { mobileBridge } from '../native/bridge';
import { BottomSheet } from './BottomSheet';
import { ItemActionSheet, type ActionSheetEntry } from './ItemActionSheet';
import { MobileAudioPlayer } from './MobileAudioPlayer';
import { MobileMediaImage } from './MobileMediaImage';
import { MobilePickerSheet, PickerTriggerChip } from './MobilePickerSheet';
import { SwipeableRow } from './SwipeableRow';

interface FeedViewProps {
  feedMode: FeedMode;
  onFeedModeChange: (mode: FeedMode) => void;
  items: VaultItem[];
  orbits: OrbitDef[];
  boards: FocusBoard[];
  isExpanded: boolean;
  hingeListWidthPx?: number | null;
  hingeRightOffsetPx?: number;
  searchQuery: string;
  selectedOrbitId: string | null;
  selectedBoardId: string | null;
  selectedItemId: string | null;
  onSelectOrbit: (id: string | null) => void;
  onSelectBoard: (id: string | null) => void;
  onSelectItem: (id: string | null) => void;
  onOpenInNotes: (itemId: string) => void;
  onOpenImage: (src: string, caption?: string) => void;
  onCreateOrbit?: (name: string, color: string) => Promise<string>;
  onCreateBoard?: (name: string, color: string) => Promise<string>;
  onUpdateItem: (
    id: string,
    patch: Partial<Pick<VaultItem, 'orbit' | 'focusBoardId' | 'isPinned' | 'isMuted' | 'title' | 'body'>>
  ) => Promise<void>;
  onToggleMarkdownTask?: (itemId: string, taskIndex: number, done: boolean) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onBulkDeleteItems?: (ids: string[]) => Promise<void>;
  onTranscribeVoice?: (item: VaultItem) => Promise<void>;
  onExtractTasks?: (item: VaultItem) => Promise<void>;
  onRefreshLinkPreview?: (item: VaultItem) => Promise<void>;
  onQuickCapture?: () => void;
  ensureMediaUrl: (localName?: string | null) => Promise<string | null>;
}

type FeedMode = 'feed' | 'media';
type DnaFilter = 'all' | 'link' | 'note' | 'shot' | 'voice' | 'doc';
type FeedSort = 'pinned_recent' | 'recent' | 'orbit';

const DNA_CHIPS: Array<{ id: DnaFilter; labelKey: MobileDictKey }> = [
  { id: 'all', labelKey: 'feed.filterAll' },
  { id: 'link', labelKey: 'feed.filterLinks' },
  { id: 'note', labelKey: 'feed.filterNotes' },
  { id: 'shot', labelKey: 'feed.filterShots' },
  { id: 'voice', labelKey: 'feed.filterVoice' },
  { id: 'doc', labelKey: 'feed.filterDocs' },
];

const SORT_LABEL_KEYS: Record<FeedSort, MobileDictKey> = {
  pinned_recent: 'feed.sortPinnedRecent',
  recent: 'feed.sortRecent',
  orbit: 'feed.sortOrbit',
};

const FEED_TASK_RE = /^\s*[-*•]\s+(?:\\\[|\[)([ xX])(?:\\\]|\])\s+(.+)$/;
const FEED_FENCE_RE = /^\s*(```|~~~)/;
const MOBILE_PAGE_SIZE = 60;

type ReadableBodyLine =
  | { kind: 'blank' }
  | { kind: 'text'; text: string }
  | { kind: 'task'; taskIndex: number; done: boolean; text: string };

function cleanReadableFragment(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/^#{1,6}\s+/, '');
}

function parseReadableBodyLines(raw: string): ReadableBodyLine[] {
  const lines = (raw || '').split(/\r?\n/);
  const out: ReadableBodyLine[] = [];
  let activeFence: string | null = null;
  let taskIndex = 0;

  for (const line of lines) {
    const fenceMatch = FEED_FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      if (!activeFence) activeFence = marker;
      else if (activeFence === marker) activeFence = null;
      continue;
    }

    if (!activeFence) {
      const taskMatch = FEED_TASK_RE.exec(line);
      if (taskMatch) {
        const rawText = (taskMatch[2] ?? '').trim();
        if (rawText) {
          out.push({
            kind: 'task',
            taskIndex,
            done: (taskMatch[1] ?? '').toLowerCase() === 'x',
            text: cleanReadableFragment(rawText).trim(),
          });
          taskIndex += 1;
          continue;
        }
      }
    }

    const cleaned = cleanReadableFragment(line);
    if (!cleaned.trim()) {
      if (out.length > 0 && out[out.length - 1]?.kind !== 'blank') {
        out.push({ kind: 'blank' });
      }
    } else {
      out.push({ kind: 'text', text: cleaned });
    }
  }

  while (out.length > 0 && out[out.length - 1]?.kind === 'blank') {
    out.pop();
  }
  return out;
}

export const FeedView: React.FC<FeedViewProps> = ({
  feedMode,
  onFeedModeChange,
  items,
  orbits,
  boards,
  isExpanded,
  hingeListWidthPx,
  hingeRightOffsetPx = 0,
  searchQuery,
  selectedOrbitId,
  selectedBoardId,
  selectedItemId,
  onSelectOrbit,
  onSelectBoard,
  onSelectItem,
  onOpenInNotes,
  onOpenImage,
  onCreateOrbit,
  onCreateBoard,
  onUpdateItem,
  onToggleMarkdownTask,
  onDeleteItem,
  onBulkDeleteItems,
  onTranscribeVoice,
  onExtractTasks,
  onRefreshLinkPreview,
  onQuickCapture,
  ensureMediaUrl,
}) => {
  const {
    t,
    plural,
    intlLocale,
    formatDateCompact,
    formatFileSize,
    formatRelativeDate,
    getDnaLabel,
  } = useMobileI18n();
  const selectedCard = useRef<HTMLElement>(null);
  const [dnaFilter, setDnaFilter] = useState<DnaFilter>('all');
  const [muteFilter, setMuteFilter] = useState<'all' | 'active' | 'muted'>('all');
  const [sortMode, setSortMode] = useState<FeedSort>('pinned_recent');
  const [sortPickerOpen, setSortPickerOpen] = useState(false);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [refreshingLinkId, setRefreshingLinkId] = useState<string | null>(null);

  const runRefreshLink = async (item: VaultItem) => {
    if (!onRefreshLinkPreview || refreshingLinkId) return;
    setRefreshingLinkId(item.id);
    try {
      await onRefreshLinkPreview(item);
    } finally {
      setRefreshingLinkId((cur) => (cur === item.id ? null : cur));
    }
  };

  const runTranscribeVoice = async (item: VaultItem) => {
    if (!onTranscribeVoice || transcribingId) return;
    setTranscribingId(item.id);
    try {
      await onTranscribeVoice(item);
    } finally {
      setTranscribingId((cur) => (cur === item.id ? null : cur));
    }
  };

  const runExtractTasks = async (item: VaultItem) => {
    if (!onExtractTasks || extractingId) return;
    setExtractingId(item.id);
    try {
      await onExtractTasks(item);
    } finally {
      setExtractingId((cur) => (cur === item.id ? null : cur));
    }
  };

  // Action sheet & picker state
  const [actionItem, setActionItem] = useState<VaultItem | null>(null);
  const [orbitPickerTarget, setOrbitPickerTarget] = useState<{
    mode: 'single' | 'bulk';
    itemId?: string;
    currentValue: string;
  } | null>(null);
  const [boardPickerTarget, setBoardPickerTarget] = useState<{
    itemId: string;
    currentValue: string;
  } | null>(null);

  // Multi-select bulk mode
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedBulkIds, setSelectedBulkIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(MOBILE_PAGE_SIZE);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);

  const orbitMap = useMemo(() => new Map(orbits.map((o) => [o.id, o])), [orbits]);
  const boardMap = useMemo(() => new Map(boards.map((b) => [b.id, b])), [boards]);
  const nonSecretItems = useMemo(() => items.filter((it) => it.dna !== 'secret'), [items]);

  const mediaMode = feedMode === 'media';
  const modeItems = useMemo(
    () => mediaMode ? nonSecretItems.filter(isMediaItem) : nonSecretItems,
    [mediaMode, nonSecretItems]
  );
  const filterChips = useMemo(
    () => mediaMode
      ? DNA_CHIPS.filter((chip) => chip.id === 'all' || modeItems.some((item) => item.dna === chip.id))
      : DNA_CHIPS,
    [mediaMode, modeItems]
  );
  const filteredItems = useMemo(() => {
    let list = modeItems;
    if (selectedOrbitId) {
      list = list.filter((it) => it.orbit === selectedOrbitId);
    }
    if (selectedBoardId) {
      list = list.filter((it) => it.focusBoardId === selectedBoardId);
    }
    if (dnaFilter !== 'all') {
      list = list.filter((it) => it.dna === (dnaFilter as ContentDna));
    }
    if (muteFilter === 'active') {
      list = list.filter((it) => !it.isMuted);
    } else if (muteFilter === 'muted') {
      list = list.filter((it) => Boolean(it.isMuted));
    }
    const queried = filterItemsByQuery(list, searchQuery);
    if (sortMode === 'recent') {
      return [...queried].sort(
        (a, b) => (b.contentUpdatedAt || b.updatedAt) - (a.contentUpdatedAt || a.updatedAt)
      );
    }
    if (sortMode === 'orbit') {
      return [...queried].sort((a, b) => {
        const oa = (a.orbit ? orbitMap.get(a.orbit)?.name : '') || '\uffff';
        const ob = (b.orbit ? orbitMap.get(b.orbit)?.name : '') || '\uffff';
        const cmp = oa.localeCompare(ob, intlLocale);
        if (cmp !== 0) return cmp;
        return (b.contentUpdatedAt || b.updatedAt) - (a.contentUpdatedAt || a.updatedAt);
      });
    }
    return queried;
  }, [
    modeItems,
    selectedOrbitId,
    selectedBoardId,
    dnaFilter,
    muteFilter,
    searchQuery,
    sortMode,
    orbitMap,
    intlLocale,
  ]);

  const hasFilters = Boolean(
    dnaFilter !== 'all' || muteFilter !== 'all' || selectedOrbitId || selectedBoardId
  );
  useLayoutEffect(() => {
    if (!filterChips.some((chip) => chip.id === dnaFilter)) setDnaFilter('all');
  }, [filterChips, dnaFilter]);

  const resetFilters = () => {
    setDnaFilter('all');
    setMuteFilter('all');
    onSelectOrbit(null);
    onSelectBoard(null);
    onFeedModeChange('feed');
  };

  const selectedItem = useMemo(() => {
    if (!selectedItemId) return null;
    return filteredItems.find((i) => i.id === selectedItemId) ?? null;
  }, [filteredItems, selectedItemId]);

  useEffect(() => {
    setVisibleCount(MOBILE_PAGE_SIZE);
  }, [feedMode, dnaFilter, muteFilter, selectedOrbitId, selectedBoardId, searchQuery, sortMode]);

  const renderedItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );

  useEffect(() => {
    if (visibleCount >= filteredItems.length) return;
    const el = feedSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filteredItems.length, prev + MOBILE_PAGE_SIZE));
        }
      },
      { rootMargin: '300px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visibleCount, filteredItems.length]);

  const toggleBulkSelection = (id: string) => {
    setSelectedBulkIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitMultiSelect = () => {
    setMultiSelectMode(false);
    setSelectedBulkIds(new Set());
  };

  const buildItemActions = (item: VaultItem): ActionSheetEntry[] => [
    {
      id: 'pin',
      label: item.isPinned ? t('common.unpin') : t('common.pinTop'),
      icon: <PushPin weight={item.isPinned ? 'fill' : 'regular'} className="w-5 h-5" />,
      accent: item.isPinned,
      onSelect: () => {
        void onUpdateItem(item.id, { isPinned: !item.isPinned });
        toast(item.isPinned ? t('common.unpinnedToast') : t('common.pinnedToast'));
      },
    },
    {
      id: 'mute',
      label: item.isMuted ? t('common.unmute') : t('common.mute'),
      icon: <EyeSlash weight={item.isMuted ? 'fill' : 'regular'} className="w-5 h-5" />,
      accent: Boolean(item.isMuted),
      onSelect: () => {
        void onUpdateItem(item.id, { isMuted: !item.isMuted });
        toast(item.isMuted ? t('common.unmutedToast') : t('common.mutedToast'));
      },
    },
    {
      id: 'edit',
      label: t('feed.openInEditor'),
      icon: <NotePencil className="w-5 h-5" />,
      onSelect: () => onOpenInNotes(item.id),
    },
    {
      id: 'orbit',
      label: t('feed.moveToOrbit'),
      subtitle: item.orbit ? orbitMap.get(item.orbit)?.name : t('common.noOrbit'),
      icon: <FolderSimple className="w-5 h-5" />,
      onSelect: () =>
        setOrbitPickerTarget({ mode: 'single', itemId: item.id, currentValue: item.orbit || '' }),
    },
    {
      id: 'board',
      label: t('feed.moveToBoard'),
      subtitle: item.focusBoardId ? boardMap.get(item.focusBoardId)?.name : t('common.noBoard'),
      icon: <Swatches className="w-5 h-5" />,
      onSelect: () =>
        setBoardPickerTarget({ itemId: item.id, currentValue: item.focusBoardId || '' }),
    },
    ...(item.url && onRefreshLinkPreview
      ? [
          {
            id: 'refresh-link',
            label: t('feed.refreshPreview'),
            icon: <ArrowClockwise className="w-5 h-5" />,
            onSelect: () => {
              void runRefreshLink(item);
            },
          } satisfies ActionSheetEntry,
        ]
      : []),
    {
      id: 'copy',
      label: item.url ? t('feed.copyLink') : t('feed.copyText'),
      icon: <Copy className="w-5 h-5" />,
      onSelect: () => {
        const txt = item.url || [item.title, item.body].filter(Boolean).join('\n\n');
        void mobileBridge.copyPlain(txt);
        toast.success(t('common.copied'));
      },
    },
    {
      id: 'multiselect',
      label: t('feed.selectMultiple'),
      icon: <CheckSquareOffset className="w-5 h-5" />,
      onSelect: () => {
        setMultiSelectMode(true);
        setSelectedBulkIds(new Set([item.id]));
      },
    },
    {
      id: 'delete',
      label: t('feed.deleteItem'),
      icon: <Trash className="w-5 h-5" />,
      danger: true,
      onSelect: () => {
        if (selectedItemId === item.id) onSelectItem(null);
        void onDeleteItem(item.id);
      },
    },
  ];

  const renderDetailContent = (item: VaultItem) => {
    const orbit = item.orbit ? orbitMap.get(item.orbit) : null;
    const board = item.focusBoardId ? boardMap.get(item.focusBoardId) : null;
    const readableLines = parseReadableBodyLines(item.body || '');
    const firstLine = readableLines[0];
    if (firstLine?.kind === 'text' && firstLine.text.trim() === item.title) readableLines.shift();
    const inlineImages = extractInlineMediaFilenames(item.body || '').filter(
      (f) => f !== item.imagePath && f !== item.thumbPath
    );
    const hasVoiceTranscript = Boolean(
      (item.mediaMeta?.transcript || '').trim() || readableLines.length > 0
    );

    return (
      <div className="k-feed-detail p-4 space-y-4 [overflow-wrap:anywhere]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              {isExpanded ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--k-bg-surface-2)] text-[12px] font-medium text-[var(--k-ink-secondary)]">
                  {getDnaLabel(item.dna, item.subKind)}
                </span>
              ) : null}
              {orbit ? (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[12px] font-medium text-[var(--k-ink-primary)]"
                  style={{
                    background: `color-mix(in srgb, ${orbit.color} 13%, transparent)`,
                  }}
                >
                  <FolderSimple weight="fill" className="w-3 h-3 shrink-0" style={{ color: orbit.color }} />
                  {orbit.name}
                </span>
              ) : null}
              <span className="text-[12px] text-[var(--k-ink-muted)]">
                {formatRelativeDate(item.contentUpdatedAt || item.createdAt)}
              </span>
            </div>
            <h3 className="text-[18px] font-bold leading-snug text-[var(--k-ink-primary)] k-selectable">
              {item.title || t('common.noTitle')}
            </h3>
          </div>

          {isExpanded ? (
            <button
              type="button"
              onClick={() => onSelectItem(null)}
              aria-label={t('common.closePanel')}
              className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--well)] text-[var(--k-ink-secondary)] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        <MobileMediaImage
          localName={item.imagePath || item.thumbPath}
          fallbackUrl={item.ogImageUrl}
          ensureMediaUrl={ensureMediaUrl}
          alt={item.title || t('common.image')}
          onImageClick={(src) => onOpenImage(src, item.title || undefined)}
          wrapperClassName="rounded-2xl overflow-hidden border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)]"
          className="w-full max-h-72 object-cover block"
        />

        {item.dna === 'voice' || item.mediaType?.startsWith('audio/') ? (
          <MobileAudioPlayer
            mediaPath={item.mediaPath}
            ensureMediaUrl={ensureMediaUrl}
            durationSec={item.mediaDurationSec}
            peaks={item.mediaMeta?.waveformPeaks}
            hasTranscript={hasVoiceTranscript}
            transcribing={transcribingId === item.id}
            extractingTasks={extractingId === item.id}
            onTranscribe={onTranscribeVoice ? () => void runTranscribeVoice(item) : undefined}
            onExtractTasks={
              onExtractTasks && hasVoiceTranscript
                ? () => void runExtractTasks(item)
                : undefined
            }
          />
        ) : null}

        {inlineImages.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {inlineImages.slice(0, 6).map((file) => (
              <MobileMediaImage
                key={file}
                localName={file}
                ensureMediaUrl={ensureMediaUrl}
                alt={item.title || t('feed.notePhotoAlt')}
                onImageClick={(src) => onOpenImage(src, item.title || undefined)}
                wrapperClassName="rounded-xl overflow-hidden border border-[var(--k-border-hairline)] bg-[var(--k-bg-surface-2)] aspect-[4/3]"
                className="w-full h-full object-cover block"
              />
            ))}
          </div>
        ) : null}

        {item.url ? (
          <div className="space-y-1.5">
            {item.mediaMeta?.linkAccess === 'private' ? (
              <div
                data-testid="feed-detail-private-link-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--well)] text-[12px] font-medium text-[var(--k-ink-secondary)]"
              >
                <LockSimple weight="duotone" className="w-3.5 h-3.5 text-[var(--k-amber)] shrink-0" />
                <span>{t('feed.privateLinkBadge')}</span>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void mobileBridge.openExternalUrl(item.url!)}
                className="k-tap flex-1 min-w-0 flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[var(--well)] text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 text-[var(--k-accent)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--k-ink-primary)] truncate">
                      {item.domain || t('feed.openLinkFallback')}
                    </div>
                    <div className="text-[12px] text-[var(--k-ink-muted)] truncate">{item.url}</div>
                  </div>
                </div>
                <ArrowSquareOut className="w-4 h-4 text-[var(--k-ink-secondary)] shrink-0" />
              </button>
              {onRefreshLinkPreview ? (
                <button
                  type="button"
                  data-testid="feed-detail-refresh-link-btn"
                  disabled={refreshingLinkId === item.id}
                  onClick={() => {
                    mobileBridge.haptic('light');
                    void runRefreshLink(item);
                  }}
                  aria-label={t('feed.refreshPreview')}
                  title={t('feed.refreshPreview')}
                  className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-[var(--well)] text-[var(--k-ink-secondary)] disabled:opacity-50 shrink-0"
                >
                  <ArrowClockwise
                    className={`w-4 h-4 ${refreshingLinkId === item.id ? 'animate-spin text-[var(--k-accent)]' : ''}`}
                  />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {readableLines.length > 0 ? (
          <div className="text-[15px] leading-relaxed text-[var(--k-ink-primary)] space-y-1.5 k-selectable">
            {readableLines.map((entry, idx) => {
              if (entry.kind === 'blank') return <div key={idx} className="h-1.5" />;
              if (entry.kind === 'task') {
                return (
                  <button
                    key={idx}
                    type="button"
                    role="checkbox"
                    aria-checked={entry.done}
                    aria-label={entry.text}
                    onClick={(e) => {
                      e.stopPropagation();
                      mobileBridge.haptic(entry.done ? 'light' : 'success');
                      void onToggleMarkdownTask?.(item.id, entry.taskIndex, !entry.done);
                    }}
                    className="w-full min-h-11 flex items-center gap-2 text-left"
                  >
                    <span
                      className={`w-5 h-5 rounded-[5px] border inline-flex items-center justify-center shrink-0 transition-[background-color,border-color] duration-[80ms] ease-out cursor-pointer ${
                        entry.done
                          ? 'bg-[var(--k-emerald)] border-[var(--k-emerald)] text-white'
                          : 'border-[var(--k-border-strong)] bg-[var(--k-bg-surface-1)]'
                      }`}
                    >
                      {entry.done ? <Check weight="bold" className="w-2.5 h-2.5" /> : null}
                    </span>
                    <span className={entry.done ? 'line-through text-[var(--k-ink-muted)]' : ''}>
                      {entry.text}
                    </span>
                  </button>
                );
              }
              return (
                <p key={idx} className="whitespace-pre-wrap">
                  {entry.text}
                </p>
              );
            })}
          </div>
        ) : item.summary?.trim() && item.summary.trim() !== item.title ? (
          <p className="text-[14px] leading-relaxed text-[var(--k-ink-secondary)] k-selectable">
            {item.summary.trim()}
          </p>
        ) : null}

        {item.mediaMeta?.fileName ? (
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[var(--well)]">
            <Paperclip className="w-4 h-4 text-[var(--k-accent)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-[var(--k-ink-primary)] truncate">
                {item.mediaMeta.fileName}
              </div>
              {item.mediaMeta.fileSize ? (
                <div className="text-[12px] text-[var(--k-ink-muted)]">
                  {formatFileSize(item.mediaMeta.fileSize)}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <PickerTriggerChip
            colorDot={orbit?.color}
            icon={
              <FolderSimple
                className="w-4 h-4 shrink-0"
                style={{ color: orbit?.color || 'var(--ink-2)' }}
              />
            }
            label={orbit?.name || t('common.noOrbit')}
            placeholder={!orbit}
            className="k-m-picker flex-auto min-w-0"
            onClick={() =>
              setOrbitPickerTarget({ mode: 'single', itemId: item.id, currentValue: item.orbit || '' })
            }
          />
          <PickerTriggerChip
            colorDot={board?.color}
            icon={
              <Swatches
                className="w-4 h-4 shrink-0"
                style={{ color: board?.color || 'var(--ink-2)' }}
              />
            }
            label={board?.name || t('common.noBoard')}
            placeholder={!board}
            className="k-m-picker flex-auto min-w-0"
            onClick={() =>
              setBoardPickerTarget({ itemId: item.id, currentValue: item.focusBoardId || '' })
            }
          />
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenInNotes(item.id)}
            className="k-pill-raised flex-1 inline-flex items-center justify-center gap-2 min-h-11 px-2 text-[14px] font-semibold"
          >
            <NotePencil className="w-4 h-4" />
            {t('feed.openInEditor')}
          </button>

          <button
            type="button"
            onClick={() => void onUpdateItem(item.id, { isPinned: !item.isPinned })}
            aria-label={item.isPinned ? t('common.unpin') : t('common.pin')}
            aria-pressed={Boolean(item.isPinned)}
            className="k-pill-raised grid place-items-center size-11"
          >
            <PushPin weight={item.isPinned ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectItem(null);
              void onDeleteItem(item.id);
            }}
            aria-label={t('common.delete')}
            className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-[var(--well)] text-[var(--k-danger)]"
          >
            <Trash className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderCard = (item: VaultItem) => {
    const orbit = item.orbit ? orbitMap.get(item.orbit) : null;
    const isSelected = selectedItemId === item.id;
    const isBulkChecked = selectedBulkIds.has(item.id);
    const hasVisual = Boolean(item.thumbPath || item.imagePath || item.ogImageUrl);
    const displayTitle =
      (item.title || '').trim() ||
      (item.body || '').trim().split('\n')[0]?.replace(/^#+\s*/, '').slice(0, 80) ||
      t('common.noTitle');
    const preview = stripLeadingTitle(
      stripMobileInlineMarkdown(item.body || item.summary || ''),
      displayTitle
    );
    const hasVoiceTranscript = Boolean(
      (item.mediaMeta?.transcript || '').trim() || preview.trim()
    );

    const DnaIcon =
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
      <SwipeableRow
        key={item.id}
        className="k-feed-row"
        disabled={multiSelectMode}
        onLongPress={() => setActionItem(item)}
        leftAction={{
          label: item.isPinned ? t('common.unpin') : t('common.pin'),
          icon: <PushPin weight="fill" className="w-4 h-4" />,
          bgClass: 'bg-[var(--k-accent)]',
          textClass: 'text-[var(--k-ink-on-accent)]',
          onTrigger: () => {
            void onUpdateItem(item.id, { isPinned: !item.isPinned });
            toast(item.isPinned ? t('common.unpinnedToast') : t('common.pinnedToast'));
          },
        }}
        rightAction={{
          label: t('common.delete'),
          icon: <Trash weight="fill" className="w-4 h-4" />,
          bgClass: 'bg-[var(--k-danger)]',
          onTrigger: () => {
            if (selectedItemId === item.id) onSelectItem(null);
            void onDeleteItem(item.id);
          },
        }}
      >
        <article
          ref={isSelected ? selectedCard : undefined}
          data-testid={`feed-card-${item.id}`}
          data-muted={item.isMuted ? 'true' : undefined}
          onClick={() => {
            if (multiSelectMode) {
              toggleBulkSelection(item.id);
              return;
            }
            onSelectItem(item.id);
          }}
          data-selected={isBulkChecked || (isSelected && isExpanded) || undefined}
          className="k-m-card overflow-hidden cursor-pointer [overflow-wrap:anywhere]"
        >
          {hasVisual ? (
            <div className="relative h-36 grid place-items-center bg-[var(--well)] overflow-hidden">
              <ImageIcon aria-hidden="true" className="size-7 text-[var(--ink-3)]" />
              <MobileMediaImage
                localName={item.thumbPath || item.imagePath}
                fallbackUrl={item.ogImageUrl}
                ensureMediaUrl={ensureMediaUrl}
                alt={item.title || t('common.attachment')}
                onImageClick={
                  multiSelectMode
                    ? undefined
                    : (src) => onOpenImage(src, item.title || undefined)
                }
                wrapperClassName="absolute inset-0"
                className="w-full h-full object-cover block"
              >
                {item.isPinned ? (
                  <span className="absolute top-2 right-2 inline-flex items-center justify-center w-6 h-6 rounded-lg bg-black/72 text-[var(--k-accent)]">
                    <PushPin weight="fill" className="w-3.5 h-3.5" />
                  </span>
                ) : null}
              </MobileMediaImage>
            </div>
          ) : null}

          <div className="p-[var(--k-m-card-p)] space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 text-[12px] text-[var(--ink-2)]">
              <span className="inline-flex items-center gap-1 min-w-0 truncate">
                {multiSelectMode ? (
                  <span
                    className={`inline-flex items-center justify-center w-4 h-4 rounded-md border shrink-0 ${
                      isBulkChecked
                        ? 'bg-[var(--k-accent)] border-[var(--k-accent)] text-[var(--k-ink-on-accent)]'
                        : 'border-[var(--k-border-strong)]'
                    }`}
                  >
                    {isBulkChecked ? <Check weight="bold" className="w-2.5 h-2.5" /> : null}
                  </span>
                ) : (
                  <DnaIcon
                    weight="duotone"
                    className="w-3.5 h-3.5 text-[var(--k-accent)] shrink-0"
                  />
                )}
                <span className="truncate">{item.domain || getDnaLabel(item.dna, item.subKind)}</span>
              </span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {item.isMuted ? (
                  <EyeSlash weight="fill" className="w-3 h-3 text-[var(--k-ink-muted)] shrink-0" />
                ) : null}
                {item.isPinned && !hasVisual ? (
                  <PushPin weight="fill" className="w-3 h-3 text-[var(--k-accent)] shrink-0" />
                ) : null}
                <span className="whitespace-nowrap">
                  {formatDateCompact(item.contentUpdatedAt || item.createdAt)}
                </span>
                {!multiSelectMode ? (
                  <button
                    type="button"
                    data-testid={`feed-card-more-${item.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      mobileBridge.haptic('light');
                      setActionItem(item);
                    }}
                    aria-label={t('feed.actionsAria')}
                    className="inline-flex items-center justify-center size-11 -my-2.5 -mr-2 rounded-full text-[var(--k-ink-muted)] hover:bg-[var(--k-bg-surface-2)] hover:text-[var(--k-ink-primary)]"
                  >
                    <DotsThree weight="bold" className="size-[22px]" />
                  </button>
                ) : null}
              </span>
            </div>

            <h3 className="text-[17px] tracking-[-0.015em] font-bold leading-snug text-[var(--k-ink-primary)] line-clamp-2">
              {displayTitle}
            </h3>

            {/* Inline Voice Player right on the card! */}
            {item.dna === 'voice' || item.mediaType?.startsWith('audio/') ? (
              <div className="space-y-1.5">
                <MobileAudioPlayer
                  compact
                  mediaPath={item.mediaPath}
                  ensureMediaUrl={ensureMediaUrl}
                  durationSec={item.mediaDurationSec}
                  peaks={item.mediaMeta?.waveformPeaks}
                  hasTranscript={hasVoiceTranscript}
                  transcribing={transcribingId === item.id}
                  onTranscribe={
                    onTranscribeVoice ? () => void runTranscribeVoice(item) : undefined
                  }
                />
                {preview ? (
                  <p className="text-[12px] text-[var(--k-ink-secondary)] line-clamp-2">
                    {preview}
                  </p>
                ) : null}
              </div>
            ) : preview ? (
              <p className="text-[14px] leading-[1.5] text-[var(--ink-2)] line-clamp-2">
                {preview}
              </p>
            ) : null}

            {orbit || item.tags.length > 0 ? (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {orbit ? (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] text-[12px] font-medium text-[var(--k-ink-primary)]"
                    style={{
                      background: `color-mix(in srgb, ${orbit.color} 13%, transparent)`,
                    }}
                  >
                    <FolderSimple weight="fill" className="w-3 h-3 shrink-0" style={{ color: orbit.color }} />
                    {orbit.name}
                  </span>
                ) : null}
                {item.tags.slice(0, 2).map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-0.5 py-0.5 text-[12px] text-[var(--k-ink-muted)]"
                  >
                    <span className="opacity-65">#</span>
                    <span>{tag}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </article>
      </SwipeableRow>
    );
  };

  const masonry = isExpanded && !selectedItem;
  const gridRef = useRef<HTMLDivElement>(null);

  // A single DOM order lets Motion move the same cards into the inspector
  // list. Span the measured height, including late image loads, before paint.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || !masonry) return;
    const cells = Array.from(grid.children) as HTMLElement[];
    const setSpan = (cell: HTMLElement, height: number) => {
      cell.style.gridRowEnd = `span ${Math.ceil(height / 4)}`;
    };
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cell = entry.target as HTMLElement;
        setSpan(cell, entry.borderBoxSize[0]?.blockSize ?? cell.offsetHeight);
      }
    });
    const heights = cells.map((cell) => cell.offsetHeight);
    cells.forEach((cell, i) => {
      setSpan(cell, heights[i]!);
      observer.observe(cell, { box: 'border-box' });
    });
    return () => {
      observer.disconnect();
      cells.forEach((cell) => cell.style.removeProperty('grid-row-end'));
    };
  }, [masonry, renderedItems]);

  // Masonry becomes one column while the inspector is open. Keep the
  // tapped card in view instead of leaving the selection below the fold.
  useLayoutEffect(() => {
    if (isExpanded && selectedItemId) {
      selectedCard.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [isExpanded, selectedItemId]);

  const useHingeSplit = Boolean(isExpanded && selectedItem && hingeListWidthPx && hingeListWidthPx >= 260);

  return (
    <div data-testid="mobile-feed-view" className="flex flex-col h-full min-h-0">
      {modeItems.length > 0 && (
        <div key={feedMode} className="flex items-center gap-1 px-3 pb-1 shrink-0">
          <div className="flex items-center min-w-0 flex-1 overflow-x-auto k-no-scrollbar k-scroll-fade-r pr-6">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  mobileBridge.haptic('light');
                  setDnaFilter(chip.id);
                }}
                aria-pressed={dnaFilter === chip.id}
                className="k-feed-filter"
              >
                {t(chip.labelKey)}
              </button>
            ))}

            {muteFilter !== 'all' || nonSecretItems.some((it) => it.isMuted) ? (
              <button
                type="button"
                onClick={() => {
                  mobileBridge.haptic('light');
                  setMuteFilter((prev) =>
                    prev === 'all' ? 'active' : prev === 'active' ? 'muted' : 'all'
                  );
                }}
                aria-pressed={muteFilter !== 'all'}
                className="k-feed-filter"
              >
                <EyeSlash weight={muteFilter === 'muted' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
                <span className={muteFilter === 'all' ? 'sr-only' : undefined}>
                  {muteFilter === 'all'
                    ? t('feed.muteAll')
                    : muteFilter === 'active'
                      ? t('feed.muteHide')
                      : t('feed.muteOnly')}
                </span>
              </button>
            ) : null}

            {orbits.length > 0 ? (
              <span className="w-[1px] h-4 bg-[var(--k-border-hairline)] mx-1 shrink-0" />
            ) : null}

            {orbits.map((orbit) => {
              const active = selectedOrbitId === orbit.id;
              return (
                <button
                  key={orbit.id}
                  type="button"
                  onClick={() => {
                    mobileBridge.haptic('light');
                    onSelectOrbit(active ? null : orbit.id);
                  }}
                  aria-pressed={active}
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

            {boards.map((board) => {
              const active = selectedBoardId === board.id;
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => {
                    mobileBridge.haptic('light');
                    onSelectBoard(active ? null : board.id);
                  }}
                  aria-pressed={active}
                  className="k-feed-filter"
                >
                  <Swatches
                    weight="duotone"
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: active ? undefined : board.color }}
                  />
                  {board.name}
                </button>
              );
            })}
          </div>
          {isExpanded && (
            <span className="shrink-0 text-[12px] text-[var(--ink-2)]">
              {plural('item', filteredItems.length)}
            </span>
          )}
          <button
            type="button"
            data-testid="feed-sort-btn"
            onClick={() => setSortPickerOpen(true)}
            aria-label={t('feed.sortTitle')}
            title={t(SORT_LABEL_KEYS[sortMode])}
            className="k-tap order-first min-[760px]:order-last grid place-items-center size-11 shrink-0 rounded-full text-[var(--ink-2)] hover:text-[var(--ink)]"
          >
            <ArrowsDownUp className="size-5" />
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        <div
          style={useHingeSplit && hingeListWidthPx ? { width: hingeListWidthPx, flex: 'none' } : undefined}
          className={`${useHingeSplit ? '' : 'flex-1'} min-w-0 flex flex-col h-full min-h-0 relative`}
        >
          <AnimatePresence>
            {multiSelectMode ? (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={QUICK_SONA}
                className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0"
              >
                <span className="text-[13px] font-semibold text-[var(--k-ink-primary)]">
                  {t('feed.selectedCount', { count: selectedBulkIds.size })}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={selectedBulkIds.size === 0}
                    onClick={() =>
                      setOrbitPickerTarget({ mode: 'bulk', currentValue: '' })
                    }
                    className="k-tap inline-flex items-center gap-1 px-2.5 h-11 rounded-xl bg-[var(--k-bg-surface-1)] text-[12px] font-medium text-[var(--k-ink-primary)] disabled:opacity-40"
                  >
                    <FolderSimple className="w-3.5 h-3.5 text-[var(--k-accent)]" />
                    {t('feed.bulkOrbit')}
                  </button>
                  <button
                    type="button"
                    disabled={selectedBulkIds.size === 0}
                    onClick={async () => {
                      const ids = Array.from(selectedBulkIds);
                      if (onBulkDeleteItems) {
                        await onBulkDeleteItems(ids);
                      } else {
                        for (const id of ids) await onDeleteItem(id);
                      }
                      exitMultiSelect();
                    }}
                    className="k-tap inline-flex items-center gap-1 px-2.5 h-11 rounded-xl bg-[var(--k-danger)] text-white text-[12px] font-semibold disabled:opacity-40"
                  >
                    <Trash className="w-3.5 h-3.5" />
                    {t('common.delete')}
                  </button>
                  <button
                    type="button"
                    onClick={exitMultiSelect}
                    aria-label={t('feed.finishBulkAria')}
                    className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[var(--k-bg-surface-1)] text-[var(--k-ink-secondary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            <motion.div
              key={feedMode}
              layoutScroll
              initial={{ opacity: 0.6, x: mediaMode ? 12 : -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={QUICK_SONA}
              className="k-feed-scroll k-scroll k-scroll-fade flex-1 min-h-0 px-4 pt-3 pb-6"
            >
              {filteredItems.length === 0 ? (
                <div className="min-h-full flex flex-col items-center justify-center text-center py-4">
                  <div className="k-m-empty grid place-items-center size-16 mb-4">
                    {feedMode === 'media' ? <ImageIcon size={32} /> : <Stack weight="duotone" size={34} />}
                  </div>
                  <h2 className="text-[21px] font-extrabold">
                    {searchQuery.trim() || hasFilters
                      ? t('feed.emptySearchTitle')
                      : mediaMode ? t('feed.emptyMediaTitle') : t('feed.emptyTitle')}
                  </h2>
                  {hasFilters ? (
                    <button type="button" className="k-pill-raised k-m-round mt-5 px-5 h-11 text-[14px] font-bold" onClick={resetFilters}>
                      {t('feed.resetFilters')}
                    </button>
                  ) : searchQuery.trim() ? (
                    <p className="text-[14px] text-[var(--ink-2)] mt-2 max-w-xs">{t('feed.emptySearchHint')}</p>
                  ) : (
                    <>
                      <p className="text-[14px] text-[var(--ink-2)] mt-2 max-w-[300px] text-balance">
                        {mediaMode ? t('feed.emptyMediaHint') : t('feed.emptyHint')}
                      </p>
                      {onQuickCapture && (
                        <button
                          type="button"
                          onClick={() => {
                            mobileBridge.haptic('light');
                            onQuickCapture();
                          }}
                          className="k-pill-raised k-m-round mt-5 inline-flex items-center gap-2 px-5 h-11 text-[14px] font-bold"
                        >
                          <Plus weight="bold" className="size-4" />
                          {mediaMode ? t('feed.addPhoto') : t('feed.createEntry')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div
                  ref={gridRef}
                  data-testid="feed-grid"
                  className={masonry ? 'grid grid-cols-2 auto-rows-[4px] items-start gap-x-3' : ''}
                >
                  {renderedItems.map((item) => (
                    <motion.div
                      key={item.id}
                      layout="position"
                      layoutDependency={masonry}
                      transition={SPRING_SONA}
                      className="min-w-0 pb-3"
                    >
                      {renderCard(item)}
                    </motion.div>
                  ))}
                </div>
              )}
              {visibleCount < filteredItems.length ? (
                <div ref={feedSentinelRef} aria-hidden="true" className="h-4 w-full" />
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>

        {isExpanded && selectedItem ? (
          <motion.aside
            key={selectedItem.id}
            data-testid="feed-detail-pane"
            initial={{ x: 22, opacity: 0.35 }}
            animate={{ x: 0, opacity: 1 }}
            transition={SPRING_SOFT}
            className={`k-feed-pane k-scroll my-2 mr-3 min-w-0 ${useHingeSplit ? 'flex-1' : 'w-[46%] max-w-[440px] shrink-0'}`}
          >
            {renderDetailContent(selectedItem)}
          </motion.aside>
        ) : null}
      </div>

      {!isExpanded ? (
        <BottomSheet
          open={Boolean(selectedItem)}
          title={selectedItem ? getDnaLabel(selectedItem.dna, selectedItem.subKind) : ''}
          isExpanded={false}
          onClose={() => onSelectItem(null)}
        >
          {selectedItem ? renderDetailContent(selectedItem) : null}
        </BottomSheet>
      ) : null}

      {/* Long-Press / More Action Sheet */}
      <ItemActionSheet
        open={Boolean(actionItem)}
        title={actionItem?.title || t('feed.itemFallback')}
        subtitle={actionItem ? getDnaLabel(actionItem.dna, actionItem.subKind) : undefined}
        actions={actionItem ? buildItemActions(actionItem) : []}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        onClose={() => setActionItem(null)}
      />

      {/* Sort Picker Sheet */}
      <MobilePickerSheet
        open={sortPickerOpen}
        title={t('feed.sortTitle')}
        value={sortMode}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        options={[
          { value: 'pinned_recent', label: t(SORT_LABEL_KEYS.pinned_recent) },
          { value: 'recent', label: t(SORT_LABEL_KEYS.recent) },
          { value: 'orbit', label: t(SORT_LABEL_KEYS.orbit) },
        ]}
        onSelect={(val) => setSortMode(val as FeedSort)}
        onClose={() => setSortPickerOpen(false)}
      />

      {/* Section Picker Sheet */}
      <MobilePickerSheet
        open={Boolean(orbitPickerTarget)}
        title={t('common.pickOrbit')}
        value={orbitPickerTarget?.currentValue ?? ''}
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
          if (!orbitPickerTarget) return;
          if (orbitPickerTarget.mode === 'bulk') {
            const ids = Array.from(selectedBulkIds);
            void Promise.all(ids.map((id) => onUpdateItem(id, { orbit: val }))).then(() => {
              toast.success(t('feed.movedItemsCount', { count: ids.length }));
              exitMultiSelect();
            });
          } else if (orbitPickerTarget.itemId) {
            void onUpdateItem(orbitPickerTarget.itemId, { orbit: val });
            toast.success(t('common.orbitUpdated'));
          }
        }}
        onClose={() => setOrbitPickerTarget(null)}
      />

      {/* Canvas Picker Sheet */}
      <MobilePickerSheet
        open={Boolean(boardPickerTarget)}
        title={t('common.pickBoard')}
        value={boardPickerTarget?.currentValue ?? ''}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        allowCreate={Boolean(onCreateBoard)}
        createPlaceholder={t('common.boardNamePlaceholder')}
        onCreateNew={onCreateBoard}
        options={[
          { value: '', label: t('common.noBoard') },
          ...boards.map((b) => ({
            value: b.id,
            label: b.name,
            color: b.color,
            count: b.itemCount,
          })),
        ]}
        onSelect={(val) => {
          if (!boardPickerTarget) return;
          void onUpdateItem(boardPickerTarget.itemId, { focusBoardId: val || null });
          toast.success(t('common.boardUpdated'));
        }}
        onClose={() => setBoardPickerTarget(null)}
      />
    </div>
  );
};
