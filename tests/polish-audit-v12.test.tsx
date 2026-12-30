// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { NodeSelection } from '@tiptap/pm/state';
import {
  KapsulaBlockKeyboardShortcuts,
  KapsulaCodeBlockWrap,
  KapsulaHighlight,
  KapsulaHorizontalRule,
} from '@shared/tiptap-rich-marks';
import { NoteStudio } from '@renderer/components/studio/NoteStudio';
import { CommandHudSurface } from '@renderer/surfaces/CommandHudSurface';
import { SegmentedControl } from '@renderer/components/ui/SegmentedControl';
import { RichNoteCard } from '@renderer/components/cards/RichNoteCard';
import {
  installJsdomPolyfills,
  installMockKapsulaApi,
  makeFocusBoard,
  makeOrbit,
  makeSettingsState,
  makeVaultItem,
  renderWithI18n,
} from './helpers/ui-test-harness';

function makeTestEditor(markdown: string) {
  return new Editor({
    extensions: [
      StarterKit.configure({ horizontalRule: false }),
      KapsulaHorizontalRule,
      KapsulaCodeBlockWrap,
      KapsulaBlockKeyboardShortcuts,
      KapsulaHighlight,
      Markdown,
    ],
    content: markdown,
    contentType: 'markdown',
  });
}

