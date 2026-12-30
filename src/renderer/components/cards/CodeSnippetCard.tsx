import React from 'react';
import { Code } from '@phosphor-icons/react';
import type { VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { extractFirstCodeBlock } from '../../lib/format';
import { CopySlotPill } from '../ui/CopySlotPill';

interface CodeSnippetCardProps {
  item: VaultItem;
  compactList?: boolean;
}

export const CodeSnippetCard: React.FC<CodeSnippetCardProps> = React.memo(({
  item,
  compactList = false,
}) => {
  const { t } = useI18n();
  const block = extractFirstCodeBlock(item.body);
  const codeText = block?.code || item.body.trim();
  const lang = block?.lang || 'code';

  if (compactList) {
    return (
      <div className="flex items-center justify-between gap-3 min-w-0 flex-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="k-mono text-[10.5px] uppercase px-1.5 py-0.5 rounded bg-[var(--k-accent-soft)] text-[var(--k-accent)]">
              {lang}
            </span>
            <span className="text-[13.5px] font-semibold truncate">
              {item.title || t('dna.codeSnippet')}
            </span>
          </div>
          <div className="k-mono text-[11.5px] text-[var(--k-ink-muted)] truncate mt-0.5">
            {codeText.split('\n')[0]}
          </div>
        </div>
        <CopySlotPill
          label={t('cards.codeLabel')}
          copiedLabel={t('common.done')}
          widthPx={84}
          heightPx={28}
          onCopy={() => window.kapsula.copyText(codeText)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Code weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)] shrink-0 opacity-90" />
          <span className="text-[14.5px] font-semibold tracking-[-0.018em] text-[var(--k-ink-primary)] truncate">
            {item.title || t('dna.codeSnippet')}
          </span>
        </div>
        <span className="k-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--k-ink-muted)] shrink-0">
          {lang}
        </span>
      </div>

      <pre className="m-0 rounded-[11px] bg-[var(--well-soft)] px-3 py-2.5 overflow-hidden text-[12px] leading-[1.55] k-mono text-[var(--k-ink-primary)] max-h-[146px]">
        <code className="block overflow-hidden text-ellipsis whitespace-pre">
          {codeText.split('\n').slice(0, 7).join('\n')}
        </code>
      </pre>

      <div className="flex justify-end">
        <CopySlotPill
          label={t('cards.copyCode')}
          copiedLabel={t('common.done')}
          widthPx={136}
          heightPx={26}
          onCopy={() => window.kapsula.copyText(codeText)}
        />
      </div>
    </div>
  );
});
