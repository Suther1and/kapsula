import { SLIDE_SONA, QUICK_SONA } from '../motion-primitives/sona';
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowsInSimple,
  ArrowsOutSimple,
  Code,
  CreditCard,
  FileText,
  GitMerge,
  GlobeSimple,
  ImageSquare,
  Microphone,
  NotePencil,
  Trash,
  X,
} from '@phosphor-icons/react';
import type { AskVaultCitation, ChatTurn } from '@shared/types';
import { cleanBrokenTextArtifacts } from '@shared/html-entities';
import { useI18n } from '@shared/i18n/react';
import { friendlyErrorMessage, getMediaUrl, stripLeadingTitle, stripMarkdownPreview } from '../../lib/format';
import { BorderTrail } from '../motion-primitives/border-trail';
import { TextShimmer } from '../motion-primitives/text-shimmer';
import { KapsulaEmblem } from '../ui/KapsulaEmblem';
import { SendIcon } from '../icons/send';
import { SparklesIcon } from '../icons/sparkles';
import { LiveIcon } from '../icons/LiveIcon';

type DrawerWidthMode = 'compact' | 'wide';

interface MemoryAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenCitation: (itemId: string, opts?: { keepAssistantOpen?: boolean }) => void;
  onSynthesizeFound?: (itemIds: string[]) => void;
}

const STARTER_PROMPT_KEYS = [
  'assistant.sample1',
  'assistant.sample2',
  'assistant.sample3',
  'assistant.sample4',
] as const;

function renderInlineMarkdown(line: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = regex.exec(line)) !== null) {
    if (m.index > lastIdx) {
      tokens.push(line.slice(lastIdx, m.index));
    }
    const raw = m[0]!;
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={k++} className="font-semibold text-[var(--k-ink-primary)]">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={k++}
          className="k-mono px-1.5 py-0.5 rounded bg-[var(--k-bg-surface-3)] text-[var(--k-accent)] text-[12px]"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else {
      const linkM = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(raw);
      if (linkM) {
        tokens.push(
          <button
            key={k++}
            type="button"
            onClick={() => void window.kapsula.openExternal(linkM[2]!)}
            className="text-[var(--k-accent)] underline underline-offset-2 cursor-pointer"
          >
            {linkM[1]}
          </button>
        );
      } else {
        tokens.push(raw);
      }
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) tokens.push(line.slice(lastIdx));
  return tokens;
}

const SafeAssistantMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = (content || '').split(/\r?\n/);
  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-relaxed k-selectable">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
        if (headingMatch) {
          return (
            <div key={i} className="font-semibold text-[14px] text-[var(--k-ink-primary)] pt-1">
              {renderInlineMarkdown(headingMatch[2]!)}
            </div>
          );
        }
        const listMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
        if (listMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--k-accent)] shrink-0" />
              <span>{renderInlineMarkdown(listMatch[1]!)}</span>
            </div>
          );
        }
        return <div key={i}>{renderInlineMarkdown(line)}</div>;
      })}
    </div>
  );
};

