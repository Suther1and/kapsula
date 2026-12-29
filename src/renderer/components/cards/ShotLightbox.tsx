import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { QUICK_SONA } from '../motion-primitives/sona';
import { Eyedropper, MapPin, PencilSimple, Trash, X } from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { CanvasAnnotation, VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { getMediaUrl } from '../../lib/format';
import { useScopedAccentStyle } from '../../lib/scoped-accent';
import { CopySlotPill } from '../ui/CopySlotPill';

interface ShotLightboxProps {
  item: VaultItem | null;
  onClose: () => void;
  onEditInStudio?: (item: VaultItem) => void;
  onSaveAnnotations?: (itemId: string, annotations: CanvasAnnotation[]) => Promise<void> | void;
}

declare global {
  interface Window {
    EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
  }
}

function extractCanvasSwatches(imgEl: HTMLImageElement): string[] {
  try {
    const canvas = document.createElement('canvas');
    const w = 36;
    const h = 36;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(imgEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] ?? 0;
      if (a < 180) continue;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const qr = Math.round(r / 32) * 32;
      const qg = Math.round(g / 32) * 32;
      const qb = Math.round(b / 32) * 32;
      const key = `${qr},${qg},${qb}`;
      const prev = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const weight = 1 + Math.floor(sat / 40);
      prev.count += weight;
      prev.r += r * weight;
      prev.g += g * weight;
      prev.b += b * weight;
      buckets.set(key, prev);
    }
    return [...buckets.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((c) => {
        const toHex = (n: number) =>
          Math.min(255, Math.round(n / c.count))
            .toString(16)
            .padStart(2, '0');
        return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`.toUpperCase();
      });
  } catch {
    return [];
  }
}

export const ShotLightbox: React.FC<ShotLightboxProps> = ({
  item,
  onClose,
  onEditInStudio,
  onSaveAnnotations,
}) => {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();
  const scopedAccentStyle = useScopedAccentStyle();
  const [swatches, setSwatches] = useState<string[]>([]);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [draftPin, setDraftPin] = useState<{ xPct: number; yPct: number; text: string } | null>(null);

  useEffect(() => {
    setSwatches(item?.colorPalette ?? []);
    setAnnotateMode(false);
    setDraftPin(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (draftPin) setDraftPin(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, draftPin, onClose]);

  const localImagePath = item ? item.imagePath || item.thumbPath || null : null;
  const src = item
    ? getMediaUrl(localImagePath) || (item.ogImageUrl ? item.ogImageUrl : null)
    : null;
  const annotations = item?.annotations ?? [];

  const handleEyeDropper = async () => {
    if (!window.EyeDropper) {
      toast.info(t('cards.paletteHint'));
      return;
    }
    try {
      const picker = new window.EyeDropper();
      const res = await picker.open();
      if (res?.sRGBHex) {
        const hex = res.sRGBHex.toUpperCase();
        await window.kapsula.copyText(hex);
        setSwatches((prev) => [hex, ...prev.filter((p) => p !== hex)].slice(0, 7));
        toast.success(t('ui.quickLook.colorCopied', { hex }));
      }
    } catch {
      // User cancelled EyeDropper
    }
  };

  const commitDraftPin = async () => {
    if (!item || !draftPin || !draftPin.text.trim()) {
      setDraftPin(null);
      return;
    }
    const next: CanvasAnnotation[] = [
      ...annotations,
      {
        id: crypto.randomUUID(),
        xPct: draftPin.xPct,
        yPct: draftPin.yPct,
        text: draftPin.text.trim().slice(0, 180),
      },
    ];
    await onSaveAnnotations?.(item.id, next);
    setDraftPin(null);
    setAnnotateMode(false);
  };

  const lightboxTree = (
    <AnimatePresence>
      {item ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          style={scopedAccentStyle}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={QUICK_SONA}
          onClick={onClose}
          className="fixed inset-0 z-[9999] flex flex-col bg-black/90 backdrop-blur-md"
        >
          {/* Top-Pinned Lightbox Header Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-3 shrink-0 text-[#f4f3ee]"
          >
            <div className="min-w-0">
              <div className="text-[15px] font-semibold truncate">{item.title || t('dna.image')}</div>
              {item.summary && item.summary !== item.title ? (
                <div className="text-[12px] text-[#aba9a0] truncate max-w-[520px] mt-0.5">
                  {item.summary}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Dominant HEX Swatches + Eyedropper */}
              {swatches.length > 0 ? (
                <div className="flex items-center gap-1 rounded-[13px] bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] px-2 py-1">
                  {swatches.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      title={t('ui.quickLook.copyColor', { hex })}
                      onClick={() => {
                        void window.kapsula.copyText(hex);
                        toast.success(t('ui.quickLook.colorCopied', { hex }));
                      }}
                      className="k-interactive flex items-center gap-1.5 rounded-[9px] px-1.5 py-0.5 hover:bg-white/14 cursor-pointer"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)] shrink-0"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="k-mono k-tabular text-[10.5px] text-white/90">{hex}</span>
                    </button>
                  ))}
                  {window.EyeDropper ? (
                    <button
                      type="button"
                      onClick={() => void handleEyeDropper()}
                      title={t('cards.colorPickerTitle')}
                      className="k-interactive w-6.5 h-6.5 rounded-[8px] hover:bg-white/14 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Eyedropper className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {onSaveAnnotations ? (
                <button
                  type="button"
                  onClick={() => setAnnotateMode((v) => !v)}
                  className={`k-interactive inline-flex items-center gap-1.5 h-8.5 px-3 rounded-[11px] text-[12px] font-medium cursor-pointer ${
                    annotateMode
                      ? 'bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] shadow-[0_8px_20px_-8px_rgba(255,106,61,0.7)]'
                      : 'bg-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] text-white hover:bg-white/[0.18]'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{annotateMode ? t('cards.annotateActive') : t('cards.annotateStart')}</span>
                </button>
              ) : null}

              {localImagePath ? (
                <CopySlotPill
                  label={t('cards.copyPhoto')}
                  copiedLabel={t('common.copied')}
                  widthPx={156}
                  heightPx={34}
                  tone="secret"
                  onCopy={() => window.kapsula.copyImage(localImagePath)}
                />
              ) : item.url ? (
                <CopySlotPill
                  label={t('cards.copyLink')}
                  copiedLabel={t('common.copied')}
                  widthPx={164}
                  heightPx={34}
                  tone="secret"
                  onCopy={() => window.kapsula.copyText(item.url!)}
                />
              ) : null}

              {onEditInStudio ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditInStudio(item);
                  }}
                  className="inline-flex items-center gap-1.5 h-8.5 px-4 rounded-full bg-[#f1f2f4] text-[#111216] text-[12px] font-semibold shadow-[0_10px_24px_-10px_rgba(0,0,0,0.8),inset_0_1.5px_0_rgba(255,255,255,0.8)] hover:brightness-105 active:scale-[0.96] transition-[transform,filter] duration-120 cursor-pointer"
                >
                  <PencilSimple className="w-3.5 h-3.5" />
                  <span>{t('cards.openNote')}</span>
                </button>
              ) : null}

              <button
                type="button"
                aria-label={t('ui.quickLook.closeAria')}
                onClick={onClose}
                className="k-interactive inline-flex items-center justify-center w-8.5 h-8.5 rounded-[11px] bg-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] text-white hover:bg-white/[0.18] cursor-pointer"
              >
                <X weight="bold" className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Centered Image Stage */}
          <div className="flex-1 min-h-0 w-full flex items-center justify-center px-6 pb-6">
          {src ? (
            <motion.div
              initial={
                prefersReduced
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.955, y: 6 }
              }
              animate={
                prefersReduced
                  ? { opacity: 1 }
                  : {
                      opacity: 1,
                      scale: 1,
                      y: 0,
                      transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                    }
              }
              exit={
                prefersReduced
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      scale: 0.965,
                      y: 4,
                      transition: { duration: 0.13, ease: [0.22, 1, 0.36, 1] },
                    }
              }
              onClick={(e) => {
                e.stopPropagation();
                if (!annotateMode) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const xPct = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000) / 10;
                const yPct = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000) / 10;
                setDraftPin({ xPct, yPct, text: '' });
              }}
              className={`relative max-w-full ${annotateMode ? 'cursor-crosshair' : ''}`}
            >
              <img
                src={src}
                alt={item.title}
                onLoad={(e) => {
                  const extracted = extractCanvasSwatches(e.currentTarget);
                  if (extracted.length > 0 && swatches.length === 0) {
                    setSwatches(extracted);
                  }
                }}
                className="max-h-[calc(100vh-150px)] max-w-full rounded-[18px] object-contain shadow-[0_32px_80px_-16px_rgba(0,0,0,0.85)] block"
              />

              {/* Saved Callout Pins */}
              {annotations.map((ann, idx) => (
                <div
                  key={ann.id}
                  style={{ left: `${ann.xPct}%`, top: `${ann.yPct}%` }}
                  onClick={(e) => e.stopPropagation()}
                  className="group/pin absolute -translate-x-1/2 -translate-y-1/2 z-10"
                >
                  <div className="k-tabular w-6 h-6 rounded-full bg-[var(--k-accent)] text-[var(--k-ink-on-accent)] text-[11px] font-bold flex items-center justify-center shadow-lg ring-2 ring-white/90">
                    {idx + 1}
                  </div>
                  <div className="hidden group-hover/pin:flex items-center gap-2 absolute left-7 top-0 min-w-[160px] max-w-[260px] rounded-[14px] bg-[#18191e]/95 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.1)] px-3 py-2 text-[12px] text-[#f4f4f6]">
                    <span className="flex-1">{ann.text}</span>
                    {onSaveAnnotations ? (
                      <button
                        type="button"
                        onClick={() =>
                          void onSaveAnnotations(
                            item.id,
                            annotations.filter((a) => a.id !== ann.id)
                          )
                        }
                        className="text-white/60 hover:text-[var(--k-danger)] cursor-pointer shrink-0"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}

              {/* Active Draft Pin Popover */}
              {draftPin ? (
                <div
                  style={{ left: `${draftPin.xPct}%`, top: `${draftPin.yPct}%` }}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute -translate-x-1/2 translate-y-2 z-20 w-60 rounded-[16px] bg-[#18191e]/96 text-[#f4f4f6] p-3 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.1)] flex flex-col gap-2.5"
                >
                  <input
                    autoFocus
                    value={draftPin.text}
                    onChange={(e) => setDraftPin({ ...draftPin, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitDraftPin();
                    }}
                    placeholder={t('cards.annotationPlaceholder')}
                    className="h-8.5 rounded-[10px] bg-[#121317] shadow-[inset_2px_3px_6px_rgba(0,0,0,0.6),0_1px_0_rgba(255,255,255,0.06)] px-3 text-[12px] text-[#f4f4f6] placeholder:text-white/45 outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDraftPin(null)}
                      className="px-2.5 py-1 rounded-[9px] text-[11px] text-white/70 hover:text-white cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void commitDraftPin()}
                      className="px-3 py-1 rounded-full bg-[#f1f2f4] text-[11px] font-semibold text-[#111216] cursor-pointer"
                    >
                      {t('common.save')}
                    </button>
                  </div>
                </div>
              ) : null}
            </motion.div>
          ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return lightboxTree;
  return createPortal(lightboxTree, document.body);
};
