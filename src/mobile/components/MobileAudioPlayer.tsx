import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChatCircleText, CheckSquare, Pause, Play, SpinnerGap, Waveform } from '@phosphor-icons/react';
import { formatDurationMmSs } from '@renderer/lib/format';
import { useMobileMediaCache } from '../lib/media-cache-context';
import { useMobileI18n } from '../lib/mobile-i18n';
import { mobileBridge } from '../native/bridge';

interface MobileAudioPlayerProps {
  src?: string | null;
  mediaPath?: string | null;
  ensureMediaUrl?: (localName?: string | null) => Promise<string | null>;
  durationSec?: number | null;
  peaks?: number[];
  compact?: boolean;
  hasTranscript?: boolean;
  transcribing?: boolean;
  extractingTasks?: boolean;
  onTranscribe?: () => void;
  onExtractTasks?: () => void;
}

const DEFAULT_PEAKS = [
  0.22, 0.45, 0.68, 0.35, 0.82, 0.56, 0.42, 0.75, 0.9, 0.6, 0.38, 0.65, 0.48, 0.72, 0.3, 0.54, 0.4,
  0.28,
];

export const MobileAudioPlayer: React.FC<MobileAudioPlayerProps> = ({
  src: externalSrc,
  mediaPath,
  ensureMediaUrl,
  durationSec,
  peaks,
  compact = false,
  hasTranscript = false,
  transcribing = false,
  extractingTasks = false,
  onTranscribe,
  onExtractTasks,
}) => {
  const { t } = useMobileI18n();
  const { retainMediaUrl, releaseMediaUrl } = useMobileMediaCache();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(externalSrc ?? null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec ?? 0);
  const pendingPlayRef = useRef(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(durationSec ?? 0);
    if (externalSrc !== undefined) {
      setResolvedSrc(externalSrc ?? null);
    } else {
      setResolvedSrc(null);
    }
  }, [externalSrc, mediaPath, durationSec]);

  useEffect(() => {
    if (externalSrc !== undefined || !resolvedSrc || !mediaPath) return;
    retainMediaUrl(mediaPath);
    return () => {
      releaseMediaUrl(mediaPath);
    };
  }, [externalSrc, resolvedSrc, mediaPath, retainMediaUrl, releaseMediaUrl]);

  useEffect(() => {
    if (pendingPlayRef.current && resolvedSrc && audioRef.current) {
      pendingPlayRef.current = false;
      void Promise.resolve(audioRef.current.play()).catch(() => setPlaying(false));
    }
  }, [resolvedSrc]);

  const bars = useMemo(() => {
    const rawBars = peaks && peaks.length >= 6 ? peaks : DEFAULT_PEAKS;
    const targetCount = compact ? 14 : 24;
    return Array.from({ length: targetCount }, (_, i) => {
      const srcIdx = Math.min(rawBars.length - 1, Math.floor((i / targetCount) * rawBars.length));
      return rawBars[srcIdx] ?? 0.4;
    });
  }, [peaks, compact]);
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    mobileBridge.haptic('light');

    if (!resolvedSrc && mediaPath && ensureMediaUrl) {
      setLoading(true);
      try {
        const url = await ensureMediaUrl(mediaPath);
        if (url) {
          pendingPlayRef.current = true;
          setResolvedSrc(url);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || !resolvedSrc) return;
    if (playing) {
      audio.pause();
    } else {
      void audio.play().catch(() => setPlaying(false));
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !resolvedSrc || !(duration > 0)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(ratio * duration);
  };

  const canPlay = Boolean(resolvedSrc || (mediaPath && ensureMediaUrl));
  const showTranscribeBtn = Boolean(onTranscribe && (!hasTranscript || !compact));
  const showExtractTasksBtn = Boolean(!compact && hasTranscript && onExtractTasks);

  return (
    <div onClick={(e) => e.stopPropagation()} className="space-y-2 min-w-0 max-w-full">
      <div
        data-testid="mobile-audio-player"
        className={`k-well flex items-center min-w-0 max-w-full overflow-hidden rounded-[20px] ${
          compact ? 'gap-2.5 p-1.5 pr-3' : 'gap-3 p-2 pr-4'
        }`}
      >
        {resolvedSrc ? (
          <audio
            ref={audioRef}
            src={resolvedSrc}
            preload="metadata"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              setPlaying(false);
              setCurrentTime(0);
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          />
        ) : null}

        <button
          type="button"
          disabled={!canPlay || loading}
          onClick={(e) => void togglePlay(e)}
          aria-label={playing ? t('audio.pause') : t('audio.play')}
          className="k-m-circle disabled:opacity-40 shrink-0 text-[var(--accent)]"
        >
          {loading ? (
            <SpinnerGap className="w-4 h-4 animate-spin text-[var(--accent)]" />
          ) : playing ? (
            <Pause weight="fill" className="w-4 h-4 text-[var(--accent)]" />
          ) : (
            <Play weight="fill" className="w-4 h-4 translate-x-[1px] text-[var(--accent)]" />
          )}
        </button>

        <div
          onClick={handleSeek}
          role="slider"
          aria-label={t('audio.seekAria')}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || durationSec || 0)}
          aria-valuenow={Math.round(currentTime)}
          className="flex-1 min-w-0 h-11 overflow-hidden flex items-center justify-between gap-[3px] cursor-pointer"
        >
          {bars.map((amp, i) => {
            const filled = progress > 0 && i / bars.length <= progress;
            const pct = Math.max(22, Math.min(84, Math.round(amp * 86)));
            return (
              <span
                key={i}
                style={{ height: `${pct}%` }}
                className={`w-[3px] shrink-0 rounded-full transition-colors duration-150 ${
                  filled ? 'bg-[var(--accent)]' : 'bg-[color-mix(in_srgb,var(--ink-3)_38%,transparent)]'
                }`}
              />
            );
          })}
        </div>

        <span className="k-mono text-[12px] text-[var(--ink-2)] tabular-nums shrink-0 inline-flex items-center gap-1.5">
          {!compact && !canPlay ? (
            <Waveform className="w-3.5 h-3.5 text-[var(--ink-3)]" />
          ) : null}
          {formatDurationMmSs(playing ? currentTime : duration || durationSec)}
        </span>
      </div>

      {showTranscribeBtn || showExtractTasksBtn ? (
        <div className="flex items-center gap-2 flex-wrap">
          {showTranscribeBtn ? (
            <button
              type="button"
              data-testid="mobile-voice-transcribe-btn"
              disabled={transcribing}
              onClick={(e) => {
                e.stopPropagation();
                mobileBridge.haptic('light');
                onTranscribe?.();
              }}
              className={`k-tap inline-flex items-center gap-1.5 rounded-2xl min-h-11 px-3.5 text-[13px] font-semibold leading-tight whitespace-nowrap max-w-full transition-colors disabled:opacity-50 ${
                !hasTranscript
                  ? 'bg-[var(--k-accent-soft)] text-[var(--accent)]'
                  : 'bg-[color-mix(in_srgb,var(--well)_80%,transparent)] text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              {transcribing ? (
                <SpinnerGap className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <ChatCircleText weight="duotone" className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {transcribing
                  ? t('audio.transcribing')
                  : hasTranscript
                    ? t('audio.retranscribe')
                    : compact
                      ? t('audio.transcribeShort')
                      : t('audio.transcribeFull')}
              </span>
            </button>
          ) : null}

          {showExtractTasksBtn ? (
            <button
              type="button"
              data-testid="mobile-voice-extract-tasks-btn"
              disabled={extractingTasks}
              onClick={(e) => {
                e.stopPropagation();
                mobileBridge.haptic('light');
                onExtractTasks?.();
              }}
              className="k-tap inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-2xl bg-[color-mix(in_srgb,var(--well)_80%,transparent)] text-[13px] font-semibold leading-tight whitespace-nowrap text-[var(--ink)] disabled:opacity-50"
            >
              {extractingTasks ? (
                <SpinnerGap className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <CheckSquare className="w-4 h-4 text-[var(--k-emerald)] shrink-0" />
              )}
              <span>{extractingTasks ? t('audio.extractingTasks') : t('audio.extractTasks')}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
