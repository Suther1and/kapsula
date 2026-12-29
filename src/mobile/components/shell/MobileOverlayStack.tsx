import React, { Suspense, lazy, useEffect, useState, type ComponentProps } from 'react';
import type { SyncStatus } from '@shared/sync-contract';
import type {
  AppearanceConfig,
  CalendarEvent,
  FocusBoard,
  OrbitDef,
  ThemeMode,
  VaultItem,
  VaultTaskEntry,
} from '@shared/types';
import { toDateIso } from '../../lib/date-utils';
import type { MobileTabId } from '../../lib/mobile-helpers';
import type { MobileUpdateCheckResult } from '../../lib/mobile-updater';
import type { QuickCaptureTab } from '../../lib/note-draft-types';
import type { NativeAppVersion, SharedIntentPayload } from '../../native/bridge';
import type { MobileAiConfig } from '../../storage/mobile-store';
import type { MobileSyncEngine } from '../../sync/mobile-sync-engine';
import { MobileSearchOverlay } from '../MobileSearchOverlay';
import { QuickCaptureSheet } from '../QuickCaptureSheet';

const MobileImageLightbox = lazy(() =>
  import('../MobileImageLightbox').then((m) => ({ default: m.MobileImageLightbox }))
);
const MobileWelcomeSheet = lazy(() =>
  import('../MobileWelcomeSheet').then((m) => ({ default: m.MobileWelcomeSheet }))
);
const SettingsCloudSheet = lazy(() =>
  import('../SettingsCloudSheet').then((m) => ({ default: m.SettingsCloudSheet }))
);
const ShareTargetSheet = lazy(() =>
  import('../ShareTargetSheet').then((m) => ({ default: m.ShareTargetSheet }))
);

function useMountOnce(active: boolean): boolean {
  const [mounted, setMounted] = useState(active);
  useEffect(() => {
    if (active && !mounted) {
      setMounted(true);
    }
  }, [active, mounted]);
  return active || mounted;
}

type WelcomeProps = ComponentProps<typeof MobileWelcomeSheet>;
type CaptureProps = ComponentProps<typeof QuickCaptureSheet>;
type ShareProps = ComponentProps<typeof ShareTargetSheet>;
type SettingsProps = ComponentProps<typeof SettingsCloudSheet>;

export interface MobileOverlayStackProps {
  isExpanded: boolean;
  keyboardOpen: boolean;
  hingeRightOffsetPx: number;
  isCloudConnected: boolean;
  items: VaultItem[];
  trashedItems: VaultItem[];
  archivedItems: VaultItem[];
  orbits: OrbitDef[];
  boards: FocusBoard[];
  events: CalendarEvent[];
  tasks: VaultTaskEntry[];
  searchOpen: boolean;
  searchQuery: string;
  welcomeOpen: boolean;
  captureOpen: boolean;
  captureTab: QuickCaptureTab;
  currentShare: SharedIntentPayload | null;
  settingsOpen: boolean;
  settingsInitialSection: SettingsProps['initialSection'];
  lightboxImage: { src: string; caption?: string } | null;
  theme: ThemeMode;
  appearance: AppearanceConfig;
  biometricEnabled: boolean;
  hasMasterPin: boolean;
  vaultLocked: boolean;
  autoLockMinutes: number;
  wipeSeconds: number;
  aiConfig: MobileAiConfig;
  syncStatus: SyncStatus;
  syncEngine: MobileSyncEngine;
  appVersion: NativeAppVersion;
  updateInfo: MobileUpdateCheckResult | null;
  updateChecking: boolean;
  updateDownloadPercent: number | null;
  updateInstalling: boolean;
  onSearchQueryChange: (value: string) => void;
  onCloseSearch: () => void;
  onSelectTab: (tab: MobileTabId) => void;
  onSelectFeedItem: (itemId: string | null) => void;
  onSelectNote: (noteId: string | null) => void;
  onSelectTask: (taskId: string | null) => void;
  onSelectDateIso: (dateIso: string) => void;
  onSelectSecret: (secretId: string | null) => void;
  onToggleTask: (task: VaultTaskEntry) => Promise<void>;
  onUnlockVault: () => Promise<{
    ok: boolean;
    needsPinFallback?: boolean;
    error?: string;
  }>;
  onCompleteWelcome: WelcomeProps['onComplete'];
  onOpenWelcomeCloud: WelcomeProps['onOpenCloud'];
  onSkipWelcome: WelcomeProps['onSkip'];
  onCloseCapture: CaptureProps['onClose'];
  onCreateOrbitQuick: CaptureProps['onCreateOrbit'];
  onCreateBoardQuick: CaptureProps['onCreateBoard'];
  onSaveCaptureText: CaptureProps['onSaveText'];
  onSaveCaptureMedia: CaptureProps['onSaveMedia'];
  onOpenVaultAdd: CaptureProps['onOpenVaultAdd'];
  onCloseShare: ShareProps['onClose'];
  onConfirmShare: ShareProps['onConfirmSave'];
  onCloseSettings: SettingsProps['onClose'];
  onChangeTheme: SettingsProps['onChangeTheme'];
  onChangeAppearance: SettingsProps['onChangeAppearance'];
  onCheckUpdates: SettingsProps['onCheckUpdates'];
  onInstallUpdate: SettingsProps['onInstallUpdate'];
  onCopyDiagnostics: SettingsProps['onCopyDiagnostics'];
  onChangeBiometric: SettingsProps['onChangeBiometric'];
  onSetMasterPin: SettingsProps['onSetMasterPin'];
  onRemoveMasterPin: SettingsProps['onRemoveMasterPin'];
  onChangeAutoLockMinutes: SettingsProps['onChangeAutoLockMinutes'];
  onChangeWipeSeconds: SettingsProps['onChangeWipeSeconds'];
  onSaveAiConfig: SettingsProps['onSaveAiConfig'];
  onCreateOrbit: SettingsProps['onCreateOrbit'];
  onUpdateOrbit: SettingsProps['onUpdateOrbit'];
  onDeleteOrbit: SettingsProps['onDeleteOrbit'];
  onCreateBoard: SettingsProps['onCreateBoard'];
  onUpdateBoard: SettingsProps['onUpdateBoard'];
  onDeleteBoard: SettingsProps['onDeleteBoard'];
  onRestoreTrashedItem: SettingsProps['onRestoreTrashedItem'];
  onPurgeTrashedItem: SettingsProps['onPurgeTrashedItem'];
  onEmptyTrash: SettingsProps['onEmptyTrash'];
  onUnarchiveItem: SettingsProps['onUnarchiveItem'];
  onSensitiveOverlayChange: SettingsProps['onSensitiveOverlayChange'];
  onCloseLightbox: () => void;
}