describe('Kapsula Polish Audit v1.2 — Block Context Menu, Keyboard Deletion, Tabs, HUD & Beautify Undo', () => {
  beforeAll(() => {
    installJsdomPolyfills();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('KapsulaCodeBlockWrap toggles data-k-wrap without corrupting fenced markdown output', () => {
    const editor = makeTestEditor('```ts\nconst longLine = "hello world";\n```');
    let codePos = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'codeBlock') {
        codePos = pos;
        return false;
      }
      return true;
    });
    expect(codePos).toBeGreaterThanOrEqual(0);
    expect(editor.state.doc.nodeAt(codePos)?.attrs.wrap).toBe(false);

    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(codePos, undefined, {
        ...editor.state.doc.nodeAt(codePos)!.attrs,
        wrap: true,
      })
    );
    expect(editor.state.doc.nodeAt(codePos)?.attrs.wrap).toBe(true);
    expect(editor.getHTML()).toContain('data-k-wrap="true"');
    expect(editor.getMarkdown()).toContain('```ts');
    expect(editor.getMarkdown()).toContain('const longLine = "hello world";');

    editor.destroy();
  });

  it('KapsulaBlockKeyboardShortcuts deletes dividers and unwraps empty code/quote blocks via Backspace & Delete', () => {
    // 1. Selected horizontalRule deleted via Backspace
    const ed1 = makeTestEditor('До\n\n---\n\nПосле');
    let hrPos = -1;
    ed1.state.doc.descendants((n, pos) => {
      if (n.type.name === 'horizontalRule') {
        hrPos = pos;
        return false;
      }
      return true;
    });
    expect(hrPos).toBeGreaterThan(0);
    ed1.view.dispatch(ed1.state.tr.setSelection(NodeSelection.create(ed1.state.doc, hrPos)));
    ed1.commands.keyboardShortcut('Backspace');
    let remainingHr = 0;
    ed1.state.doc.descendants((n) => {
      if (n.type.name === 'horizontalRule') remainingHr += 1;
    });
    expect(remainingHr).toBe(0);
    ed1.destroy();

    // 2. Backspace at start of paragraph immediately below <hr> deletes <hr>
    const ed2 = makeTestEditor('Верх\n\n---\n\nНиз');
    let belowPos = -1;
    ed2.state.doc.descendants((n, pos) => {
      if (n.type.name === 'paragraph' && n.textContent === 'Низ') {
        belowPos = pos + 1;
        return false;
      }
      return true;
    });
    expect(belowPos).toBeGreaterThan(0);
    ed2.commands.setTextSelection(belowPos);
    ed2.commands.keyboardShortcut('Backspace');
    let hrAfterBs = 0;
    ed2.state.doc.descendants((n) => {
      if (n.type.name === 'horizontalRule') hrAfterBs += 1;
    });
    expect(hrAfterBs).toBe(0);
    ed2.destroy();

    // 3. Delete at end of paragraph immediately above <hr> deletes <hr>
    const ed3 = makeTestEditor('Верх\n\n---\n\nНиз');
    let aboveEnd = -1;
    ed3.state.doc.descendants((n, pos) => {
      if (n.type.name === 'paragraph' && n.textContent === 'Верх') {
        aboveEnd = pos + 1 + n.content.size;
        return false;
      }
      return true;
    });
    ed3.commands.setTextSelection(aboveEnd);
    ed3.commands.keyboardShortcut('Delete');
    let hrAfterDel = 0;
    ed3.state.doc.descendants((n) => {
      if (n.type.name === 'horizontalRule') hrAfterDel += 1;
    });
    expect(hrAfterDel).toBe(0);
    ed3.destroy();

    // 4. Backspace inside empty codeBlock unwraps back to paragraph
    const ed4 = makeTestEditor('```\n\n```');
    ed4.commands.setTextSelection(1);
    expect(ed4.isActive('codeBlock')).toBe(true);
    ed4.commands.keyboardShortcut('Backspace');
    expect(ed4.isActive('codeBlock')).toBe(false);
    expect(ed4.isActive('paragraph')).toBe(true);
    ed4.destroy();
  });

  it('NoteStudio block context menu switches divider variants, toggles code wrap, keeps language submenu open on scroll, and deletes blocks', async () => {
    installMockKapsulaApi();
    const note = makeVaultItem({
      id: 'note-blocks-1',
      title: 'Блоки',
      body: 'Вступление\n\n---\n\n```js\nconst a = 1;\n```\n\n> Важная цитата',
    });

    const { container } = renderWithI18n(
      <NoteStudio
        item={note}
        orbits={[makeOrbit()]}
        focusBoards={[makeFocusBoard()]}
        availableTags={[]}
        soundEnabled={false}
        onItemUpdated={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    // 1. Right-click divider -> change variant to fade -> verify data-k-hr="fade"
    const hrEl = container.querySelector('.ProseMirror hr') as HTMLElement;
    expect(hrEl).toBeTruthy();
    fireEvent.contextMenu(hrEl, { clientX: 120, clientY: 160 });
    const hrMenu = await screen.findByTestId('editor-block-context-menu');
    expect(hrMenu.getAttribute('data-block-kind')).toBe('horizontalRule');
    fireEvent.click(screen.getByTestId('editor-ctx-hr-var-fade'));
    await waitFor(() => {
      expect(container.querySelector('.ProseMirror hr[data-k-hr="fade"]')).toBeTruthy();
    });

    // Right-click divider again -> delete divider
    const updatedHr = container.querySelector('.ProseMirror hr') as HTMLElement;
    fireEvent.contextMenu(updatedHr, { clientX: 120, clientY: 160 });
    await screen.findByTestId('editor-block-context-menu');
    fireEvent.click(screen.getByTestId('editor-ctx-del-hr'));
    await waitFor(() => {
      expect(container.querySelector('.ProseMirror hr')).toBeNull();
    });

    // 2. Right-click codeBlock -> open language submenu -> scroll inside it stays open -> toggle wrap
    const preEl = container.querySelector('.ProseMirror pre') as HTMLElement;
    expect(preEl).toBeTruthy();
    fireEvent.contextMenu(preEl, { clientX: 120, clientY: 180 });
    const codeMenu = await screen.findByTestId('editor-block-context-menu');
    expect(codeMenu.getAttribute('data-block-kind')).toBe('codeBlock');

    // Expand language submenu and scroll inside it — menu MUST stay open!
    const langTrigger = codeMenu.querySelector('[aria-expanded]') as HTMLElement;
    expect(langTrigger).toBeTruthy();
    fireEvent.click(langTrigger);
    const scrollBox = codeMenu.querySelector('.overflow-y-auto') as HTMLElement;
    expect(scrollBox).toBeTruthy();
    fireEvent.scroll(scrollBox);
    expect(screen.getByTestId('editor-block-context-menu')).toBeTruthy();

    // Toggle line wrap -> pre gets data-k-wrap="true"
    fireEvent.click(screen.getByTestId('editor-ctx-code-toggle-wrap'));
    await waitFor(() => {
      expect(container.querySelector('.ProseMirror pre[data-k-wrap="true"]')).toBeTruthy();
    });

    // 3. Right-click blockquote -> shows Copy quote + Insert above + Delete quote
    const quoteEl = container.querySelector('.ProseMirror blockquote') as HTMLElement;
    expect(quoteEl).toBeTruthy();
    fireEvent.contextMenu(quoteEl, { clientX: 120, clientY: 220 });
    const quoteMenu = await screen.findByTestId('editor-block-context-menu');
    expect(quoteMenu.getAttribute('data-block-kind')).toBe('blockquote');
    expect(screen.getByTestId('editor-ctx-copy-quote')).toBeTruthy();
    expect(screen.getByTestId('editor-ctx-ins-above')).toBeTruthy();
    fireEvent.click(screen.getByTestId('editor-ctx-del-quote'));
    await waitFor(() => {
      expect(container.querySelector('.ProseMirror blockquote')).toBeNull();
    });
  });

  it('NoteStudio AI «Украсить» transforms text and «Вернуть как было» restores original title & body', async () => {
    const originalBody = 'купить молоко позвонить маме отправить отчет';
    const beautifiedBody = '## Задачи\n\n- [ ] Купить молоко\n- [ ] Позвонить маме\n- [ ] Отправить отчёт';

    const note = makeVaultItem({
      id: 'note-beautify-1',
      title: 'Новая заметка',
      body: originalBody,
    });

    const { api } = installMockKapsulaApi({
      transformText: vi.fn(async () => ({
        titleSuggestion: 'Список дел на день',
        formattedText: beautifiedBody,
        extractedTasks: ['Купить молоко', 'Позвонить маме', 'Отправить отчёт'],
        usedCloud: false,
        changed: true,
        fallbackReason: null,
      })),
      updateItem: vi.fn(async (_id, patch) =>
        makeVaultItem({
          ...note,
          title: typeof patch.title === 'string' ? patch.title : note.title,
          body: typeof patch.body === 'string' ? patch.body : note.body,
        })
      ),
    });

    const onItemUpdated = vi.fn();
    renderWithI18n(
      <NoteStudio
        item={note}
        orbits={[makeOrbit()]}
        focusBoards={[makeFocusBoard()]}
        availableTags={[]}
        soundEnabled={false}
        onItemUpdated={onItemUpdated}
        onDelete={vi.fn()}
      />
    );

    // Open AI menu and click Apply
    fireEvent.click(screen.getByTestId('studio-ai-menu-btn'));
    const applyBtn = await screen.findByTestId('studio-beautify-btn');
    await act(async () => {
      fireEvent.click(applyBtn);
    });

    expect(api.transformText).toHaveBeenCalledTimes(1);
    const revertBtn = await screen.findByTestId('studio-revert-original-btn');
    expect(revertBtn).toBeTruthy();
    expect((screen.getByTestId('note-studio-title') as HTMLTextAreaElement).value).toBe(
      'Список дел на день'
    );

    // Click «Вернуть как было» and verify exact original restoration
    await act(async () => {
      fireEvent.click(revertBtn);
    });

    await waitFor(() => {
      expect((screen.getByTestId('note-studio-title') as HTMLTextAreaElement).value).toBe(
        'Новая заметка'
      );
    });
    expect(api.updateItem).toHaveBeenLastCalledWith(
      'note-beautify-1',
      expect.objectContaining({
        title: 'Новая заметка',
        body: originalBody,
      })
    );
    expect(screen.queryByTestId('studio-revert-original-btn')).toBeNull();
  });

  it('SegmentedControl applies high-contrast active tab tokens without width-shifting font-weight jumps', () => {
    renderWithI18n(
      <SegmentedControl<'a' | 'b'>
        value="a"
        onChange={vi.fn()}
        options={[
          { value: 'a', label: 'Поиск' },
          { value: 'b', label: 'Записать' },
        ]}
      />
    );
    const tablist = screen.getByRole('tablist');
    expect(tablist.className).toContain('bg-[var(--k-seg-track-bg)]');
    const thumb = screen.getByTestId('segmented-thumb');
    expect(thumb.className).toContain('bg-[var(--k-seg-thumb-bg)]');
    expect(thumb.className).toContain('shadow-[var(--k-seg-thumb-shadow)]');

    const activeTab = screen.getByRole('tab', { selected: true });
    const inactiveTab = screen.getByRole('tab', { selected: false });
    expect(activeTab.className).toContain('font-medium');
    expect(activeTab.className).toContain('text-[var(--k-ink-primary)]');
    expect(inactiveTab.className).toContain('font-medium');
    expect(inactiveTab.className).toContain('text-[var(--k-ink-secondary)]');

    cleanup();
    renderWithI18n(
      <SegmentedControl<'grid' | 'list'>
        value="grid"
        onChange={vi.fn()}
        size="xs"
        options={[
          { value: 'grid', label: 'Плитка' },
          { value: 'list', label: 'Список' },
        ]}
      />
    );
    expect(screen.getByRole('tab', { selected: true }).className).toContain('h-[26px]');
  });

  it('StudioWorkspace keeps feed-select-toggle-btn shrink-0 outside the inner horizontal chip scroll container', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/renderer/components/studio/shell/FeedToolbar.tsx'),
      'utf8'
    );
    const scrollIdx = src.indexOf('data-testid="feed-quick-filters-scroll"');
    const toggleIdx = src.indexOf('data-testid="feed-select-toggle-btn"');
    expect(scrollIdx).toBeGreaterThan(-1);
    expect(toggleIdx).toBeGreaterThan(scrollIdx);
    const between = src.slice(scrollIdx, toggleIdx);
    expect(between).toContain('{quickFilterChips}');
    expect(between).toContain('</div>');
  });

  it('CommandHudSurface renders rich bullets & checkboxes in right pane and uses crisp non-layoutId list highlight', async () => {
    const checklistNote = makeVaultItem({
      id: 'hud-note-1',
      title: 'Платная версия',
      body: '- Пункт списка\n- [ ] Первый чекбокс\n- [x] Выполненный пункт',
    });

    installMockKapsulaApi({
      queryVault: vi.fn(async () => [checklistNote]),
    });

    const { container } = renderWithI18n(
      <CommandHudSurface settings={makeSettingsState()} onSettingsUpdated={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByTestId('hud-editor-title')).toBeTruthy();
    });

    const hudEditorEl = screen.getByTestId('hud-right-editor');
    expect(hudEditorEl.querySelector('ul:not([data-type="taskList"]) li')).toBeTruthy();
    expect(hudEditorEl.querySelectorAll('ul[data-type="taskList"] input[type="checkbox"]').length).toBe(2);

    // Integer-snapped list highlight replaces Framer Motion AnimateHighlight
    const hl = container.querySelector('[data-testid="hud-list-highlight"]') as HTMLElement | null;
    expect(hl).toBeTruthy();
    expect(hl!.style.top).toMatch(/^\d+px$/);
  });

  it('use-pointer-sortable omits fractional scale() on dragged rows to prevent text blur', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/renderer/lib/use-pointer-sortable.ts'),
      'utf8'
    );
    expect(src).not.toContain('scale(1.012)');
    expect(src).toContain("window.addEventListener('blur', onWindowBlur)");
  });

  it('RichNoteCard hides redundant truncated heading on long single-task cards', () => {
    const longTaskItem = makeVaultItem({
      id: 'long-task-1',
      title: 'Скорость загрузки оптимизировать до вылизанной по всему сайту,...',
      body: '- [ ] Скорость загрузки оптимизировать до вылизанной по всему сайту, продумать кэширование статики',
    });
    const { container } = renderWithI18n(<RichNoteCard item={longTaskItem} />);
    expect(container.querySelector('h3')).toBeNull();
    expect(screen.getByTestId('card-task-text-long-task-1-0').textContent).toContain(
      'Скорость загрузки оптимизировать'
    );
  });
});
