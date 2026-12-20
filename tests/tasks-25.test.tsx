// @vitest-environment jsdom
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { VaultRepository } from '@main/db/repository';
import { CapturePipeline } from '@main/pipeline/capture-pipeline';
import { VaultCrypto } from '@main/security/vault-crypto';
import { MobileVaultStore } from '@mobile/storage/mobile-store';
import { TasksView as MobileTasksView } from '@mobile/components/TasksView';
import { MobileI18nProvider } from '@mobile/lib/mobile-i18n';
import { TasksHubView } from '@renderer/components/studio/TasksHubView';
import { extractTaskMediaFilenames } from '@shared/sync-contract';
import {
  getScopedTaskLabels,
  mergeTaskFoldersByLww,
  mergeTaskLabelsByLww,
  normalizeTaskLinkUrl,
  reconcileTaskMeta,
} from '@shared/task-helpers';
import type { TaskAttachment, TaskFolder, TaskLabel, TaskLink, VaultTaskEntry } from '@shared/types';
import {
  installJsdomPolyfills,
  installMockKapsulaApi,
  makeOrbit,
  makeTaskEntry,
  renderWithI18n,
} from './helpers/ui-test-harness';

vi.mock('@number-flow/react', () => ({
  default: ({ value }: { value: number }) => React.createElement('span', null, String(value)),
}));

const tempDirs: string[] = [];
const openRepos: VaultRepository[] = [];
const openCryptos: VaultCrypto[] = [];

function makeTempDir(prefix = 'kapsula-tasks25-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createRepoAndPipeline() {
  const dir = makeTempDir();
  const repo = new VaultRepository(path.join(dir, 'vault.sqlite'));
  openRepos.push(repo);
  const cryptoVault = new VaultCrypto(dir, null);
  openCryptos.push(cryptoVault);
  const pipeline = new CapturePipeline({
    repo,
    cryptoVault,
    dataDir: dir,
    getConfig: () => ({
      activeMode: 'autopilot',
      activeFocusBoardId: null,
      aiProvider: 'local',
      apiKey: null,
      monthlyCapUsd: 5,
      enableAutoOcr: false,
      enableUrlUnfurl: false,
    }),
  });
  return { dir, repo, pipeline };
}

