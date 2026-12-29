import React, { Suspense, lazy, type ComponentProps, type MutableRefObject } from 'react';
import type {
  CalendarEvent,
  FocusBoard,
  OrbitDef,
  TaskBoardColumn,
  VaultItem,
  VaultTaskEntry,
} from '@shared/types';
import type { MobileTabId } from '../../lib/mobile-helpers';
import type { NoteDraftBuffer } from '../../lib/note-draft-types';
import { motion } from 'motion/react';
import { KapsulaEmblem } from '@renderer/components/ui/KapsulaEmblem';
import { SLIDE_SONA } from '../motion-primitives';
import { FeedView } from '../FeedView';

const CalendarView = lazy(() =>
  import('../CalendarView').then((m) => ({ default: m.CalendarView }))
);
const NotesView = lazy(() =>
  import('../NotesView').then((m) => ({ default: m.NotesView }))
);
const TasksView = lazy(() =>
  import('../TasksView').then((m) => ({ default: m.TasksView }))
);
const VaultView = lazy(() =>
  import('../VaultView').then((m) => ({ default: m.VaultView }))
);

type FeedViewProps = ComponentProps<typeof FeedView>;
type NotesViewProps = ComponentProps<typeof NotesView>;
type TasksViewProps = ComponentProps<typeof TasksView>;
type CalendarViewProps = ComponentProps<typeof CalendarView>;
type VaultViewProps = ComponentProps<typeof VaultView>;

export interface MobileTabContentProps {
  activeTab: MobileTabId;
  feedMode: FeedViewProps['feedMode'];
  onFeedModeChange: FeedViewProps['onFeedModeChange'];
  items: VaultItem[];
  orbits: OrbitDef[];
  boards: FocusBoard[];
  events: CalendarEvent[];
  tasks: VaultTaskEntry[];
  taskColumns: TaskBoardColumn[];
  isExpanded: boolean;
  isWide: boolean;
  hingeListWidthPx: number | null;
  hingeRightOffsetPx: number;
  searchQuery: string;
  selectedOrbitId: string | null;
  selectedBoardId: string | null;
  selectedFeedItemId: string | null;
  activeNoteId: string | null;
  noteDrafts: Record<string, NoteDraftBuffer>;
  selectedTaskId: string | null;
  selectedDateIso: string;
  selectedSecretId: string | null;
  vaultLocked: boolean;
  biometricEnabled: boolean;
  hasMasterPin: boolean;
  pinLockoutRemainingSec: number;
  wipeSeconds: number;
  vaultCreateSignal: number;
  flushEditorRef: MutableRefObject<(() => Promise<void>) | null>;
  ensureMediaUrl: FeedViewProps['ensureMediaUrl'];
  onSelectTab: (tab: MobileTabId) => void;
  onSelectOrbit: (orbitId: string | null) => void;
  onSelectBoard: (boardId: string | null) => void;
  onSelectFeedItem: (itemId: string | null) => void;
  onSelectNote: (noteId: string | null) => void;
  onSelectTask: (taskId: string | null) => void;
  onSelectDateIso: (dateIso: string) => void;
  onSelectSecret: (secretId: string | null) => void;
  onOpenImage: FeedViewProps['onOpenImage'];
  onCreateOrbit: FeedViewProps['onCreateOrbit'];
  onCreateBoard: FeedViewProps['onCreateBoard'];
  onUpdateItem: FeedViewProps['onUpdateItem'];
  onToggleMarkdownTask: FeedViewProps['onToggleMarkdownTask'];
  onDeleteFeedItem: FeedViewProps['onDeleteItem'];
  onBulkDeleteItems: FeedViewProps['onBulkDeleteItems'];
  onTranscribeVoice: FeedViewProps['onTranscribeVoice'];
  onExtractTasks: FeedViewProps['onExtractTasks'];
  onRefreshLinkPreview: FeedViewProps['onRefreshLinkPreview'];
  onQuickCapture: FeedViewProps['onQuickCapture'];
  onMaterializeDraft: NotesViewProps['onMaterializeDraft'];
  onDraftChange: NotesViewProps['onDraftChange'];
  onDraftSaved: NotesViewProps['onDraftSaved'];
  onSaveNote: NotesViewProps['onSaveNote'];
  onInsertInlinePhoto: NotesViewProps['onInsertInlinePhoto'];
  onAttachPhoto: NotesViewProps['onAttachPhoto'];
  listRevisions: NotesViewProps['listRevisions'];
  onRevertRevision: NotesViewProps['onRevertRevision'];
  onPolishNote: NotesViewProps['onPolishNote'];
  onOpenExternalItem: NotesViewProps['onOpenExternalItem'];
  onDeleteNote: NotesViewProps['onDeleteNote'];
  onToggleTask: TasksViewProps['onToggleTask'];
  onAddQuickTask: TasksViewProps['onAddQuickTask'];
  onEditTaskText: TasksViewProps['onEditTaskText'];
  onDeleteTask: TasksViewProps['onDeleteTask'];
  onMoveTaskOnBoard: TasksViewProps['onMoveTaskOnBoard'];
  onUpdateTaskMeta: TasksViewProps['onUpdateTaskMeta'];
  onSaveColumns: TasksViewProps['onSaveColumns'];
  onSaveEvent: CalendarViewProps['onSaveEvent'];
  onDeleteEvent: CalendarViewProps['onDeleteEvent'];
  onUnlockVault: VaultViewProps['onUnlockVault'];
  onUnlockWithPin: VaultViewProps['onUnlockWithPin'];
  onOpenSecuritySettings: VaultViewProps['onOpenSecuritySettings'];
  onLockVault: VaultViewProps['onLockVault'];
  onRevealSecret: VaultViewProps['onRevealSecret'];
  onCopySecretField: VaultViewProps['onCopySecretField'];
  onUpsertSecret: VaultViewProps['onUpsertSecret'];
  onDeleteSecret: VaultViewProps['onDeleteSecret'];
}

