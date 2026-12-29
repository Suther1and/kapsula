import React, { useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  CaretDown,
  Check,
  CheckSquare,
  CircleNotch,
  Code,
  Eraser,
  Highlighter,
  LinkSimple,
  ListBullets,
  ListNumbers,
  Plus,
  Quotes,
  TextAa,
  TextB,
  TextItalic,
  TextStrikethrough,
  TextUnderline,
} from '@phosphor-icons/react';
import type { NoteTemplate } from '@shared/note-templates';
import { useI18n } from '@shared/i18n/react';
import { isMacPlatform } from '@shared/shortcuts';
import {
  HIGHLIGHT_SWATCHES,
  TEXT_COLOR_SWATCHES,
  type TextSizeKey,
} from '@shared/tiptap-rich-marks';
import { PopoverSurface } from '../ui/PopoverSurface';
import { InsertMenuContent } from './BlockInsertGutter';

export interface FormatToolbarState {
  h1: boolean;
  h2: boolean;
  h3: boolean;
  task: boolean;
  bullet: boolean;
  ordered: boolean;
  quote: boolean;
  codeBlock: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  highlight: boolean;
  highlightColor: string | null;
  textColor: string | null;
  textSize: TextSizeKey | null;
  code: boolean;
  link: boolean;
}

interface NoteFormatDockProps {
  editor: Editor | null;
  state: FormatToolbarState | null | undefined;
  insertingImage?: boolean;
  noteTemplates: readonly NoteTemplate[];
  wordCount: number;
  charCount: number;
  onPickImage: () => void;
  onStartDictation: () => void;
  onOpenAiMenu?: () => void;
  onApplyTemplate: (tpl: NoteTemplate) => void;
  onOpenLinkEditor: () => void;
}