beforeAll(() => {
  installJsdomPolyfills();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  while (openCryptos.length > 0) {
    try {
      openCryptos.pop()!.dispose();
    } catch {
      // ignore
    }
  }
  while (openRepos.length > 0) {
    try {
      openRepos.pop()!.close();
    } catch {
      // ignore
    }
  }
  while (tempDirs.length > 0) {
    try {
      fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('Tasks 2.5: DB Schema, Folders/Labels CRUD, Attachments, Links & E2EE Sync', () => {
  it('migrates idempotently and supports full Task Folders & Scoped Labels CRUD with clean detachment on delete', () => {
    const { dir, repo } = createRepoAndPipeline();
    const orbit = repo.createOrbit({ name: 'Kapsula', description: 'Продукт' });

    const f1 = repo.createTaskFolder({
      name: 'Релиз 1.2',
      color: '#E86A33',
      icon: 'rocket',
      orbitId: orbit.id,
    });
    const f2 = repo.createTaskFolder({
      name: 'Дизайн',
      color: '#8B5CF6',
      icon: 'palette',
    });

    expect(repo.listTaskFolders().map((f) => f.id)).toEqual([f1.id, f2.id]);

    // Rename & reorder folders
    const renamed = repo.updateTaskFolder(f1.id, { name: 'Релиз 1.2.0', color: '#2EA06B' });
    expect(renamed?.name).toBe('Релиз 1.2.0');
    expect(renamed?.color).toBe('#2EA06B');

    const reordered = repo.reorderTaskFolders([f2.id, f1.id]);
    expect(reordered.map((f) => f.id)).toEqual([f2.id, f1.id]);

    // Scoped & global labels
    const lblScoped = repo.createTaskLabel({
      name: 'Баг',
      color: '#EF4444',
      scopeOrbitId: orbit.id,
      scopeFolderId: f1.id,
    });
    const lblGlobal = repo.createTaskLabel({
      name: 'Идея',
      color: '#3B82F6',
    });

    const visibleInF1 = getScopedTaskLabels(repo.listTaskLabels(), {
      orbitId: orbit.id,
      folderId: f1.id,
    });
    expect(visibleInF1.map((l) => l.id)).toEqual([lblScoped.id, lblGlobal.id]);

    const visibleInF2 = getScopedTaskLabels(repo.listTaskLabels(), {
      orbitId: null,
      folderId: f2.id,
    });
    expect(visibleInF2.map((l) => l.id)).toEqual([lblGlobal.id]);

    // Create task inside folder with label, tag, attachment & link
    const att: TaskAttachment = {
      id: 'att-1',
      filename: 'ta_abc123.pdf',
      originalName: 'Спецификация.pdf',
      mimeType: 'application/pdf',
      size: 42_000,
      kind: 'file',
      addedAt: Date.now(),
    };
    const lnk: TaskLink = {
      id: 'lnk-1',
      url: 'https://github.com/Suther1and/kapsula',
      title: 'Kapsula Repo',
      domain: 'github.com',
      addedAt: Date.now(),
    };
    const item = repo.createStandaloneTask({
      text: 'Добавить папки задач и вложения',
      orbit: orbit.id,
      folderId: f1.id,
      attachments: [att],
      links: [lnk],
      tags: ['tasks', 'ux'],
      labelIds: [lblScoped.id, lblGlobal.id],
      notes: 'Поддержать drag-and-drop файлов',
    });
    expect(item).toBeTruthy();

    // Media GC protection: task attachment is counted as referenced!
    expect(repo.countItemsByMediaRef('ta_abc123.pdf')).toBe(1);
    expect(extractTaskMediaFilenames(item!.mediaMeta)).toEqual(['ta_abc123.pdf']);

    // Reopen DB on same path -> idempotent migration keeps everything intact
    repo.close();
    openRepos.pop();
    const reopened = new VaultRepository(path.join(dir, 'vault.sqlite'));
    openRepos.push(reopened);

    const listed = reopened.listVaultTasks();
    const loadedTask = listed.find((t) => t.itemId === item!.id)!;
    expect(loadedTask.folderId).toBe(f1.id);
    expect(loadedTask.attachments).toHaveLength(1);
    expect(loadedTask.attachments![0]!.originalName).toBe('Спецификация.pdf');
    expect(loadedTask.links).toHaveLength(1);
    expect(loadedTask.links![0]!.domain).toBe('github.com');
    expect(loadedTask.tags).toEqual(['tasks', 'ux']);
    expect(loadedTask.labelIds).toEqual([lblScoped.id, lblGlobal.id]);

    // Toggle task done & rename text -> preserves rich metadata!
    reopened.toggleVaultTask({
      itemId: loadedTask.itemId,
      sourceType: 'markdown',
      taskIndex: 0,
      done: true,
    });
    reopened.updateVaultTaskText({
      itemId: loadedTask.itemId,
      taskKey: 'md:0',
      text: 'Добавить папки задач и вложения v2',
    });
    const afterToggle = reopened.listVaultTasks().find((t) => t.itemId === item!.id)!;
    expect(afterToggle.done).toBe(true);
    expect(afterToggle.folderId).toBe(f1.id);
    expect(afterToggle.attachments).toHaveLength(1);
    expect(afterToggle.links).toHaveLength(1);
    expect(afterToggle.tags).toEqual(['tasks', 'ux']);
    expect(afterToggle.labelIds).toEqual([lblScoped.id, lblGlobal.id]);

    // Deleting folder detaches task cleanly back to Inbox (folderId: null)
    expect(reopened.deleteTaskFolder(f1.id)).toBe(true);
    const afterFolderDel = reopened.listVaultTasks().find((t) => t.itemId === item!.id)!;
    expect(afterFolderDel.folderId).toBeNull();

    // Deleting label removes it from task labelIds cleanly
    expect(reopened.deleteTaskLabel(lblScoped.id)).toBe(true);
    const afterLabelDel = reopened.listVaultTasks().find((t) => t.itemId === item!.id)!;
    expect(afterLabelDel.labelIds).toEqual([lblGlobal.id]);
  });

  it('saves arbitrary file and PNG image attachments via CapturePipeline with content addressing and size guards', async () => {
    const { dir, pipeline } = createRepoAndPipeline();

    const pdfBytes = new Uint8Array(Buffer.from('%PDF-1.4\n%test-document\n'));
    const pdfAtt = await pipeline.saveTaskAttachmentAsset({
      bytes: pdfBytes,
      fileName: '../../Счёт №42.pdf',
      mimeType: 'application/pdf',
    });
    expect(pdfAtt.kind).toBe('file');
    expect(pdfAtt.originalName).toBe('Счёт №42.pdf');
    expect(pdfAtt.filename).toMatch(/^ta_[a-f0-9]{22}\.pdf$/);
    expect(fs.existsSync(path.join(dir, 'media', pdfAtt.filename))).toBe(true);

    // Minimal valid 1x1 PNG
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const imgAtt = await pipeline.saveTaskAttachmentAsset({
      base64: `data:image/png;base64,${pngBase64}`,
      fileName: 'mockup.png',
      mimeType: 'image/png',
    });
    expect(imgAtt.kind).toBe('image');
    expect(imgAtt.filename).toMatch(/^ta_[a-f0-9]{22}\.png$/);
    expect(fs.existsSync(path.join(dir, 'media', imgAtt.filename))).toBe(true);

    // Reject empty payloads
    await expect(
      pipeline.saveTaskAttachmentAsset({ bytes: new Uint8Array(0), fileName: 'empty.txt' })
    ).rejects.toThrow();
  });

  it('serializes & merges Task Folders and Labels in E2EE workspace_prefs across Desktop and Mobile stores', async () => {
    const { repo: desktopRepo } = createRepoAndPipeline();
    const mobileStore = new MobileVaultStore({ memoryOnly: true });
    await mobileStore.init();

    // Desktop creates folder A & label A
    const fDesktop = desktopRepo.createTaskFolder({ name: 'Работа', color: '#3B82F6', icon: 'briefcase' });
    const lDesktop = desktopRepo.createTaskLabel({ name: 'Срочно', color: '#EF4444' });

    // Mobile creates folder B & label B offline
    const fMobile = await mobileStore.createTaskFolder({ name: 'Личное', color: '#2EA06B', icon: 'heart' });
    const lMobile = await mobileStore.createTaskLabel({ name: 'Дом', color: '#F59E0B' });

    // Sync Desktop -> Mobile
    const desktopPrefs = desktopRepo.getWorkspacePrefsForSync()!;
    expect(desktopPrefs.taskFolders).toHaveLength(1);
    expect(desktopPrefs.taskLabels).toHaveLength(1);

    const applyRes = await mobileStore.applySyncedWorkspacePrefs(
      { ...desktopPrefs, updatedAt: Date.now() + 5000, syncVersion: 10 },
      'desktop-dev',
      'mobile-dev'
    );
    expect(applyRes.applied).toBe(true);

    // Both offline folders & labels survive per-ID LWW merge!
    const mobileFolders = mobileStore.listTaskFolders();
    expect(mobileFolders.map((f) => f.id).sort()).toEqual([fDesktop.id, fMobile.id].sort());
    const mobileLabels = mobileStore.listTaskLabels();
    expect(mobileLabels.map((l) => l.id).sort()).toEqual([lDesktop.id, lMobile.id].sort());

    // Mobile saves attachment on task & syncs prefs back to Desktop
    const mTaskItem = await mobileStore.addQuickTask(
      'Мобильная задача в папке',
      '',
      null,
      'inbox',
      'high',
      fDesktop.id
    );
    const savedAtt = await mobileStore.saveTaskAttachment({
      fileName: 'photo.png',
      mimeType: 'image/png',
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
    await mobileStore.updateTaskMeta({
      itemId: mTaskItem.id,
      taskKey: 'md:0',
      attachments: [savedAtt],
      links: [{ id: 'ml-1', url: 'https://example.com/spec', title: 'Spec', domain: 'example.com', addedAt: Date.now() }],
      tags: ['mobile'],
      labelIds: [lDesktop.id],
    });
    const mTasks = mobileStore.listVaultTasks();
    const mTask = mTasks.find((t) => t.itemId === mTaskItem.id)!;
    expect(mTask.folderId).toBe(fDesktop.id);
    expect(mTask.attachments).toHaveLength(1);
    expect(mTask.links).toHaveLength(1);
    expect(mTask.tags).toEqual(['mobile']);
    expect(mTask.labelIds).toEqual([lDesktop.id]);

    // Sync Mobile -> Desktop merges back
    const mobilePrefs = mobileStore.getWorkspacePrefsForSync();
    const dApply = desktopRepo.applySyncedWorkspacePrefs(
      { ...mobilePrefs, updatedAt: Date.now() + 10_000, syncVersion: 20 },
      'mobile-dev',
      'desktop-dev'
    );
    expect(dApply.applied).toBe(true);
    expect(desktopRepo.listTaskFolders().map((f) => f.id).sort()).toEqual(
      [fDesktop.id, fMobile.id].sort()
    );
  });

  it('normalizes URLs, preserves rich task metadata across reconcileTaskMeta shifts, and merges tombstones via LWW', () => {
    expect(normalizeTaskLinkUrl('github.com/Suther1and/kapsula')).toBe(
      'https://github.com/Suther1and/kapsula'
    );
    expect(normalizeTaskLinkUrl('javascript:alert(1)')).toBeNull();

    const reconciled = reconcileTaskMeta(
      [
        { taskKey: 'md:0', text: 'Новая верхняя задача', done: false },
        { taskKey: 'md:1', text: 'Связанная задача', done: false },
      ],
      {
        'md:0': {
          columnId: 'in_progress',
          boardOrder: 500,
          priority: 'high',
          dueAt: null,
          folderId: 'tf_design',
          tags: ['ui'],
          labelIds: ['tl_1'],
          links: [{ id: 'l1', url: 'https://figma.com', domain: 'figma.com', addedAt: 1 }],
          attachments: [
            {
              id: 'a1',
              filename: 'ta_1.png',
              originalName: 'shot.png',
              mimeType: 'image/png',
              size: 100,
              kind: 'image',
              addedAt: 1,
            },
          ],
          textHash: undefined,
        },
      }
    );
    // Shifted task or in-place fallback retains fields without throwing
    expect(Object.keys(reconciled)).toEqual(['md:0', 'md:1']);

    const mergedFolders = mergeTaskFoldersByLww(
      [{ id: 'f1', name: 'Old', color: '#E86A33', icon: 'folder', orbitId: null, sortOrder: 0, createdAt: 1, updatedAt: 10, deletedAt: null }],
      [{ id: 'f1', name: 'Old', color: '#E86A33', icon: 'folder', orbitId: null, sortOrder: 0, createdAt: 1, updatedAt: 20, deletedAt: 20 }]
    );
    expect(mergedFolders[0]!.deletedAt).toBe(20);

    const mergedLabels = mergeTaskLabelsByLww(
      [{ id: 'l1', name: 'Bug', color: '#EF4444', scopeOrbitId: null, scopeFolderId: null, sortOrder: 0, createdAt: 1, updatedAt: 10, deletedAt: null }],
      [{ id: 'l1', name: 'Critical Bug', color: '#EF4444', scopeOrbitId: null, scopeFolderId: null, sortOrder: 0, createdAt: 1, updatedAt: 15, deletedAt: null }]
    );
    expect(mergedLabels[0]!.name).toBe('Critical Bug');
  });
});

describe('Tasks 2.5: Desktop & Mobile UI Integration', () => {
  it('Desktop TasksHubView creates folders, expands a task inline, adds links/labels/tags, and filters by label', async () => {
    const folders: TaskFolder[] = [
      {
        id: 'tf_prod',
        name: 'Продукт',
        color: '#E86A33',
        icon: 'rocket',
        orbitId: null,
        sortOrder: 0,
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
      },
    ];
    const labels: TaskLabel[] = [
      {
        id: 'tl_bug',
        name: 'Баг',
        color: '#EF4444',
        scopeOrbitId: null,
        scopeFolderId: 'tf_prod',
        sortOrder: 0,
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
      },
    ];

    const updateTaskMetaMock = vi.fn(async () => null);
    const createTaskMock = vi.fn(async () => {});
    const unfurlMock = vi.fn(async (url: string) => ({
      url,
      title: 'Kapsula Docs',
      domain: 'docs.kapsula.app',
      faviconUrl: null,
      ogImageUrl: null,
    }));

    installMockKapsulaApi({
      listTaskFolders: vi.fn(async () => folders),
      listTaskLabels: vi.fn(async () => labels),
      updateTaskMeta: updateTaskMetaMock as never,
      unfurlTaskLink: unfurlMock,
    });

    const t1: VaultTaskEntry = makeTaskEntry({
      id: 'task-a',
      itemId: 'item-a',
      taskKey: 'md:0',
      text: 'Сверстать папки задач',
      folderId: 'tf_prod',
      labelIds: ['tl_bug'],
      tags: ['frontend'],
      columnId: 'inbox',
    });
    const t2: VaultTaskEntry = makeTaskEntry({
      id: 'task-b',
      itemId: 'item-b',
      taskKey: 'md:0',
      text: 'Купить кофе',
      folderId: null,
      columnId: 'inbox',
    });

    renderWithI18n(
      <TasksHubView
        tasks={[t1, t2]}
        orbits={[makeOrbit()]}
        viewMode="list"
        onToggleTask={vi.fn(async () => {})}
        onOpenItem={vi.fn()}
        onAddQuickTask={vi.fn(async () => {})}
        onCreateTask={createTaskMock}
      />
    );

    // Wait for folders to hydrate and switch into custom folder "Продукт"
    const folderBtn = (await screen.findAllByTestId('task-folder-item-tf_prod'))[0]!;
    fireEvent.click(folderBtn);

    await waitFor(() => {
      expect(screen.getByText('Сверстать папки задач')).toBeTruthy();
      expect(screen.queryByText('Купить кофе')).toBeNull();
    });

    // Quick-adding inside folder passes folderId = tf_prod
    const quickInput = screen.getByTestId('quick-task-input');
    fireEvent.change(quickInput, { target: { value: 'Проверить загрузку PDF' } });
    fireEvent.submit(quickInput.closest('form')!);
    await waitFor(() => {
      expect(createTaskMock).toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'Проверить загрузку PDF',
          folderId: 'tf_prod',
        })
      );
    });

    // Expand task inline
    fireEvent.click(screen.getByTestId('task-expand-btn-task-a'));
    const expanded = await screen.findByTestId('task-expanded-panel-task-a');
    expect(expanded).toBeTruthy();

    // Add link inside expanded task -> calls updateTaskMeta + unfurlTaskLink
    const linkInput = screen.getByTestId('task-link-input-task-a');
    fireEvent.change(linkInput, { target: { value: 'docs.kapsula.app/guide' } });
    fireEvent.submit(linkInput.closest('form')!);
    await waitFor(() => {
      expect(updateTaskMetaMock).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'item-a',
          taskKey: 'md:0',
          links: expect.arrayContaining([
            expect.objectContaining({ url: 'https://docs.kapsula.app/guide' }),
          ]),
        })
      );
      expect(unfurlMock).toHaveBeenCalledWith('https://docs.kapsula.app/guide');
    });

    // Filter by scoped label "Баг"
    const labelFilter = screen.getByTestId('task-label-filter-tl_bug');
    fireEvent.click(labelFilter);
    expect(screen.getByText('Сверстать папки задач')).toBeTruthy();
  });

  it('Mobile TasksView renders folders strip, filters by folder, and exposes attachments/links/notes in task details', async () => {
    const store = new MobileVaultStore({ memoryOnly: true });
    await store.init();
    const folder = await store.createTaskFolder({ name: 'Спринт', color: '#E86A33' });
    const label = await store.createTaskLabel({ name: 'Важно', color: '#EF4444', scopeFolderId: folder.id });

    const task: VaultTaskEntry = makeTaskEntry({
      id: 'mt-1',
      itemId: 'mi-1',
      taskKey: 'md:0',
      text: 'Сделать мобильный превьюер',
      folderId: folder.id,
      labelIds: [label.id],
      tags: ['android'],
      notes: 'Проверить на Fold',
      columnId: 'inbox',
    });

    renderWithI18n(
      <MobileI18nProvider locale="ru">
        <MobileTasksView
          tasks={[task]}
          items={[]}
          orbits={[makeOrbit()]}
          columns={[
            { id: 'inbox', title: 'Входящие', color: '#94A3B8', order: 0 },
            { id: 'done', title: 'Готово', color: '#2EA06B', order: 1, isDone: true },
          ]}
          store={store}
          isExpanded={true}
          searchQuery=""
          selectedTaskId="mt-1"
          onSelectTask={vi.fn()}
          onToggleTask={vi.fn(async () => {})}
          onAddQuickTask={vi.fn(async () => {})}
          onEditTaskText={vi.fn(async () => {})}
          onDeleteTask={vi.fn(async () => {})}
          onMoveTaskOnBoard={vi.fn(async () => {})}
          onUpdateTaskMeta={vi.fn(async () => {})}
          onSaveColumns={vi.fn(async () => {})}
          onOpenNote={vi.fn()}
        />
      </MobileI18nProvider>
    );

    expect(screen.getByTestId('mobile-task-folders-strip')).toBeTruthy();
    expect(screen.getByTestId(`mobile-task-folder-${folder.id}`)).toBeTruthy();
    expect((screen.getByTestId('mobile-task-notes') as HTMLTextAreaElement).value).toBe(
      'Проверить на Fold'
    );
    expect(screen.getByTestId('mobile-task-attach-btn')).toBeTruthy();
    expect(screen.getByTestId('mobile-task-link-input')).toBeTruthy();
  });

  it('Desktop TasksHubView creates a new folder inline, attaches a file via input, adds #tags, and supports bulk folder move in repository', async () => {
    const createFolderMock = vi.fn(async (inp: { name: string; color?: string; icon?: string }) => ({
      id: 'tf_created',
      name: inp.name,
      color: inp.color || '#E86A33',
      icon: inp.icon || 'folder',
      orbitId: null,
      sortOrder: 0,
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
    }));
    const saveAttachmentMock = vi.fn(async (inp: { fileName: string; mimeType?: string; bytes?: Uint8Array }) => ({
      id: 'att_ui_1',
      filename: 'ta_uploaded.pdf',
      originalName: inp.fileName,
      mimeType: inp.mimeType || 'application/pdf',
      size: inp.bytes?.byteLength ?? 10,
      kind: 'file' as const,
      addedAt: 2000,
    }));
    const updateTaskMetaMock = vi.fn(async () => null);

    installMockKapsulaApi({
      listTaskFolders: vi.fn(async () => []),
      listTaskLabels: vi.fn(async () => []),
      createTaskFolder: createFolderMock,
      saveTaskAttachment: saveAttachmentMock,
      updateTaskMeta: updateTaskMetaMock as never,
    });

    const t1: VaultTaskEntry = makeTaskEntry({
      id: 'task-attach-1',
      itemId: 'item-attach-1',
      taskKey: 'md:0',
      text: 'Прикрепить договор и тег',
      columnId: 'inbox',
    });

    renderWithI18n(
      <TasksHubView
        tasks={[t1]}
        orbits={[makeOrbit()]}
        viewMode="list"
        onToggleTask={vi.fn(async () => {})}
        onOpenItem={vi.fn()}
        onAddQuickTask={vi.fn(async () => {})}
        onCreateTask={vi.fn(async () => {})}
      />
    );

    // Create a new folder via sidebar "+" button
    const addFolderBtn = screen.getAllByTestId('task-folder-add-btn')[0]!;
    fireEvent.click(addFolderBtn);
    const folderInput = await screen.findByTestId('task-folder-create-name-input');
    fireEvent.change(folderInput, { target: { value: 'Документы' } });
    fireEvent.click(screen.getByTestId('task-folder-create-submit-btn'));
    await waitFor(() => {
      expect(createFolderMock).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Документы' })
      );
    });

    // Switch back to All tasks, expand task, upload a PDF and add a #tag
    fireEvent.click(screen.getAllByTestId('task-folder-nav-all')[0]!);
    fireEvent.click(screen.getByTestId('task-expand-btn-task-attach-1'));
    await screen.findByTestId('task-expanded-panel-task-attach-1');

    const fileInput = screen.getByTestId('task-attachment-file-input-task-attach-1') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4 mock'], 'dogovor.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    await waitFor(() => {
      expect(saveAttachmentMock).toHaveBeenCalledWith(
        expect.objectContaining({ fileName: 'dogovor.pdf', mimeType: 'application/pdf' })
      );
      expect(updateTaskMetaMock).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'item-attach-1',
          attachments: expect.arrayContaining([
            expect.objectContaining({ originalName: 'dogovor.pdf' }),
          ]),
        })
      );
    });

    const tagInput = screen.getByTestId('task-tag-input-task-attach-1');
    fireEvent.change(tagInput, { target: { value: '#urgent-doc' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });
    await waitFor(() => {
      expect(updateTaskMetaMock).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'item-attach-1',
          tags: ['urgent-doc'],
        })
      );
    });

    // Verify bulk folder assignment in repository
    const { repo } = createRepoAndPipeline();
    const fld = repo.createTaskFolder({ name: 'Архив дел' });
    const a = repo.createStandaloneTask({ text: 'Дело 1' })!;
    const b = repo.createStandaloneTask({ text: 'Дело 2' })!;
    const bulkRes = repo.bulkUpdateTasksMeta({
      tasks: [
        { itemId: a.id, taskKey: 'md:0' },
        { itemId: b.id, taskKey: 'md:0' },
      ],
      folderId: fld.id,
      tags: ['batch'],
    });
    expect(bulkRes.updatedItems).toHaveLength(2);
    expect(bulkRes.tasks.filter((x) => x.folderId === fld.id)).toHaveLength(2);
    expect(bulkRes.tasks.every((x) => x.tags?.includes('batch'))).toBe(true);
  });

  it('protects shared ta_* attachments during purge/cleanup, converges offline folders when local prefs are newer, unscopes mobile folder labels, and keeps SVG as file', async () => {
    const { repo, pipeline } = createRepoAndPipeline();

    // 1) SVG must NOT be marked kind='image' (kapsula-media serves octet-stream + nosniff)
    const svgBytes = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));
    const svgAtt = await pipeline.saveTaskAttachmentAsset({
      bytes: svgBytes,
      fileName: 'diagram.svg',
      mimeType: 'image/svg+xml',
    });
    expect(svgAtt.kind).toBe('file');

    // 2) Shared content-addressed ta_* attachment across two tasks -> GC safety on Desktop
    const sharedAtt: TaskAttachment = {
      id: 'att-shared-1',
      filename: svgAtt.filename,
      originalName: 'diagram.svg',
      mimeType: 'image/svg+xml',
      size: svgBytes.byteLength,
      kind: 'file',
      addedAt: Date.now(),
    };
    const task1 = repo.createStandaloneTask({ text: 'Задача 1', attachments: [sharedAtt] })!;
    const task2 = repo.createStandaloneTask({ text: 'Задача 2', attachments: [{ ...sharedAtt, id: 'att-shared-2' }] })!;

    repo.upsertBlobCache({
      localName: svgAtt.filename,
      blobId: 'a'.repeat(64),
      sha256: 'b'.repeat(64),
      byteSize: svgBytes.byteLength,
      mtimeMs: Date.now(),
      uploadedForUser: 'user-1',
    });

    // Purging task1 must NOT enqueue cloud blob delete or prune shared blob cache because task2 still references it
    repo.deleteItem(task1.id);
    const purge1 = repo.purgeItemPermanently(task1.id);
    expect(purge1.freedMedia).toContain(svgAtt.filename);
    expect(repo.getPendingBlobDeletes()).toEqual([]);
    expect(repo.getBlobCache(svgAtt.filename)).not.toBeNull();

    // Purging task2 now releases the last reference so cloud blob delete is queued and cache is pruned
    repo.deleteItem(task2.id);
    const purge2 = repo.purgeItemPermanently(task2.id);
    expect(purge2.freedMedia).toContain(svgAtt.filename);
    expect(repo.getPendingBlobDeletes()).toContain('a'.repeat(64));
    expect(repo.getBlobCache(svgAtt.filename)).toBeNull();

    // 3) Offline multi-device convergence when local workspace_prefs has strictly newer timestamp
    const localFolder = repo.createTaskFolder({ name: 'Локальная папка', color: '#E86A33' });
    const mobileStore = new MobileVaultStore({ memoryOnly: true });
    await mobileStore.init();
    const remoteFolder = await mobileStore.createTaskFolder({ name: 'Офлайн мобильная', color: '#3B82F6' });
    const remoteScopedLbl = await mobileStore.createTaskLabel({
      name: 'Метка папки',
      color: '#EF4444',
      scopeFolderId: remoteFolder.id,
    });

    // Simulate remote payload having an OLDER workspace_prefs timestamp (cmp === 'local')
    const desktopPrefsBefore = repo.getWorkspacePrefsForSync()!;
    const olderMobilePrefs = {
      ...mobileStore.getWorkspacePrefsForSync(),
      updatedAt: desktopPrefsBefore.updatedAt - 10_000,
      syncVersion: Math.max(1, desktopPrefsBefore.syncVersion - 1),
    };
    const mergeOnDesktop = repo.applySyncedWorkspacePrefs(olderMobilePrefs, 'mobile-dev', 'desktop-dev');
    expect(mergeOnDesktop.applied).toBe(true);
    expect(repo.listTaskFolders().map((f) => f.id).sort()).toEqual(
      [localFolder.id, remoteFolder.id].sort()
    );
    expect(repo.listDirtyEntities(50).some((d) => d.entityType === 'workspace_prefs')).toBe(true);

    // Same offline convergence when Mobile has strictly newer workspace_prefs timestamp
    const mobilePrefsBefore = mobileStore.getWorkspacePrefsForSync();
    const olderDesktopPrefs = {
      ...repo.getWorkspacePrefsForSync()!,
      updatedAt: mobilePrefsBefore.updatedAt - 10_000,
      syncVersion: 1,
    };
    const mergeOnMobile = await mobileStore.applySyncedWorkspacePrefs(
      olderDesktopPrefs,
      'desktop-dev',
      'mobile-dev'
    );
    expect(mergeOnMobile.applied).toBe(true);
    expect(mobileStore.listTaskFolders().map((f) => f.id).sort()).toEqual(
      [localFolder.id, remoteFolder.id].sort()
    );

    // 4) Mobile deleteTaskFolder unscopes folder-scoped labels + attachment GC & 48 MB cap & SVG guard
    expect(await mobileStore.deleteTaskFolder(remoteFolder.id)).toBe(true);
    const unscoped = mobileStore.listTaskLabels().find((l) => l.id === remoteScopedLbl.id);
    expect(unscoped).toBeTruthy();
    expect(unscoped!.scopeFolderId).toBeNull();

    const mobileSvg = await mobileStore.saveTaskAttachment({
      fileName: 'icon.svg',
      mimeType: 'image/svg+xml',
      bytes: svgBytes,
    });
    expect(mobileSvg.kind).toBe('file');

    const mTask1 = await mobileStore.addQuickTask('Моб 1');
    const mTask2 = await mobileStore.addQuickTask('Моб 2');
    await mobileStore.updateTaskMeta({ itemId: mTask1.id, taskKey: 'md:0', attachments: [mobileSvg] });
    await mobileStore.updateTaskMeta({ itemId: mTask2.id, taskKey: 'md:0', attachments: [{ ...mobileSvg, id: 'att-m2' }] });
    // Removing from mTask1 must NOT delete shared media file while mTask2 holds it
    await mobileStore.updateTaskMeta({ itemId: mTask1.id, taskKey: 'md:0', attachments: [] });
    expect(mobileStore.getMediaFile(mobileSvg.filename)).not.toBeNull();
    // Removing from mTask2 frees the unreferenced media file cleanly
    await mobileStore.updateTaskMeta({ itemId: mTask2.id, taskKey: 'md:0', attachments: [] });
    expect(mobileStore.getMediaFile(mobileSvg.filename)).toBeNull();

    // 48 MB guard rejects oversized payload before writing
    const fakeHuge = { byteLength: 48 * 1024 * 1024 + 1 } as unknown as Uint8Array;
    await expect(
      mobileStore.saveTaskAttachment({ fileName: 'huge.bin', mimeType: 'application/octet-stream', bytes: fakeHuge })
    ).rejects.toThrow(/48 MB/i);
  });
});