export const MobileOverlayStack: React.FC<MobileOverlayStackProps> = ({
  isExpanded,
  keyboardOpen,
  hingeRightOffsetPx,
  isCloudConnected,
  items,
  trashedItems,
  archivedItems,
  orbits,
  boards,
  events,
  tasks,
  searchOpen,
  searchQuery,
  welcomeOpen,
  captureOpen,
  captureTab,
  currentShare,
  settingsOpen,
  settingsInitialSection,
  lightboxImage,
  theme,
  appearance,
  biometricEnabled,
  hasMasterPin,
  vaultLocked,
  autoLockMinutes,
  wipeSeconds,
  aiConfig,
  syncStatus,
  syncEngine,
  appVersion,
  updateInfo,
  updateChecking,
  updateDownloadPercent,
  updateInstalling,
  onSearchQueryChange,
  onCloseSearch,
  onSelectTab,
  onSelectFeedItem,
  onSelectNote,
  onSelectTask,
  onSelectDateIso,
  onSelectSecret,
  onToggleTask,
  onUnlockVault,
  onCompleteWelcome,
  onOpenWelcomeCloud,
  onSkipWelcome,
  onCloseCapture,
  onCreateOrbitQuick,
  onCreateBoardQuick,
  onSaveCaptureText,
  onSaveCaptureMedia,
  onOpenVaultAdd,
  onCloseShare,
  onConfirmShare,
  onCloseSettings,
  onChangeTheme,
  onChangeAppearance,
  onCheckUpdates,
  onInstallUpdate,
  onCopyDiagnostics,
  onChangeBiometric,
  onSetMasterPin,
  onRemoveMasterPin,
  onChangeAutoLockMinutes,
  onChangeWipeSeconds,
  onSaveAiConfig,
  onCreateOrbit,
  onUpdateOrbit,
  onDeleteOrbit,
  onCreateBoard,
  onUpdateBoard,
  onDeleteBoard,
  onRestoreTrashedItem,
  onPurgeTrashedItem,
  onEmptyTrash,
  onUnarchiveItem,
  onSensitiveOverlayChange,
  onCloseLightbox,
}) => {
  const mountWelcome = useMountOnce(welcomeOpen);
  const mountShare = useMountOnce(Boolean(currentShare));
  const mountSettings = useMountOnce(settingsOpen);
  const mountLightbox = useMountOnce(Boolean(lightboxImage));

  return (
    <>
      {/* ==================== FULL-HEIGHT GLOBAL SEARCH OVERLAY ==================== */}
      {/* Keep mounted so AnimatePresence enter/exit springs play immediately on first open & close. */}
      <MobileSearchOverlay
        open={searchOpen}
        query={searchQuery}
        items={items}
        tasks={tasks}
        events={events}
        orbits={orbits}
        vaultLocked={vaultLocked}
        onChangeQuery={onSearchQueryChange}
        onClose={onCloseSearch}
        onOpenItem={(item) => {
          onCloseSearch();
          if (item.dna === 'note') {
            onSelectNote(item.id);
            onSelectTab('notes');
          } else {
            onSelectFeedItem(item.id);
            onSelectTab('feed');
          }
        }}
        onOpenTask={(task) => {
          onCloseSearch();
          onSelectTask(task.id);
          onSelectTab('tasks');
        }}
        onToggleTask={(task) => void onToggleTask(task).catch(() => {})}
        onOpenEvent={(ev) => {
          onCloseSearch();
          onSelectDateIso(toDateIso(new Date(ev.startAt)));
          onSelectTab('calendar');
        }}
        onOpenSecret={(sec) => {
          onCloseSearch();
          onSelectSecret(sec.id);
          onSelectTab('vault');
        }}
        onUnlockVault={async () => {
          const res = await onUnlockVault();
          if (!res.ok && res.needsPinFallback) {
            onCloseSearch();
            onSelectTab('vault');
          }
          return res.ok;
        }}
      />

      {/* ==================== SHEETS, LIGHTBOX & SYSTEM OVERLAYS ==================== */}
      {mountWelcome ? (
        <Suspense fallback={null}>
          <MobileWelcomeSheet
            open={welcomeOpen}
            isExpanded={isExpanded}
            hingeRightOffsetPx={hingeRightOffsetPx}
            theme={theme}
            onChangeTheme={onChangeTheme}
            onComplete={onCompleteWelcome}
            onOpenCloud={onOpenWelcomeCloud}
            onSkip={onSkipWelcome}
          />
        </Suspense>
      ) : null}

      {/* Keep the primary drawer closed but mounted so its very first open
          starts at the grip, without a lazy Suspense delay or a snapped frame. */}
      <QuickCaptureSheet
        open={captureOpen}
        initialTab={captureTab}
        isExpanded={isExpanded}
        hingeRightOffsetPx={hingeRightOffsetPx}
        orbits={orbits}
        boards={boards}
        onClose={onCloseCapture}
        onCreateOrbit={onCreateOrbitQuick}
        onCreateBoard={onCreateBoardQuick}
        onSaveText={onSaveCaptureText}
        onSaveMedia={onSaveCaptureMedia}
        onOpenVaultAdd={onOpenVaultAdd}
      />

      {mountShare ? (
        <Suspense fallback={null}>
          <ShareTargetSheet
            share={currentShare}
            isExpanded={isExpanded}
            hingeRightOffsetPx={hingeRightOffsetPx}
            isCloudConnected={isCloudConnected}
            orbits={orbits}
            boards={boards}
            onClose={onCloseShare}
            onCreateOrbit={onCreateOrbitQuick}
            onCreateBoard={onCreateBoardQuick}
            onConfirmSave={onConfirmShare}
          />
        </Suspense>
      ) : null}

      {mountSettings ? (
        <Suspense fallback={null}>
          <SettingsCloudSheet
            open={settingsOpen}
            initialSection={settingsInitialSection}
            isExpanded={isExpanded}
            keyboardOpen={keyboardOpen}
            hingeRightOffsetPx={hingeRightOffsetPx}
            theme={theme}
            appearance={appearance}
            biometricEnabled={biometricEnabled}
            hasMasterPin={hasMasterPin}
            vaultLocked={vaultLocked}
            autoLockMinutes={autoLockMinutes}
            wipeSeconds={wipeSeconds}
            aiConfig={aiConfig}
            syncStatus={syncStatus}
            syncEngine={syncEngine}
            appVersion={appVersion}
            updateInfo={updateInfo}
            updateChecking={updateChecking}
            updateDownloadPercent={updateDownloadPercent}
            updateInstalling={updateInstalling}
            orbits={orbits}
            boards={boards}
            trashedItems={trashedItems}
            archivedItems={archivedItems}
            onClose={onCloseSettings}
            onChangeTheme={onChangeTheme}
            onChangeAppearance={onChangeAppearance}
            onCheckUpdates={onCheckUpdates}
            onInstallUpdate={onInstallUpdate}
            onCopyDiagnostics={onCopyDiagnostics}
            onChangeBiometric={onChangeBiometric}
            onSetMasterPin={onSetMasterPin}
            onRemoveMasterPin={onRemoveMasterPin}
            onChangeAutoLockMinutes={onChangeAutoLockMinutes}
            onChangeWipeSeconds={onChangeWipeSeconds}
            onSaveAiConfig={onSaveAiConfig}
            onCreateOrbit={onCreateOrbit}
            onUpdateOrbit={onUpdateOrbit}
            onDeleteOrbit={onDeleteOrbit}
            onCreateBoard={onCreateBoard}
            onUpdateBoard={onUpdateBoard}
            onDeleteBoard={onDeleteBoard}
            onRestoreTrashedItem={onRestoreTrashedItem}
            onPurgeTrashedItem={onPurgeTrashedItem}
            onEmptyTrash={onEmptyTrash}
            onUnarchiveItem={onUnarchiveItem}
            onSensitiveOverlayChange={onSensitiveOverlayChange}
          />
        </Suspense>
      ) : null}

      {mountLightbox ? (
        <Suspense fallback={null}>
          <MobileImageLightbox
            src={lightboxImage?.src ?? null}
            caption={lightboxImage?.caption}
            onClose={onCloseLightbox}
          />
        </Suspense>
      ) : null}
    </>
  );
};