export const NoteFormatDock: React.FC<NoteFormatDockProps> = ({
  editor,
  state,
  insertingImage = false,
  noteTemplates,
  wordCount,
  charCount,
  onPickImage,
  onStartDictation,
  onOpenAiMenu,
  onApplyTemplate,
  onOpenLinkEditor,
}) => {
  const { t, locale } = useI18n();
  const isMac = isMacPlatform(window.kapsula?.platform);
  const [insertOpen, setInsertOpen] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  if (!editor) return null;

  const activeSizeLabel = state?.h1
    ? 'H1'
    : state?.h2
      ? 'H2'
      : state?.h3
        ? 'H3'
        : state?.textSize === 'sm'
          ? t('note.studio.toolbar.sizeSmall')
          : state?.textSize === 'lg' || state?.textSize === 'xl'
            ? t('note.studio.toolbar.sizeLarge')
            : t('note.studio.toolbar.sizeNormal');

  const activeTextSwatch = TEXT_COLOR_SWATCHES.find((s) => s.key === state?.textColor);
  const activeBgSwatch = HIGHLIGHT_SWATCHES.find((s) => s.key === state?.highlightColor);

  const btnClass = (active?: boolean) =>
    `k-interactive inline-flex items-center justify-center h-7.5 w-7.5 rounded-[11px] cursor-pointer shrink-0 transition-[color,background-color,box-shadow] ${
      active
        ? 'bg-[var(--well)] shadow-[var(--carve)] text-[var(--k-accent)]'
        : 'text-[var(--k-ink-secondary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] hover:text-[var(--k-ink-primary)]'
    }`;

  return (
    <div
      data-testid="studio-format-dock"
      className="pointer-events-none absolute bottom-0 inset-x-0 z-20 px-3 sm:px-5 pb-3.5 pt-2 flex items-center justify-center"
    >
      <div className="pointer-events-auto k-dock inline-flex items-center justify-between gap-2 max-w-full overflow-hidden px-2 py-1.5 rounded-[20px]">
      <div className="flex flex-nowrap items-center gap-0.5 min-w-0 overflow-x-auto k-scroll-hidden py-0.5">
        {/* Tactile Quick Insert Popover */}
        <PopoverSurface
          open={insertOpen}
          onOpenChange={setInsertOpen}
          side="top"
          align="start"
          preserveFocus
          widthClass="w-[248px] !p-2"
          trigger={
            <button
              type="button"
              data-testid="studio-insert-menu-btn"
              title={t('note.studio.insertTitle')}
              onMouseDown={(e) => e.preventDefault()}
              className="k-interactive inline-flex items-center justify-center gap-0 @[728px]:gap-1.5 h-8 min-w-8 px-2 @[728px]:px-3 rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--ink)_15%,transparent)] text-[var(--k-ink-primary)] text-[12.5px] font-semibold cursor-pointer shrink-0 mr-1 whitespace-nowrap"
            >
              {insertingImage ? (
                <CircleNotch weight="bold" className="w-3.5 h-3.5 animate-spin text-[var(--k-accent)]" />
              ) : (
                <Plus weight="bold" className="w-3.5 h-3.5" />
              )}
              <span className="hidden @[728px]:inline whitespace-nowrap">{t('note.studio.insertShort')}</span>
            </button>
          }
        >
          <InsertMenuContent
            editor={editor}
            insertingImage={insertingImage}
            noteTemplates={noteTemplates}
            onPickImage={onPickImage}
            onStartDictation={onStartDictation}
            onOpenAiMenu={onOpenAiMenu}
            onApplyTemplate={onApplyTemplate}
            onClose={() => setInsertOpen(false)}
          />
        </PopoverSurface>

        {/* Text Style & Size Selector */}
        <PopoverSurface
          open={sizeOpen}
          onOpenChange={setSizeOpen}
          side="top"
          align="start"
          preserveFocus
          widthClass="w-[198px] !p-1.5"
          trigger={
            <button
              type="button"
              data-no-press-scale="true"
              data-testid="format-size-btn"
              title={t('note.studio.toolbar.textSize')}
              onMouseDown={(e) => e.preventDefault()}
              className={`k-interactive inline-flex items-center gap-1 h-7.5 px-2.5 rounded-[11px] text-[12px] font-medium cursor-pointer shrink-0 whitespace-nowrap ${
                sizeOpen || state?.h1 || state?.h2 || state?.h3 || state?.textSize
                  ? 'bg-[var(--well)] shadow-[var(--carve)] text-[var(--k-accent)]'
                  : 'text-[var(--k-ink-secondary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] hover:text-[var(--k-ink-primary)]'
              }`}
            >
              <TextAa weight="bold" className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden @[658px]:inline max-w-[78px] truncate">{activeSizeLabel}</span>
              <CaretDown
                weight="bold"
                className={`w-2.5 h-2.5 opacity-70 shrink-0 transition-transform duration-150 ${
                  sizeOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          }
        >
          <div className="space-y-0.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSizeOpen(false);
                editor.chain().focus().setParagraph().unsetTextSize().run();
              }}
              className="k-interactive w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] text-[13px] cursor-pointer"
            >
              <span>{t('note.studio.toolbar.sizeNormal')}</span>
              {!state?.h1 && !state?.h2 && !state?.h3 && !state?.textSize ? (
                <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" />
              ) : null}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSizeOpen(false);
                editor.chain().focus().setParagraph().setTextSize('sm').run();
              }}
              className="k-interactive w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] text-[11.5px] text-[var(--k-ink-secondary)] cursor-pointer"
            >
              <span>{t('note.studio.toolbar.sizeSmall')}</span>
              {state?.textSize === 'sm' ? (
                <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" />
              ) : null}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSizeOpen(false);
                editor.chain().focus().setParagraph().setTextSize('lg').run();
              }}
              className="k-interactive w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] text-[15px] font-medium cursor-pointer"
            >
              <span>{t('note.studio.toolbar.sizeLarge')}</span>
              {state?.textSize === 'lg' ? (
                <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" />
              ) : null}
            </button>

            <div className="my-1 mx-2 h-px bg-[var(--k-border-hairline)]/65" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSizeOpen(false);
                editor.chain().focus().unsetTextSize().toggleHeading({ level: 1 }).run();
              }}
              className="k-interactive w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] text-[16px] font-bold cursor-pointer"
            >
              <span>{t('note.studio.toolbar.h1')}</span>
              {state?.h1 ? <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" /> : null}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSizeOpen(false);
                editor.chain().focus().unsetTextSize().toggleHeading({ level: 2 }).run();
              }}
              className="k-interactive w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] text-[14.5px] font-semibold cursor-pointer"
            >
              <span>{t('note.studio.toolbar.h2')}</span>
              {state?.h2 ? <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" /> : null}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSizeOpen(false);
                editor.chain().focus().unsetTextSize().toggleHeading({ level: 3 }).run();
              }}
              className="k-interactive w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--k-bg-surface-2)] text-[13.5px] font-semibold text-[var(--k-ink-secondary)] cursor-pointer"
            >
              <span>{t('note.studio.toolbar.h3')}</span>
              {state?.h3 ? <Check weight="bold" className="w-3.5 h-3.5 text-[var(--k-accent)]" /> : null}
            </button>
          </div>
        </PopoverSurface>

        <span className="w-px h-4 bg-[var(--k-border-hairline)]/70 mx-1 shrink-0" />

        {/* Core Inline Marks */}
        <button
          type="button"
          data-testid="format-bold-btn"
          title={`${t('note.studio.toolbar.bold')} (${isMac ? '⌘B' : 'Ctrl+B'})`}
          aria-label={t('note.studio.toolbar.bold')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={btnClass(state?.bold)}
        >
          <TextB weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="format-italic-btn"
          title={`${t('note.studio.toolbar.italic')} (${isMac ? '⌘I' : 'Ctrl+I'})`}
          aria-label={t('note.studio.toolbar.italic')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={btnClass(state?.italic)}
        >
          <TextItalic weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="format-underline-btn"
          title={`${t('note.studio.toolbar.underline')} (${isMac ? '⌘U' : 'Ctrl+U'})`}
          aria-label={t('note.studio.toolbar.underline')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={btnClass(state?.underline)}
        >
          <TextUnderline weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="format-strike-btn"
          title={t('note.studio.toolbar.strike')}
          aria-label={t('note.studio.toolbar.strike')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={btnClass(state?.strike)}
        >
          <TextStrikethrough weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="format-code-btn"
          title={t('note.studio.toolbar.code')}
          aria-label={t('note.studio.toolbar.code')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={btnClass(state?.code)}
        >
          <Code weight="bold" className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-[var(--k-border-hairline)]/70 mx-1 shrink-0" />

        {/* Text Color Picker */}
        <PopoverSurface
          open={colorOpen}
          onOpenChange={setColorOpen}
          side="top"
          align="center"
          preserveFocus
          widthClass="w-[216px] !p-2.5"
          trigger={
            <button
              type="button"
              data-no-press-scale="true"
              data-testid="format-color-btn"
              title={t('note.studio.toolbar.textColor')}
              aria-label={t('note.studio.toolbar.textColor')}
              onMouseDown={(e) => e.preventDefault()}
              className={`k-interactive relative inline-flex flex-col items-center justify-center h-7.5 w-7.5 rounded-[11px] cursor-pointer shrink-0 ${
                colorOpen || state?.textColor
                  ? 'bg-[var(--well)] shadow-[var(--carve)] text-[var(--k-ink-primary)]'
                  : 'text-[var(--k-ink-secondary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] hover:text-[var(--k-ink-primary)]'
              }`}
            >
              <span
                className="text-[12.5px] font-bold leading-none"
                style={activeTextSwatch ? { color: activeTextSwatch.dot } : undefined}
              >
                A
              </span>
              <span
                className="w-3.5 h-[3px] rounded-full mt-0.5"
                style={{
                  background:
                    activeTextSwatch?.dot ??
                    'linear-gradient(90deg, #ef4444 0%, #f59e0b 33%, #22c55e 66%, #3b82f6 100%)',
                }}
              />
            </button>
          }
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-medium text-[var(--k-ink-muted)]">
                {t('note.studio.toolbar.textColor')}
              </span>
              {state?.textColor ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setColorOpen(false);
                    editor.chain().focus().unsetTextColor().run();
                  }}
                  className="text-[11px] font-medium text-[var(--k-accent)] hover:underline cursor-pointer"
                >
                  {t('note.studio.toolbar.defaultColor')}
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {TEXT_COLOR_SWATCHES.map((swatch) => {
                const active = state?.textColor === swatch.key;
                return (
                  <button
                    key={swatch.key}
                    type="button"
                    data-testid={`format-color-${swatch.key}`}
                    title={locale === 'en' ? swatch.labelEn : swatch.labelRu}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setColorOpen(false);
                      if (active) {
                        editor.chain().focus().unsetTextColor().run();
                      } else {
                        editor.chain().focus().setTextColor(swatch.key).run();
                      }
                    }}
                    className={`k-interactive h-7.5 rounded-[10px] flex items-center justify-center cursor-pointer ${
                      active
                        ? 'bg-[var(--well)] shadow-[var(--carve)]'
                        : 'hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full ring-1 ring-black/15"
                      style={{ backgroundColor: swatch.dot }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverSurface>

        {/* Multi-color Highlight Marker Picker */}
        <PopoverSurface
          open={bgOpen}
          onOpenChange={setBgOpen}
          side="top"
          align="center"
          preserveFocus
          widthClass="w-[204px] !p-2.5"
          trigger={
            <button
              type="button"
              data-no-press-scale="true"
              data-testid="format-highlight-btn"
              title={t('note.studio.toolbar.highlight')}
              aria-label={t('note.studio.toolbar.highlight')}
              onMouseDown={(e) => e.preventDefault()}
              className={`k-interactive relative inline-flex flex-col items-center justify-center h-7.5 w-7.5 rounded-[11px] cursor-pointer shrink-0 ${
                bgOpen || state?.highlight
                  ? 'bg-[var(--well)] shadow-[var(--carve)] text-[var(--k-accent)]'
                  : 'text-[var(--k-ink-secondary)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] hover:text-[var(--k-ink-primary)]'
              }`}
            >
              <Highlighter weight="bold" className="w-3.5 h-3.5" />
              {state?.highlight ? (
                <span
                  className="w-3 h-[2px] rounded-full mt-[1px]"
                  style={{ backgroundColor: activeBgSwatch?.dot ?? 'var(--k-accent)' }}
                />
              ) : null}
            </button>
          }
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-medium text-[var(--k-ink-muted)]">
                {t('note.studio.toolbar.highlight')}
              </span>
              {state?.highlight ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setBgOpen(false);
                    editor.chain().focus().unsetHighlight().run();
                  }}
                  className="text-[11px] font-medium text-[var(--k-accent)] hover:underline cursor-pointer"
                >
                  {t('note.studio.toolbar.noHighlight')}
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {HIGHLIGHT_SWATCHES.map((swatch) => {
                const active = state?.highlight && state?.highlightColor === swatch.key;
                return (
                  <button
                    key={swatch.key}
                    type="button"
                    data-testid={`format-highlight-${swatch.key}`}
                    title={locale === 'en' ? swatch.labelEn : swatch.labelRu}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setBgOpen(false);
                      if (active) {
                        editor.chain().focus().unsetHighlight().run();
                      } else {
                        editor.chain().focus().setHighlight({ color: swatch.key }).run();
                      }
                    }}
                    className={`k-interactive h-7.5 rounded-[10px] flex items-center justify-center cursor-pointer ${
                      active
                        ? 'bg-[var(--well)] shadow-[var(--carve)]'
                        : 'hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-md ring-1 ring-black/15"
                      style={{ backgroundColor: swatch.dot, opacity: 0.72 }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverSurface>

        <span className="w-px h-4 bg-[var(--k-border-hairline)]/70 mx-1 shrink-0" />

        {/* Block & List Quick Toggles */}
        <button
          type="button"
          title={t('note.studio.toolbar.taskList')}
          aria-label={t('note.studio.toolbar.taskList')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          className={btnClass(state?.task)}
        >
          <CheckSquare weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title={t('note.studio.toolbar.bulletList')}
          aria-label={t('note.studio.toolbar.bulletList')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={btnClass(state?.bullet)}
        >
          <ListBullets weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title={t('note.studio.toolbar.orderedList')}
          aria-label={t('note.studio.toolbar.orderedList')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={btnClass(state?.ordered)}
        >
          <ListNumbers weight="bold" className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title={t('note.studio.toolbar.quote')}
          aria-label={t('note.studio.toolbar.quote')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={btnClass(state?.quote)}
        >
          <Quotes weight="bold" className="w-3.5 h-3.5" />
        </button>
        <PopoverSurface
          open={linkOpen}
          onOpenChange={(open) => {
            setLinkOpen(open);
            if (open) {
              setLinkUrl((editor.getAttributes('link')?.href as string | undefined) ?? '');
            }
          }}
          side="top"
          align="center"
          widthClass="w-[264px] !p-2"
          trigger={
            <button
              type="button"
              data-no-press-scale="true"
              data-testid="format-link-btn"
              title={t('note.studio.toolbar.link')}
              aria-label={t('note.studio.toolbar.link')}
              onMouseDown={(e) => e.preventDefault()}
              className={btnClass(linkOpen || state?.link)}
            >
              <LinkSimple weight="bold" className="w-3.5 h-3.5" />
            </button>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = linkUrl.trim();
              if (!trimmed) {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
              } else {
                const normalized = /^https?:\/\/|^mailto:/i.test(trimmed)
                  ? trimmed
                  : `https://${trimmed}`;
                if (editor.state.selection.empty) {
                  editor
                    .chain()
                    .focus()
                    .insertContent(`<a href="${normalized.replace(/"/g, '&quot;')}">${trimmed}</a>`)
                    .run();
                } else {
                  editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
                }
              }
              setLinkOpen(false);
              setLinkUrl('');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              autoFocus
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com"
              className="k-well flex-1 min-w-0 h-8 px-2.5 rounded-[11px] text-[12px] text-[var(--k-ink-primary)] placeholder:text-[var(--k-ink-muted)] outline-none select-text"
            />
            <button
              type="submit"
              aria-label={t('note.studio.applyLink')}
              className="k-cta-primary inline-flex items-center justify-center w-8 h-8 rounded-[11px] cursor-pointer shrink-0"
            >
              <Check weight="bold" className="w-3.5 h-3.5" />
            </button>
          </form>
        </PopoverSurface>

        <button
          type="button"
          title={t('note.studio.toolbar.clearFormat')}
          aria-label={t('note.studio.toolbar.clearFormat')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          className={btnClass(false)}
        >
          <Eraser className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quiet Live Word & Char Counter */}
      <div className="hidden @[850px]:flex items-center gap-1.5 shrink-0 pl-2 pr-1.5 text-[11px] text-[var(--k-ink-muted)] k-tabular select-none border-l border-[var(--k-border-hairline)]/60">
        {wordCount > 0 ? (
          <>
            <span>{t('note.studio.wordsCount', { count: wordCount })}</span>
            <span className="opacity-40">·</span>
            <span>{t('note.studio.charsCount', { count: charCount })}</span>
          </>
        ) : (
          <span className="opacity-70">/</span>
        )}
      </div>
      </div>
    </div>
  );
};
