import React, { useEffect, useMemo, useRef, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { toast } from 'sonner';
import {
  ArrowSquareOut,
  ArrowsOutSimple,
  CircleNotch,
  FilmStrip,
  FolderSimple,
  GlobeSimple,
  Image as ImageIcon,
  Microphone,
  PencilSimple,
  Play,
  PushPin,
  Sparkle,
  SquaresFour,
  Swatches,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import type { FocusBoard, OrbitDef, VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { matchesBilingualHaystack } from '@shared/bilingual-search';
import { cleanBrokenTextArtifacts } from '@shared/html-entities';
import { getMediaCategory, isMediaItem, type MediaCategory } from '@shared/item-helpers';
import { MAX_UPLOAD_IMAGE_OR_DOC_BYTES, readFileAsBytes } from '../../lib/file-bytes';
import {
  formatRelativeDate,
  friendlyErrorMessage,
  getMediaUrl,
  transcribeItemWithWavFallback,
} from '../../lib/format';
import { playTactileTick } from '../../lib/tactileSound';
import { ContextMenuSurface, type ContextMenuEntry } from '../ui/ContextMenuSurface';
import { CopySlotPill } from '../ui/CopySlotPill';
import { InlineReferenceVideo } from '../ui/InlineReferenceVideo';
import { SegmentedControl } from '../ui/SegmentedControl';
import { WaveformAudioPlayer } from '../ui/WaveformAudioPlayer';
import { ReferenceBoardCanvas } from './ReferenceBoardCanvas';

type MediaFilter = 'all' | MediaCategory;
type MediaViewMode = 'gallery' | 'board';
type MediaDensity = 'comfortable' | 'compact';

interface MediaHubViewProps {
  items: VaultItem[];
  orbits: OrbitDef[];
  focusBoards: FocusBoard[];
  searchQuery: string;
  serverSearchIds: string[] | null;
  soundEnabled: boolean;
  onOpenStudio: (item: VaultItem) => void;
  onOpenLightbox: (item: VaultItem) => void;
  onQuickLook?: (item: VaultItem) => void;
  onHoverItem?: (item: VaultItem | null) => void;
  onTogglePin: (item: VaultItem) => void;
  onMoveToOrbit: (itemId: string, orbitId: string) => void;
  onMoveToBoard: (itemId: string, boardId: string | null) => void;
  onDelete: (id: string) => void;
  onUpdateCanvasPosition: (itemId: string, x: number, y: number) => void;
}

export const MediaHubView: React.FC<MediaHubViewProps> = ({
  items,
  orbits,
  focusBoards,
  searchQuery,
  serverSearchIds,
  soundEnabled,
  onOpenStudio,
  onOpenLightbox,
  onQuickLook,
  onHoverItem,
  onTogglePin,
  onMoveToOrbit,
  onMoveToBoard,
  onDelete,
  onUpdateCanvasPosition,
}) => {
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<MediaFilter>('all');
  const [viewMode, setViewMode] = useState<MediaViewMode>('gallery');
  const [density, setDensity] = useState<MediaDensity>('comfortable');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [failedImgIds, setFailedImgIds] = useState<Record<string, true>>({});
  const [transcribingIds, setTranscribingIds] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleTranscribeAudio = async (e: React.MouseEvent, item: VaultItem) => {
    e.stopPropagation();
    if (transcribingIds[item.id] || !item.mediaPath) return;
    setTranscribingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const res = await transcribeItemWithWavFallback(item);
      if (res.ok && (res.item || res.transcript)) {
        playTactileTick(soundEnabled, 'success');
        toast.success(t('cards.transcribed'));
      } else {
        toast.error(res.error || t('cards.transcribeFailed'));
      }
    } catch (err) {
      toast.error(
        friendlyErrorMessage(err, t('cards.transcribeFailed'), locale)
      );
    } finally {
      setTranscribingIds((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    }
  };

  useEffect(() => {
    if (!dragActive) return;
    const clearDrag = () => setDragActive(false);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    window.addEventListener('blur', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
      window.removeEventListener('blur', clearDrag);
    };
  }, [dragActive]);

  const orbitMap = useMemo(() => {
    const map = new Map<string, OrbitDef>();
    for (const o of orbits) map.set(o.id, o);
    return map;
  }, [orbits]);

  const allMediaItems = useMemo(() => {
    const q = searchQuery.trim();
    const serverSet = serverSearchIds ? new Set(serverSearchIds) : null;
    return items
      .filter((item) => {
        if (!isMediaItem(item)) return false;
        if (!q) return true;
        if (serverSet && serverSet.has(item.id)) return true;
        const hay = [
          item.title,
          item.summary,
          item.body,
          item.ocrText,
          item.domain,
          item.mediaMeta?.transcript,
          item.tags.join(' '),
        ]
          .filter(Boolean)
          .join('\n');
        return matchesBilingualHaystack(hay, q);
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return (b.contentUpdatedAt || b.createdAt) - (a.contentUpdatedAt || a.createdAt);
      });
  }, [items, searchQuery, serverSearchIds]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MediaFilter, number> = {
      all: allMediaItems.length,
      photo: 0,
      video: 0,
      audio: 0,
      link_visual: 0,
    };
    for (const item of allMediaItems) {
      const cat = getMediaCategory(item);
      if (cat) counts[cat] += 1;
    }
    return counts;
  }, [allMediaItems]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return allMediaItems;
    return allMediaItems.filter((item) => getMediaCategory(item) === filter);
  }, [allMediaItems, filter]);

  const visualTiles = useMemo(
    () => filteredItems.filter((item) => getMediaCategory(item) !== 'audio'),
    [filteredItems]
  );

  const audioItems = useMemo(
    () => filteredItems.filter((item) => getMediaCategory(item) === 'audio'),
    [filteredItems]
  );

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    let addedCount = 0;
    try {
      for (const file of files) {
        try {
          const bytes = await readFileAsBytes(
            file,
            MAX_UPLOAD_IMAGE_OR_DOC_BYTES,
            t('error.readFileFailed'),
            locale
          );
          if (file.type.startsWith('image/')) {
            await window.kapsula.capture({
              imageBytes: bytes,
              title: file.name.replace(/\.[^.]+$/, ''),
              source: 'vault_ui',
            });
            addedCount += 1;
          } else if (file.type.startsWith('audio/')) {
            await window.kapsula.capture({
              audioBytes: bytes,
              audioMime: file.type,
              fileName: file.name,
              source: 'vault_ui',
            });
            addedCount += 1;
          } else {
            await window.kapsula.capture({
              fileBytes: bytes,
              fileName: file.name,
              fileMime: file.type || 'application/octet-stream',
              source: 'vault_ui',
            });
            addedCount += 1;
          }
        } catch (err) {
          toast.error(friendlyErrorMessage(err, t('error.uploadFileFailed', { name: file.name }), locale));
        }
      }
      if (addedCount > 0) {
        playTactileTick(soundEnabled, 'success');
        toast.success(
          addedCount === 1 ? t('media.addedOne') : t('media.addedMany', { count: addedCount })
        );
      }
    } finally {
      setUploading(false);
    }
  };

  const buildTileContextMenu = (item: VaultItem, cat: MediaCategory): ContextMenuEntry[] => {
    const entries: ContextMenuEntry[] = [];
    if (cat === 'photo' || cat === 'link_visual') {
      entries.push({
        type: 'item',
        id: 'lightbox',
        label: t('media.ctx.openFullscreen'),
        icon: <ArrowsOutSimple className="w-3.5 h-3.5" />,
        onSelect: () => onOpenLightbox(item),
      });
    } else if (cat === 'video' && item.mediaPath) {
      entries.push({
        type: 'item',
        id: 'open-video',
        label: t('media.ctx.openVideo'),
        icon: <FilmStrip className="w-3.5 h-3.5" />,
        onSelect: () => void window.kapsula.openMediaFile(item.mediaPath!),
      });
    }

    entries.push(
      {
        type: 'item',
        id: 'open-note',
        label: t('media.ctx.openDetails'),
        icon: <PencilSimple className="w-3.5 h-3.5" />,
        onSelect: () => onOpenStudio(item),
      },
      {
        type: 'item',
        id: 'pin',
        label: item.isPinned ? t('ui.quickLook.unpin') : t('cards.ctx.pinTop'),
        icon: <PushPin weight={item.isPinned ? 'fill' : 'regular'} className="w-3.5 h-3.5" />,
        onSelect: () => onTogglePin(item),
      }
    );

    if (item.url) {
      entries.push({
        type: 'item',
        id: 'open-url',
        label: t('media.ctx.openBrowser'),
        icon: <ArrowSquareOut className="w-3.5 h-3.5" />,
        onSelect: () => void window.kapsula.openExternal(item.url!),
      });
    }

    if (orbits.length > 0) {
      entries.push({
        type: 'submenu',
        id: 'orbit',
        label: t('cards.ctx.moveToSection'),
        icon: <FolderSimple className="w-3.5 h-3.5" />,
        items: orbits.map((o) => ({
          type: 'item',
          id: `orbit-${o.id}`,
          label: o.name,
          dotColor: o.color,
          active: item.orbit === o.id,
          onSelect: () => onMoveToOrbit(item.id, o.id),
        })),
      });
    }

    if (focusBoards.length > 0) {
      entries.push({
        type: 'submenu',
        id: 'board',
        label: t('cards.ctx.addToBoard'),
        icon: <Swatches className="w-3.5 h-3.5" />,
        items: [
          {
            type: 'item',
            id: 'board-none',
            label: t('cards.ctx.removeFromBoard'),
            active: !item.focusBoardId,
            onSelect: () => onMoveToBoard(item.id, null),
          },
          ...focusBoards.map((b) => ({
            type: 'item' as const,
            id: `board-${b.id}`,
            label: b.name,
            dotColor: b.color,
            active: item.focusBoardId === b.id,
            onSelect: () => onMoveToBoard(item.id, b.id),
          })),
        ],
      });
    }

    entries.push(
      { type: 'separator', id: 'sep' },
      {
        type: 'item',
        id: 'delete',
        label: t('workspace.toTrashShort'),
        icon: <Trash className="w-3.5 h-3.5" />,
        danger: true,
        onSelect: () => onDelete(item.id),
      }
    );

    return entries;
  };

  const tabs: Array<{ id: MediaFilter; label: string; count: number; icon: React.ReactNode }> = [
    { id: 'all', label: t('media.cat.all'), count: categoryCounts.all, icon: <SquaresFour className="w-3.5 h-3.5" /> },
    { id: 'photo', label: t('media.cat.photo'), count: categoryCounts.photo, icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'video', label: t('media.cat.video'), count: categoryCounts.video, icon: <FilmStrip className="w-3.5 h-3.5" /> },
    { id: 'audio', label: t('media.cat.audio'), count: categoryCounts.audio, icon: <Microphone className="w-3.5 h-3.5" /> },
    { id: 'link_visual', label: t('media.cat.linkVisual'), count: categoryCounts.link_visual, icon: <GlobeSimple className="w-3.5 h-3.5" /> },
  ];

  const gridColumnsClass =
    density === 'compact'
      ? 'grid-cols-2 @[640px]:grid-cols-3 @[940px]:grid-cols-4 @[1240px]:grid-cols-5'
      : 'grid-cols-1 @[560px]:grid-cols-2 @[880px]:grid-cols-3 @[1220px]:grid-cols-4';

  return (
    <div
      data-testid="media-hub-view"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragActive(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer?.files?.length) {
          void handleUploadFiles(e.dataTransfer.files);
        }
      }}
      className="relative w-full space-y-5 @container"
    >
      {/* Drag-and-drop overlay */}
      {dragActive ? (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[var(--k-bg-backdrop)] backdrop-blur-xs">
          <div className="k-sheet-surface px-9 py-7 text-center">
            <div className="k-well w-14 h-14 mx-auto mb-3 rounded-2xl flex items-center justify-center text-[var(--k-accent)]">
              <UploadSimple weight="duotone" className="w-7 h-7" />
            </div>
            <div className="text-[15px] font-semibold text-[var(--k-ink-primary)]">
              {t('media.dropTitle')}
            </div>
            <div className="text-[12px] text-[var(--k-ink-muted)] mt-1">
              {t('media.dropDesc')}
            </div>
          </div>
        </div>
      ) : null}

      {/* Unified Single-Row Media Controls + Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          data-testid="media-category-tabs"
          className="inline-flex items-center gap-1 overflow-x-auto k-scroll-hidden max-w-full"
        >
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                data-testid={`media-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`k-interactive relative inline-flex items-center gap-1.5 h-9 px-2 rounded-[12px] text-[13px] whitespace-nowrap cursor-pointer shrink-0 ${
                  active
                    ? 'k-well font-semibold text-[var(--k-ink-primary)]'
                    : 'font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)]'
                }`}
              >
                <span className={`hidden @[1080px]:inline ${active ? 'text-[var(--k-accent)]' : 'opacity-75'}`}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.count > 0 ? <span className={`text-[11px] k-tabular ${active ? 'text-[var(--k-ink-secondary)]' : 'text-[var(--k-ink-muted)]'}`}>
                  <NumberFlow value={tab.count} />
                </span> : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {viewMode === 'gallery' && visualTiles.length > 0 ? (
            <SegmentedControl<MediaDensity>
              size="sm"
              className="h-9 [&>button]:h-[30px]"
              value={density}
              onChange={setDensity}
              options={[
                { value: 'comfortable', label: t('media.density.comfortable') },
                { value: 'compact', label: t('media.density.compact') },
              ]}
            />
          ) : null}

          <SegmentedControl<MediaViewMode>
            size="sm"
            className="h-9 [&>button]:h-[30px]"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'gallery', label: t('media.mode.gallery'), icon: <SquaresFour className="w-3.5 h-3.5" /> },
              { value: 'board', label: t('workspace.view.board'), icon: <Swatches className="w-3.5 h-3.5" /> },
            ]}
          />

          <button
            type="button"
            data-testid="media-upload-btn"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="k-cta-primary k-focus-ring inline-flex items-center gap-1.5 h-9 px-4 text-[13px] font-semibold cursor-pointer disabled:opacity-55"
          >
            <UploadSimple weight="bold" className="w-3.5 h-3.5" />
            <span>{uploading ? t('common.uploading') : t('common.add')}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </div>
      </div>

      {/* Main Content: Board or Visual Gallery */}
      {viewMode === 'board' ? (
        <ReferenceBoardCanvas
          boardKey="media-hub"
          items={filteredItems}
          orbits={orbits}
          focusBoards={focusBoards}
          onOpenItem={onOpenStudio}
          onQuickLook={onQuickLook}
          onUpdatePosition={onUpdateCanvasPosition}
          onTogglePin={onTogglePin}
          onMoveToOrbit={onMoveToOrbit}
          onMoveToBoard={onMoveToBoard}
          onDelete={onDelete}
        />
      ) : filteredItems.length === 0 ? (
        <div
          key="media-empty"
          data-testid="media-empty-state"
          className="k-empty-stage"
        >
          <div className="k-well w-14 h-14 mx-auto rounded-2xl text-[var(--k-accent)] flex items-center justify-center">
            <ImageIcon weight="duotone" className="w-7 h-7" />
          </div>
          <div className="text-[15.5px] font-semibold text-[var(--k-ink-primary)]">
            {searchQuery.trim()
              ? t('media.emptySearch')
              : filter === 'all'
                ? t('media.emptyAll')
                : t('media.emptyCategory')}
          </div>
          <p className="m-0 text-[12.5px] text-[var(--k-ink-secondary)] max-w-[420px] mx-auto leading-relaxed">
            {t('media.emptyDesc')}
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="k-pill-raised inline-flex items-center gap-1.5 h-10 px-5 text-[14px] font-semibold cursor-pointer"
          >
            <UploadSimple weight="bold" className="w-3.5 h-3.5" />
            <span>{t('media.pickFiles')}</span>
          </button>
        </div>
      ) : (
        <div key="media-gallery" className="space-y-6">
          {/* Visual Photo / Video / Link-Preview Grid */}
          {visualTiles.length > 0 ? (
            <div
              data-testid="media-visual-grid"
              className={`grid gap-4 items-stretch ${gridColumnsClass}`}
            >
              {visualTiles.map((item) => {
                const cat = getMediaCategory(item) || 'photo';
                const localImg = getMediaUrl(item.thumbPath || item.imagePath);
                const imgSrc = localImg || item.ogImageUrl || null;
                const orbit = item.orbit ? orbitMap.get(item.orbit) : undefined;
                const cleanTitle = cleanBrokenTextArtifacts(
                  item.title ||
                    (cat === 'video' ? t('dna.videoRef') : cat === 'link_visual' ? item.domain || t('dna.link') : t('dna.image')),
                  true
                );
                const swatches = (item.colorPalette ?? []).slice(0, 4);

                return (
                  <ContextMenuSurface key={item.id} entries={buildTileContextMenu(item, cat)}>
                    <article
                      data-testid={`media-tile-${item.id}`}
                      onMouseEnter={() => onHoverItem?.(item)}
                      onMouseLeave={() => onHoverItem?.(null)}
                      className="k-card-surface group relative flex flex-col overflow-hidden"
                    >
                      {/* Visual Surface */}
                      {cat === 'video' && item.mediaPath ? (
                        <div className="relative bg-[var(--well)]">
                          <InlineReferenceVideo
                            mediaPath={item.mediaPath}
                            posterPath={item.thumbPath || item.imagePath}
                            heightClass={density === 'compact' ? 'h-[172px]' : 'h-[214px]'}
                            onOpenFull={() => void window.kapsula.openMediaFile(item.mediaPath!)}
                          />
                        </div>
                      ) : (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => onOpenLightbox(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenLightbox(item);
                            }
                          }}
                          className={`relative overflow-hidden bg-[var(--well)] cursor-zoom-in ${
                            density === 'compact' ? 'aspect-[4/3]' : 'aspect-[16/11]'
                          }`}
                        >
                          {imgSrc && !failedImgIds[item.id] ? (
                            <img
                              src={imgSrc}
                              alt={cleanTitle}
                              loading="lazy"
                              onError={() =>
                                setFailedImgIds((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                              }
                              className={
                                cat === 'photo'
                                  ? 'w-full h-full object-contain object-center block transition-transform duration-200 ease-out group-hover:scale-[1.02]'
                                  : 'w-full h-full object-cover object-top block transition-transform duration-200 ease-out group-hover:scale-[1.03]'
                              }
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[var(--k-ink-muted)]">
                              {cat === 'video' ? (
                                <FilmStrip className="w-8 h-8 opacity-50" />
                              ) : (
                                <ImageIcon className="w-8 h-8 opacity-45" />
                              )}
                            </div>
                          )}

                          {cat === 'video' && !item.mediaPath ? (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-black/72 text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
                                <Play weight="fill" className="w-4 h-4 ml-0.5" />
                              </span>
                            </span>
                          ) : null}

                          {/* Subtle hover scrim */}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/72 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-160" />

                          {/* Top-left subtle badge for pinned or link source */}
                          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                            {item.isPinned ? (
                              <span className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-[9px] bg-black/65 backdrop-blur-xs text-[var(--k-accent)] shadow-xs">
                                <PushPin weight="fill" className="w-3 h-3" />
                              </span>
                            ) : null}
                            {cat === 'link_visual' && item.domain ? (
                              <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-black/65 backdrop-blur-xs text-[10.5px] font-medium text-white/92 max-w-[144px] truncate shadow-xs">
                                <GlobeSimple className="w-3 h-3 shrink-0" />
                                <span className="truncate">{item.domain}</span>
                              </span>
                            ) : null}
                          </div>

                          {/* Bottom hover controls: color swatches + Copy / Zoom / Open Note */}
                          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity duration-160">
                            <div className="flex items-center gap-1.5">
                              {swatches.map((hex) => (
                                <button
                                  key={hex}
                                  type="button"
                                  title={t('ui.quickLook.copyColor', { hex })}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void window.kapsula.copyText(hex);
                                    toast.success(t('ui.quickLook.colorCopied', { hex }));
                                  }}
                                  className="k-interactive w-4 h-4 rounded-full shadow-[0_2px_6px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(255,255,255,0.45)] cursor-pointer"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {localImg ? (
                                <CopySlotPill
                                  label={t('cards.photoLabel')}
                                  copiedLabel={t('common.done')}
                                  widthPx={84}
                                  heightPx={26}
                                  tone="secret"
                                  onCopy={() =>
                                    window.kapsula.copyImage(item.imagePath || item.thumbPath || '')
                                  }
                                />
                              ) : null}
                              <button
                                type="button"
                                aria-label={t('cards.openNote')}
                                title={t('cards.openNote')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenStudio(item);
                                }}
                                className="k-interactive inline-flex items-center justify-center w-6.5 h-6.5 rounded-[9px] bg-black/68 backdrop-blur-xs text-white hover:bg-black/88 shadow-xs cursor-pointer"
                              >
                                <PencilSimple className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={t('cards.zoomAria')}
                                title={t('cards.fullscreenTitle')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenLightbox(item);
                                }}
                                className="k-interactive inline-flex items-center justify-center w-6.5 h-6.5 rounded-[9px] bg-black/68 backdrop-blur-xs text-white hover:bg-black/88 shadow-xs cursor-pointer"
                              >
                                <ArrowsOutSimple className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Compact visual caption footer */}
                      <div
                        onClick={() => onOpenStudio(item)}
                        className="px-3.5 py-3 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-medium text-[var(--k-ink-primary)] truncate">
                            {cleanTitle}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[var(--k-ink-muted)]">
                            {orbit ? (
                              <span className="inline-flex items-center gap-1.5 truncate max-w-[120px]">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: orbit.color }}
                                />
                                <span className="truncate">{orbit.name}</span>
                              </span>
                            ) : null}
                            <span className="k-tabular shrink-0">
                              {formatRelativeDate(item.contentUpdatedAt || item.createdAt, locale)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </article>
                  </ContextMenuSurface>
                );
              })}
            </div>
          ) : null}

          {/* Dedicated Audio & Voice Shelf (so audio memos have real waveform players instead of empty image tiles) */}
          {audioItems.length > 0 ? (
            <section data-testid="media-audio-section" className="space-y-3">
              {filter === 'all' ? (
                <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wider text-[var(--k-ink-muted)] px-0.5">
                  <Microphone className="w-3.5 h-3.5 text-[var(--k-accent)]" />
                  <span className="k-tabular">{t('media.audioHeader', { count: audioItems.length })}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 @[700px]:grid-cols-2 gap-3.5">
                {audioItems.map((item) => {
                  const mediaUrl = getMediaUrl(item.mediaPath);
                  const orbit = item.orbit ? orbitMap.get(item.orbit) : undefined;
                  const rawTranscript =
                    item.body?.trim() || item.mediaMeta?.transcript?.trim() || '';
                  const hasTranscript = rawTranscript.length > 0;
                  const transcriptPreview = rawTranscript || item.summary || '';
                  const isTranscribing = Boolean(transcribingIds[item.id]);

                  return (
                    <ContextMenuSurface key={item.id} entries={buildTileContextMenu(item, 'audio')}>
                      <div
                        data-testid={`media-audio-card-${item.id}`}
                        onClick={() => onOpenStudio(item)}
                        className="k-card-surface p-4 flex flex-col gap-3 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="k-well inline-flex items-center justify-center w-8 h-8 rounded-[11px] text-[var(--k-accent)] shrink-0">
                              <Microphone weight="duotone" className="w-4 h-4" />
                            </span>
                            <span className="text-[13.5px] font-semibold text-[var(--k-ink-primary)] truncate">
                              {item.title || t('dna.voiceMemo')}
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--k-ink-muted)] k-tabular shrink-0">
                            {formatRelativeDate(item.contentUpdatedAt || item.createdAt, locale)}
                          </span>
                        </div>

                        {mediaUrl ? (
                          <div onClick={(e) => e.stopPropagation()}>
                            <WaveformAudioPlayer
                              compact
                              src={mediaUrl}
                              fallbackDurationSec={item.mediaDurationSec}
                              peaks={item.mediaMeta?.waveformPeaks}
                              seedKey={item.id}
                            />
                          </div>
                        ) : null}

                        {!hasTranscript && item.mediaPath ? (
                          <div className="flex items-center">
                            <button
                              type="button"
                              data-testid={`media-audio-transcribe-btn-${item.id}`}
                              disabled={isTranscribing}
                              onClick={(e) => void handleTranscribeAudio(e, item)}
                              className={`k-pill-raised inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-medium text-[var(--k-accent)] cursor-pointer disabled:opacity-65 ${
                                isTranscribing ? 'k-beautify-shimmer' : ''
                              }`}
                            >
                              {isTranscribing ? (
                                <CircleNotch weight="bold" className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <Sparkle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{isTranscribing ? t('cards.transcribing') : t('cards.transcribeBtn')}</span>
                            </button>
                          </div>
                        ) : null}

                        {transcriptPreview && transcriptPreview !== item.title ? (
                          <p className="m-0 text-[12px] text-[var(--k-ink-secondary)] line-clamp-2 leading-relaxed">
                            {transcriptPreview}
                          </p>
                        ) : null}

                        {orbit ? (
                          <div className="flex items-center gap-1.5 text-[11px] text-[var(--k-ink-muted)]">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: orbit.color }}
                            />
                            <span>{orbit.name}</span>
                          </div>
                        ) : null}
                      </div>
                    </ContextMenuSurface>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
};