export const MemoryAssistantDrawer: React.FC<MemoryAssistantDrawerProps> = ({
  open,
  onClose,
  onOpenCitation,
  onSynthesizeFound,
}) => {
  const { t, locale } = useI18n();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [widthMode, setWidthMode] = useState<DrawerWidthMode>('compact');
  const [customWidth, setCustomWidth] = useState<number>(374);
  const [isResizing, setIsResizing] = useState(false);
  const prefersReduced = useReducedMotion();
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 160);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && widthMode === 'wide') {
        e.preventDefault();
        setCustomWidth(374);
        setWidthMode('compact');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, widthMode]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = widthMode === 'wide' ? Math.max(customWidth, 540) : customWidth;
    setIsResizing(true);
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(330, Math.min(720, startWidth + (startX - ev.clientX)));
      setCustomWidth(next);
    };
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [turns, loading]);

  const ask = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;
    const nextHistory: ChatTurn[] = [...turns, { role: 'user', content: question }];
    setTurns(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const res = await window.kapsula.askVault(question, turns);
      setTurns([
        ...nextHistory,
        {
          role: 'assistant',
          content: res.answer,
          citations: res.citations,
        },
      ]);
    } catch (err) {
      setTurns([
        ...nextHistory,
        {
          role: 'assistant',
          content: friendlyErrorMessage(err, t('assistant.errorAnswer'), locale),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const targetWidthPx =
    widthMode === 'wide' ? Math.max(540, customWidth) : Math.min(460, Math.max(340, customWidth));
  const isExpanded = widthMode === 'wide';

  return (
    <AnimatePresence>
      {open ? (
        <motion.aside
          key="assistant-docked-panel"
          data-testid="assistant-drawer"
          initial={{ opacity: 0, width: 0, marginRight: 0 }}
          animate={{ opacity: 1, pointerEvents: 'auto', width: targetWidthPx, marginRight: 10 }}
          exit={{ opacity: 0, width: 0, marginRight: 0, pointerEvents: 'none' }}
          transition={{
            opacity: QUICK_SONA,
            width: isResizing || prefersReduced ? { type: 'tween', duration: 0.01 } : SLIDE_SONA,
            marginRight: isResizing || prefersReduced ? { type: 'tween', duration: 0.01 } : SLIDE_SONA,
          }}
          className={`k-assistant-pane relative min-w-0 min-h-0 z-[45] my-[10px] mr-[10px] rounded-[24px] bg-[image:var(--face)] text-[var(--k-ink-primary)] shadow-[var(--rise)] flex flex-col overflow-hidden ${isResizing ? 'select-none' : ''}`}
        >
          <div
            className="w-full h-full flex flex-col overflow-hidden"
            style={{ minWidth: `min(${targetWidthPx}px, var(--assistant-limit))` }}
          >
            <div
              onMouseDown={startResize}
              className="absolute left-0 top-5 bottom-5 w-1.5 cursor-col-resize hover:bg-[var(--k-accent)]/40 transition-colors z-20 rounded-r-full"
              title={t('assistant.resizeTitle')}
            />

            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-4 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <KapsulaEmblem size={20} />
                <div className="text-[13px] font-semibold leading-tight truncate">
                  {t('assistant.title')}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {turns.length > 0 ? (
                  <button
                    type="button"
                    title={t('assistant.clearTitle')}
                    onClick={() => setTurns([])}
                    className="k-interactive inline-flex items-center justify-center w-7.5 h-7.5 rounded-[10px] text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-3)]/70 cursor-pointer"
                  >
                    <Trash className="w-4 h-4" />
                  </button>
                ) : null}
                <button
                  type="button"
                  data-testid="assistant-expand-toggle"
                  aria-pressed={isExpanded}
                  aria-label={isExpanded ? t('assistant.width.compact') : t('assistant.width.wide')}
                  title={isExpanded ? t('assistant.width.compact') : t('assistant.width.wide')}
                  onClick={() => {
                    if (isExpanded) {
                      setCustomWidth(374);
                      setWidthMode('compact');
                    } else {
                      setCustomWidth(540);
                      setWidthMode('wide');
                    }
                  }}
                  className="k-interactive inline-flex items-center justify-center w-7.5 h-7.5 rounded-[10px] text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-3)]/70 cursor-pointer"
                >
                  {isExpanded ? (
                    <ArrowsInSimple className="w-4 h-4" />
                  ) : (
                    <ArrowsOutSimple className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={t('assistant.closeAria')}
                  onClick={onClose}
                  className="k-interactive inline-flex items-center justify-center w-7.5 h-7.5 rounded-[10px] text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-3)]/70 cursor-pointer"
                >
                  <X weight="bold" className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Messages Area */}
            <div
              ref={listRef}
              className="k-scroll-fade flex-1 min-h-0 overflow-y-auto k-scroll-stable p-4 flex flex-col gap-3.5"
            >
              <div className="flex flex-col gap-3.5">
                {turns.length === 0 ? (
                  <div className="flex flex-col gap-3.5 py-3">
                    <div className="px-2 pb-2">
                      <div className="flex flex-col items-start gap-3 text-[24px] tracking-[-0.035em] leading-tight font-bold mb-3 text-[var(--k-ink-primary)]">
                        <LiveIcon icon={SparklesIcon} size={25} className="text-[var(--k-accent)]" />
                        <span>{t('assistant.emptyHeading')}</span>
                      </div>
                      <p className="m-0 text-[13px] text-[var(--k-ink-secondary)] leading-relaxed">
                        {t('assistant.emptyDesc')}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2">
                      <div className="sr-only">
                        {t('assistant.sampleHeading')}
                      </div>
                      {STARTER_PROMPT_KEYS.map((promptKey) => {
                        const q = t(promptKey);
                        return (
                          <button
                            key={promptKey}
                            type="button"
                            onClick={() => void ask(q)}
                            className="k-interactive flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-3.5 bg-[color-mix(in_srgb,var(--well)_68%,transparent)] hover:bg-[var(--k-bg-surface-3)] text-left text-[14px] text-[var(--k-ink-primary)] cursor-pointer"
                          >
                            <span>{q}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-[var(--k-ink-muted)] shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  turns.map((turn, idx) => (
                    <div
                      key={idx}
                      className={`flex flex-col gap-2 ${
                        turn.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[92%] px-3.5 py-2.5 ${
                          turn.role === 'user'
                            ? 'rounded-[18px] rounded-br-[6px] bg-[color-mix(in_srgb,var(--k-accent)_18%,var(--k-bg-surface-3))] shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] text-[var(--k-ink-primary)] text-[13px] leading-relaxed whitespace-pre-wrap'
                            : 'rounded-[18px] rounded-bl-[6px] bg-[image:var(--face)] shadow-[var(--rise)] text-[var(--k-ink-primary)]'
                        }`}
                      >
                        {turn.role === 'user' ? (
                          turn.content
                        ) : (
                          <SafeAssistantMarkdown content={turn.content} />
                        )}
                      </div>

                      {turn.role === 'assistant' && turn.citations && turn.citations.length > 0 ? (
                        <div className="w-full max-w-[95%] flex flex-col gap-2">
                          <div className="grid grid-cols-1 gap-1.5">
                            {turn.citations.map((cit: AskVaultCitation) => {
                              const thumb = getMediaUrl(cit.thumbPath || cit.imagePath);
                              const citIcon =
                                cit.dna === 'secret' ? (
                                  <CreditCard weight="duotone" className="w-4 h-4 text-[var(--k-emerald)]" />
                                ) : cit.dna === 'link' ? (
                                  <GlobeSimple weight="duotone" className="w-4 h-4 text-[var(--k-accent)]" />
                                ) : cit.dna === 'voice' ? (
                                  <Microphone weight="duotone" className="w-4 h-4 text-[var(--k-accent)]" />
                                ) : cit.dna === 'snippet' ? (
                                  <Code weight="duotone" className="w-4 h-4 text-[var(--k-violet)]" />
                                ) : cit.dna === 'doc' ? (
                                  <FileText weight="duotone" className="w-4 h-4 text-[var(--k-amber)]" />
                                ) : cit.dna === 'shot' ? (
                                  <ImageSquare weight="duotone" className="w-4 h-4 text-[var(--k-info)]" />
                                ) : (
                                  <NotePencil weight="duotone" className="w-4 h-4 text-[var(--k-ink-secondary)]" />
                                );
                              const citCleanTitle = cleanBrokenTextArtifacts(cit.title || '', true);
                              const citCleanSummary = cleanBrokenTextArtifacts(cit.summary || '', true);
                              return (
                                <button
                                  key={cit.id}
                                  type="button"
                                  onClick={() =>
                                    onOpenCitation(cit.id, {
                                      keepAssistantOpen: true,
                                    })
                                  }
                                  className="k-card-surface flex items-center gap-2.5 !rounded-[14px] p-2 text-left cursor-pointer"
                                >
                                  {thumb ? (
                                    <img
                                      src={thumb}
                                      alt=""
                                      className="w-9 h-9 rounded-[9px] object-cover shrink-0"
                                    />
                                  ) : (
                                    <span className="k-well w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0">
                                      {citIcon}
                                    </span>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[12px] font-medium text-[var(--k-ink-primary)] truncate">
                                      {citCleanTitle}
                                    </div>
                                    <div className="text-[11px] text-[var(--k-ink-muted)] truncate mt-0.5">
                                      {cit.domain ||
                                        stripLeadingTitle(
                                          stripMarkdownPreview(citCleanSummary),
                                          citCleanTitle
                                        ) ||
                                        t('assistant.openItem')}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          {turn.citations.length >= 2 && onSynthesizeFound ? (
                            <button
                              type="button"
                              onClick={() => onSynthesizeFound(turn.citations!.map((c) => c.id))}
                              className="k-pill-raised self-start inline-flex items-center gap-1.5 h-7.5 px-3 rounded-[10px] text-[12px] font-medium text-[var(--k-accent)] cursor-pointer"
                            >
                              <GitMerge className="w-3.5 h-3.5" />
                              <span>{t('assistant.synthesizeCited', { count: turn.citations.length })}</span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))
                )}

                {loading ? (
                  <div className="relative self-start rounded-[18px] rounded-bl-[6px] bg-[image:var(--face)] shadow-[var(--rise)] px-4 py-2.5 text-[13px] text-[var(--k-ink-secondary)] overflow-hidden">
                    {!prefersReduced ? (
                      <BorderTrail
                        size={96}
                        borderRadius={18}
                        thickness={20}
                        glow
                        surfaceBg="var(--k-bg-surface-1)"
                        transition={{ repeat: Infinity, duration: 2.3, ease: 'linear' }}
                        className="opacity-90"
                      />
                    ) : null}
                    <TextShimmer
                      as="span"
                      duration={1.15}
                      className="relative z-[1] [--base-color:var(--k-ink-secondary)] [--base-gradient-color:var(--k-ink-primary)] font-medium"
                    >
                      {t('assistant.thinking')}
                    </TextShimmer>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Bottom Prompt Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask(input);
              }}
              className="p-3.5 pt-2 shrink-0"
            >
              <div className="k-well flex items-center gap-2 rounded-[16px] pl-3.5 pr-1.5 py-1.5">
                <input
                  ref={inputRef}
                  data-testid="assistant-input"
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t('assistant.inputPlaceholder')}
                  className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)]"
                />
                <button
                  type="submit"
                  data-testid="assistant-send-btn"
                  disabled={loading || !input.trim()}
                  aria-label={t('assistant.sendAria')}
                  className="k-cta-primary inline-flex items-center justify-center w-8.5 h-8.5 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-default shrink-0"
                >
                  <LiveIcon icon={SendIcon} size={15} />
                </button>
              </div>
            </form>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
};
