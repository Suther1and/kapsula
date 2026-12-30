import React, { useMemo } from 'react';
import { ImageSquare } from '@phosphor-icons/react';
import type { VaultItem } from '@shared/types';
import { cleanBrokenTextArtifacts } from '@shared/html-entities';
import { useI18n } from '@shared/i18n/react';
import { extractInlineMediaFilenames } from '@shared/sync-contract';
import { getMediaUrl, stripLeadingTitle, stripMarkdownPreview } from '../../lib/format';
import { AnimatedCheckbox } from '../ui/AnimatedCheckbox';

interface RichNoteCardProps {
  item: VaultItem;
  compactList?: boolean;
  onToggleMarkdownTask?: (itemId: string, taskIndex: number, done: boolean) => void;
}

const TASK_RE = /^\s*[-*•]\s+(?:\\\[|\[)([ xX])(?:\\\]|\])\s+(.+)$/;

function normalizeTaskCompare(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u2026]+$/g, '')
    .replace(/\.{2,}$/g, '')
    .replace(/[,:;\-—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isTaskTitleRedundant(title: string, taskText: string): boolean {
  const normTitle = normalizeTaskCompare(title);
  const normTask = normalizeTaskCompare(taskText);
  if (!normTitle || !normTask) return false;
  return normTitle === normTask || normTask.startsWith(normTitle) || normTitle.startsWith(normTask);
}

function cleanInlineTaskLabel(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\((?:<[^>]+>|[^()\s]+(?:\([^)]*\))*)(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/\[\[([^\]|\n]+)\|([^\]\n]+)\]\]/g, '$2')
    .replace(/\[\[([^\]\n]+)\]\]/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

function extractCardTasks(body: string) {
  const lines = (body || '').split(/\r?\n/);
  const tasks: Array<{ taskIndex: number; done: boolean; text: string }> = [];
  let activeFence: string | null = null;
  let taskIndex = 0;

  for (const line of lines) {
    const fenceMatch = /^\s*(```|~~~)/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      if (!activeFence) {
        activeFence = marker;
      } else if (activeFence === marker) {
        activeFence = null;
      }
      continue;
    }
    if (activeFence) continue;
    const m = TASK_RE.exec(line);
    if (!m) continue;
    tasks.push({
      taskIndex,
      done: (m[1] ?? '').toLowerCase() === 'x',
      text: cleanInlineTaskLabel(m[2] ?? ''),
    });
    taskIndex += 1;
  }
  return tasks;
}

export const RichNoteCard: React.FC<RichNoteCardProps> = React.memo(({
  item,
  compactList = false,
  onToggleMarkdownTask,
}) => {
  const { t, locale, pluralNoun } = useI18n();
  const tasks = useMemo(() => extractCardTasks(item.body), [item.body]);
  const cleanTitle = useMemo(
    () => cleanBrokenTextArtifacts(item.title || t('dna.note'), true),
    [item.title, t]
  );

  const inlineMediaFiles = useMemo(
    () => (!item.thumbPath && !item.imagePath ? extractInlineMediaFilenames(item.body) : []),
    [item.body, item.thumbPath, item.imagePath]
  );
  const inlineThumbUrl = inlineMediaFiles[0] ? getMediaUrl(inlineMediaFiles[0]) : null;

  const cleanPreview = useMemo(() => {
    const withoutTasks = (item.body || '')
      .split(/\r?\n/)
      .filter((line) => !TASK_RE.test(line))
      .filter(
        (line) =>
          !(
            tasks.length > 0 &&
            /^\s*#{1,6}\s*(?:Задачи|Следующие шаги|Дела|Tasks|Next steps|Action items)\s*$/i.test(line)
          )
      )
      .join('\n');
    const summaryFallback = tasks.length > 0 ? '' : item.summary || '';
    const text = stripLeadingTitle(stripMarkdownPreview(withoutTasks || summaryFallback), cleanTitle);
    return cleanBrokenTextArtifacts(text, true);
  }, [item.body, item.summary, cleanTitle, tasks.length]);

  const compactSubline = useMemo(
    () => cleanPreview || tasks.map((task) => task.text).join(' · '),
    [cleanPreview, tasks]
  );

  if (compactList) {
    return (
      <div className="min-w-0 flex-1 flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] font-semibold text-[var(--k-ink-primary)] truncate">
              {cleanTitle}
            </span>
            {tasks.length > 0 ? (
              <span className="k-tabular text-[11px] px-1.5 py-0.5 rounded-md bg-[var(--k-accent-soft)] text-[var(--k-accent)] shrink-0">
                {tasks.filter((t) => t.done).length}/{tasks.length}
              </span>
            ) : null}
          </div>
          {compactSubline ? (
            <div className="text-[12px] text-[var(--k-ink-secondary)] truncate mt-0.5">
              {compactSubline}
            </div>
          ) : null}
        </div>
        {inlineThumbUrl ? (
          <div className="w-9 h-9 rounded-lg overflow-hidden bg-[var(--k-bg-surface-2)] shrink-0">
            <img
              src={inlineThumbUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover block"
            />
          </div>
        ) : null}
      </div>
    );
  }

  const isCompactShortThought =
    !cleanPreview &&
    !inlineThumbUrl &&
    (item.body || '').trim().length <= 140 &&
    !(item.body || '').includes('\n');

  const hideRedundantTaskTitle =
    tasks.length === 1 &&
    Boolean(tasks[0]?.text) &&
    isTaskTitleRedundant(cleanTitle, tasks[0]!.text);

  return (
    <div className="flex flex-col gap-1.5">
      {!hideRedundantTaskTitle ? (
        <div className="min-w-0">
          <h3
            className={`m-0 text-[15.5px] font-semibold tracking-[-0.02em] text-[var(--k-ink-primary)] leading-[1.36] ${
              isCompactShortThought ? 'line-clamp-3' : 'line-clamp-2'
            }`}
          >
            {cleanTitle}
          </h3>
        </div>
      ) : null}

      {inlineThumbUrl ? (
        <div className="relative rounded-xl overflow-hidden bg-[var(--k-bg-surface-2)] mt-0.5">
          <img
            src={inlineThumbUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-[132px] object-cover block"
          />
          {inlineMediaFiles.length > 1 ? (
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/74 text-white text-[11px] font-medium k-tabular">
              <ImageSquare weight="fill" className="w-3 h-3" />
              +{inlineMediaFiles.length - 1}
            </span>
          ) : null}
        </div>
      ) : null}

      {cleanPreview ? (
        <p className="m-0 text-[13.5px] text-[var(--k-ink-secondary)] leading-[1.52] line-clamp-4">
          {cleanPreview}
        </p>
      ) : null}

      {tasks.length > 0 ? (
        <div className={`flex flex-col gap-1.5 ${hideRedundantTaskTitle ? '' : 'pt-0.5'}`}>
          {tasks.slice(0, 4).map((t) => (
            <div
              key={t.taskIndex}
              data-testid={`card-task-row-${item.id}-${t.taskIndex}`}
              className="flex items-start gap-2.5 text-left text-[13.5px] font-medium"
            >
              <span
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-5 h-5 -ml-0.5 mt-[1px] inline-flex items-center justify-center shrink-0"
              >
                <AnimatedCheckbox
                  size="sm"
                  checked={t.done}
                  data-testid={`card-task-checkbox-${item.id}-${t.taskIndex}`}
                  label={t.text}
                  onChange={(next) => onToggleMarkdownTask?.(item.id, t.taskIndex, next)}
                />
              </span>
              <span
                data-testid={`card-task-text-${item.id}-${t.taskIndex}`}
                className={`leading-[1.42] line-clamp-3 transition-colors duration-150 ${
                  t.done
                    ? 'line-through text-[var(--k-ink-muted)]'
                    : 'text-[var(--k-ink-primary)]'
                }`}
              >
                {t.text}
              </span>
            </div>
          ))}
          {tasks.length > 4 ? (
            <span className="text-[11px] text-[var(--k-ink-muted)] k-tabular">
              {t('cards.moreTasks', {
                count: tasks.length - 4,
                word: pluralNoun(tasks.length - 4, 'task').replace(/^\d+\s+/, ''),
              })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