export const MobileTabContent: React.FC<MobileTabContentProps> = ({
  activeTab,
  feedMode,
  onFeedModeChange,
  items,
  orbits,
  boards,
  events,
  tasks,
  taskColumns,
  isExpanded,
  isWide,
  hingeListWidthPx,
  hingeRightOffsetPx,
  searchQuery,
  selectedOrbitId,
  selectedBoardId,
  selectedFeedItemId,
  activeNoteId,
  noteDrafts,
  selectedTaskId,
  selectedDateIso,
  selectedSecretId,
  vaultLocked,
  biometricEnabled,
  hasMasterPin,
  pinLockoutRemainingSec,
  wipeSeconds,
  vaultCreateSignal,
  flushEditorRef,
  ensureMediaUrl,
  onSelectTab,
  onSelectOrbit,
  onSelectBoard,
  onSelectFeedItem,
  onSelectNote,
  onSelectTask,
  onSelectDateIso,
  onSelectSecret,
  onOpenImage,
  onCreateOrbit,
  onCreateBoard,
  onUpdateItem,
  onToggleMarkdownTask,
  onDeleteFeedItem,
  onBulkDeleteItems,
  onTranscribeVoice,
  onExtractTasks,
  onRefreshLinkPreview,
  onQuickCapture,
  onMaterializeDraft,
  onDraftChange,
  onDraftSaved,
  onSaveNote,
  onInsertInlinePhoto,
  onAttachPhoto,
  listRevisions,
  onRevertRevision,
  onPolishNote,
  onOpenExternalItem,
  onDeleteNote,
  onToggleTask,
  onAddQuickTask,
  onEditTaskText,
  onDeleteTask,
  onMoveTaskOnBoard,
  onUpdateTaskMeta,
  onSaveColumns,
  onSaveEvent,
  onDeleteEvent,
  onUnlockVault,
  onUnlockWithPin,
  onOpenSecuritySettings,
  onLockVault,
  onRevealSecret,
  onCopySecretField,
  onUpsertSecret,
  onDeleteSecret,
}) => {
  return (
    <main className="flex-1 min-h-0 relative overflow-hidden">
      <Suspense fallback={<div className="grid h-full place-items-center"><KapsulaEmblem size={32} /></div>}>
        <motion.div
          key={activeTab}
          className="h-full min-h-0"
          initial={{ opacity: 0.65, y: 7 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SLIDE_SONA}
        >
          {activeTab === 'feed' ? (
            <FeedView
              feedMode={feedMode}
              onFeedModeChange={onFeedModeChange}
              items={items}
              orbits={orbits}
              boards={boards}
              isExpanded={isExpanded}
              hingeListWidthPx={hingeListWidthPx}
              hingeRightOffsetPx={hingeRightOffsetPx}
              searchQuery={searchQuery}
              selectedOrbitId={selectedOrbitId}
              selectedBoardId={selectedBoardId}
              selectedItemId={selectedFeedItemId}
              onSelectOrbit={onSelectOrbit}
              onSelectBoard={onSelectBoard}
              onSelectItem={onSelectFeedItem}
              onOpenInNotes={(id) => {
                onSelectNote(id);
                onSelectFeedItem(null);
                onSelectTab('notes');
              }}
              onOpenImage={onOpenImage}
              onCreateOrbit={onCreateOrbit}
              onCreateBoard={onCreateBoard}
              onUpdateItem={onUpdateItem}
              onToggleMarkdownTask={onToggleMarkdownTask}
              onDeleteItem={onDeleteFeedItem}
              onBulkDeleteItems={onBulkDeleteItems}
              onTranscribeVoice={onTranscribeVoice}
              onExtractTasks={onExtractTasks}
              onRefreshLinkPreview={onRefreshLinkPreview}
              onQuickCapture={onQuickCapture}
              ensureMediaUrl={ensureMediaUrl}
            />
          ) : activeTab === 'notes' ? (
            <NotesView
              items={items}
              orbits={orbits}
              boards={boards}
              isExpanded={isExpanded}
              hingeListWidthPx={hingeListWidthPx}
              hingeRightOffsetPx={hingeRightOffsetPx}
              searchQuery={searchQuery}
              selectedOrbitId={selectedOrbitId}
              activeNoteId={activeNoteId}
              noteDrafts={noteDrafts}
              ensureMediaUrl={ensureMediaUrl}
              flushEditorRef={flushEditorRef}
              onSelectOrbit={onSelectOrbit}
              onSelectNote={onSelectNote}
              onOpenImage={onOpenImage}
              onCreateOrbit={onCreateOrbit}
              onCreateBoard={onCreateBoard}
              onMaterializeDraft={onMaterializeDraft}
              onDraftChange={onDraftChange}
              onDraftSaved={onDraftSaved}
              onSaveNote={onSaveNote}
              onInsertInlinePhoto={onInsertInlinePhoto}
              onAttachPhoto={onAttachPhoto}
              listRevisions={listRevisions}
              onRevertRevision={onRevertRevision}
              onTranscribeVoice={onTranscribeVoice}
              onExtractTasks={onExtractTasks}
              onPolishNote={onPolishNote}
              onOpenExternalItem={onOpenExternalItem}
              onDeleteNote={onDeleteNote}
            />
          ) : activeTab === 'tasks' ? (
            <TasksView
              tasks={tasks}
              items={items}
              orbits={orbits}
              columns={taskColumns}
              isExpanded={isExpanded}
              hingeRightOffsetPx={hingeRightOffsetPx}
              searchQuery={searchQuery}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
              onToggleTask={onToggleTask}
              onAddQuickTask={onAddQuickTask}
              onEditTaskText={onEditTaskText}
              onDeleteTask={onDeleteTask}
              onMoveTaskOnBoard={onMoveTaskOnBoard}
              onUpdateTaskMeta={onUpdateTaskMeta}
              onSaveColumns={onSaveColumns}
              onOpenNote={(itemId) => {
                onSelectNote(itemId);
                onSelectTab('notes');
              }}
              onCreateOrbit={onCreateOrbit}
            />
          ) : activeTab === 'calendar' ? (
            <CalendarView
              events={events}
              tasks={tasks}
              isExpanded={isExpanded}
              isWide={isWide}
              hingeRightOffsetPx={hingeRightOffsetPx}
              searchQuery={searchQuery}
              selectedDateIso={selectedDateIso}
              onSelectDateIso={onSelectDateIso}
              onSaveEvent={onSaveEvent}
              onDeleteEvent={onDeleteEvent}
              onToggleTask={onToggleTask}
            />
          ) : activeTab === 'vault' ? (
            <VaultView
              items={items}
              orbits={orbits}
              isExpanded={isExpanded}
              hingeRightOffsetPx={hingeRightOffsetPx}
              searchQuery={searchQuery}
              vaultLocked={vaultLocked}
              biometricEnabled={biometricEnabled}
              hasMasterPin={hasMasterPin}
              pinLockoutRemainingSec={pinLockoutRemainingSec}
              wipeSeconds={wipeSeconds}
              selectedSecretId={selectedSecretId}
              openCreateSignal={vaultCreateSignal}
              onSelectSecret={onSelectSecret}
              onUnlockVault={onUnlockVault}
              onUnlockWithPin={onUnlockWithPin}
              onOpenSecuritySettings={onOpenSecuritySettings}
              onLockVault={onLockVault}
              onRevealSecret={onRevealSecret}
              onCopySecretField={onCopySecretField}
              onUpsertSecret={onUpsertSecret}
              onDeleteSecret={onDeleteSecret}
              onCreateOrbit={onCreateOrbit}
            />
          ) : null}
        </motion.div>
      </Suspense>
    </main>
  );
};
