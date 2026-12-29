import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { MagnifyingGlassMinus, MagnifyingGlassPlus, X } from '@phosphor-icons/react';
import { pushBackHandler } from '../lib/back-stack';
import { useMobileI18n } from '../lib/mobile-i18n';
import { QUICK_SONA, SPRING_SONA } from './motion-primitives';

interface MobileImageLightboxProps {
  src: string | null;
  caption?: string;
  onClose: () => void;
}

/**
 * Fullscreen mobile photo viewer with smooth backdrop fade, spring scale-in,
 * double-tap & button zoom (1x -> 2.2x), safe-area padding, and Back/Escape support.
 */
export const MobileImageLightbox: React.FC<MobileImageLightboxProps> = ({
  src,
  caption,
  onClose,
}) => {
  const { t } = useMobileI18n();
  const [scale, setScale] = useState(1);
  const lastFrameRef = useRef<{ src: string; caption?: string } | null>(null);

  if (src) {
    lastFrameRef.current = { src, caption };
  }

  useEffect(() => {
    setScale(1);
    if (!src) return;
    const popBack = pushBackHandler(onClose);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      popBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [src, onClose]);

  const toggleZoom = () => {
    setScale((s) => (s > 1.2 ? 1 : 2.2));
  };

  const activeSrc = src ?? lastFrameRef.current?.src ?? null;
  const activeCaption = src ? caption : lastFrameRef.current?.caption;
  const controlClass =
    'k-tap inline-flex items-center justify-center size-11 rounded-full bg-[#16171c]/85 text-white shadow-[0_10px_28px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md shrink-0';

  const overlay = (
    <AnimatePresence>
      {src && activeSrc ? (
        <motion.div
          key="lightbox-root"
          role="dialog"
          aria-modal="true"
          aria-label={activeCaption || t('lightbox.defaultCaption')}
          data-testid="mobile-image-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={QUICK_SONA}
          className="fixed inset-0 z-[70] flex flex-col outline-none"
        >
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={QUICK_SONA}
            onClick={onClose}
            className="absolute inset-0 bg-[#050507]/94 backdrop-blur-md"
          />

          <div
            style={{
              paddingTop: 'max(12px, env(safe-area-inset-top))',
              paddingLeft: 'max(14px, env(safe-area-inset-left))',
              paddingRight: 'max(14px, env(safe-area-inset-right))',
            }}
            className="relative z-10 flex items-center justify-between gap-3 pb-3 text-white shrink-0"
          >
            <div className="text-[15px] font-semibold truncate flex-1 drop-shadow-[0_2px_10px_rgba(0,0,0,0.6)]">
              {activeCaption || t('lightbox.defaultCaption')}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(1, Number((s - 0.6).toFixed(1))))}
                aria-label={t('lightbox.zoomOut')}
                className={controlClass}
              >
                <MagnifyingGlassMinus className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(3, Number((s + 0.6).toFixed(1))))}
                aria-label={t('lightbox.zoomIn')}
                className={controlClass}
              >
                <MagnifyingGlassPlus className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('lightbox.close')}
                className={controlClass}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            onClick={onClose}
            style={{
              paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
              paddingLeft: 'max(16px, env(safe-area-inset-left))',
              paddingRight: 'max(16px, env(safe-area-inset-right))',
            }}
            className="relative z-10 flex-1 min-h-0 overflow-auto flex items-center justify-center pt-2"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={SPRING_SONA}
              className="max-w-full max-h-full flex items-center justify-center"
            >
              <img
                src={activeSrc}
                alt={activeCaption || t('common.photo')}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleZoom();
                }}
                style={{
                  transform: `scale(${scale})`,
                  transformOrigin: 'center center',
                  transition: 'transform 180ms var(--k-ease-out)',
                }}
                className="max-w-full max-h-full object-contain rounded-2xl select-none cursor-zoom-in shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
              />
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return overlay;
  return createPortal(overlay, document.body);
};
