import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Switch } from '@base-ui/react/switch';
import { LayoutGroup, motion } from 'motion/react';
import {
  Archive,
  ArrowCircleUp,
  ArrowCounterClockwise,
  ArrowsClockwise,
  Check,
  CheckCircle,
  ClipboardText,
  CloudCheck,
  CloudSlash,
  Copy,
  Cpu,
  Desktop,
  DeviceMobile,
  Fingerprint,
  FolderSimple,
  Globe,
  Key,
  Laptop,
  LockKey,
  MinusCircle,
  Moon,
  Palette,
  PencilSimple,
  Plus,
  Rows,
  ShieldCheck,
  SignOut,
  Sun,
  Swatches,
  Timer,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  ACCENT_PRESETS,
  DARK_BG_PRESETS,
  DEFAULT_APPEARANCE_CONFIG,
  hexToHsl,
  hslToHex,
  LIGHT_BG_PRESETS,
  normalizeHex,
} from '@shared/color-engine';
import { SECTION_COLOR_PALETTE } from '@shared/constants';
import type { SyncStatus } from '@shared/sync-contract';
import type {
  AiProvider,
  AppearanceConfig,
  FocusBoard,
  OrbitDef,
  ThemeMode,
  VaultItem,
} from '@shared/types';
import type { AppLocale } from '@shared/i18n/core';
import {
  fetchMobileCloudAiQuota,
  type MobileCloudAiQuota,
} from '../lib/mobile-ai';
import { formatSyncTimeLabel } from '../lib/mobile-helpers';
import { tm, useMobileI18n } from '../lib/mobile-i18n';
import { isSelfUpdateAllowed, type MobileUpdateCheckResult } from '../lib/mobile-updater';
import { mobileBridge, type NativeAppVersion } from '../native/bridge';
import type { MobileAiConfig } from '../storage/mobile-store';
import type { MobileSyncEngine } from '../sync/mobile-sync-engine';
import { QUICK_SONA, SPRING_SONA } from './motion-primitives';
import { BottomSheet } from './BottomSheet';

const GoogleBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4 shrink-0' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

interface SettingsCloudSheetProps {
  open: boolean;
  initialSection?: 'cloud' | 'appearance' | 'structure';
  isExpanded: boolean;
  keyboardOpen?: boolean;
  hingeRightOffsetPx?: number;
  theme: ThemeMode;
  appearance: AppearanceConfig;
  biometricEnabled: boolean;
  hasMasterPin: boolean;
  vaultLocked?: boolean;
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
  orbits: OrbitDef[];
  boards: FocusBoard[];
  trashedItems: VaultItem[];
  archivedItems: VaultItem[];
  onClose: () => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeAppearance: (patch: Partial<AppearanceConfig>) => void;
  onChangeBiometric: (enabled: boolean) => void;
  onSetMasterPin: (pin: string, currentPin?: string) => Promise<void>;
  onRemoveMasterPin: (currentPin?: string) => Promise<void>;
  onChangeAutoLockMinutes: (minutes: number) => void;
  onChangeWipeSeconds: (sec: number) => void;
  onSaveAiConfig: (patch: {
    provider?: AiProvider;
    googleKey?: string | null;
    openrouterKey?: string | null;
  }) => Promise<void>;
  onCheckUpdates: () => Promise<void>;
  onInstallUpdate: () => Promise<void>;
  onCopyDiagnostics: () => Promise<void>;
  onCreateOrbit: (name: string, color: string) => Promise<void>;
  onUpdateOrbit: (id: string, patch: { name?: string; color?: string }) => Promise<void>;
  onDeleteOrbit: (id: string) => Promise<void>;
  onCreateBoard: (name: string, color: string) => Promise<void>;
  onUpdateBoard: (id: string, patch: { name?: string; color?: string }) => Promise<void>;
  onDeleteBoard: (id: string) => Promise<void>;
  onRestoreTrashedItem: (id: string) => Promise<void>;
  onPurgeTrashedItem: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<number>;
  onUnarchiveItem: (id: string) => Promise<void>;
  onSensitiveOverlayChange?: (visible: boolean) => void;
}

const AUTO_LOCK_VALUES = [1, 5, 15, 30, 0] as const;

function evaluatePassphraseStrength(
  pass: string,
  locale: AppLocale
): {
  score: number;
  label: string;
  color: string;
} {
  const clean = pass.trim();
  if (!clean) return { score: 0, label: '', color: 'var(--ink-3)' };
  let score = 0;
  if (clean.length >= 10) score += 1;
  if (clean.length >= 14) score += 1;
  if (/\p{Lu}/u.test(clean) && /\p{Ll}/u.test(clean)) score += 1;
  if (/\d/.test(clean) || /[^\p{L}\p{N}\s]/u.test(clean)) score += 1;
  if (clean.length < 10) {
    return {
      score: 1,
      label: tm('settings.passMoreChars', { count: 10 - clean.length }, locale),
      color: 'var(--k-danger)',
    };
  }
  if (score <= 2) {
    return { score: 2, label: tm('settings.passStrengthNormal', undefined, locale), color: 'var(--k-amber)' };
  }
  if (score === 3) {
    return { score: 3, label: tm('settings.passStrengthGood', undefined, locale), color: 'var(--k-emerald)' };
  }
  return { score: 4, label: tm('settings.passStrengthStrong', undefined, locale), color: 'var(--k-emerald)' };
}

export const SettingsCloudSheet: React.FC<SettingsCloudSheetProps> = ({
  open,
  initialSection = 'cloud',
  isExpanded,
  keyboardOpen = false,
  hingeRightOffsetPx = 0,
  theme,
  appearance,
  biometricEnabled,
  hasMasterPin,
  vaultLocked = false,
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
  orbits,
  boards,
  trashedItems,
  archivedItems,
  onClose,
  onChangeTheme,
  onChangeAppearance,
  onChangeBiometric,
  onSetMasterPin,
  onRemoveMasterPin,
  onChangeAutoLockMinutes,
  onChangeWipeSeconds,
  onSaveAiConfig,
  onCheckUpdates,
  onInstallUpdate,
  onCopyDiagnostics,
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
}) => {
  const {
    locale,
    setLocale,
    localeOptions,
    t,
    plural,
    formatRelativeDate,
    formatUsd,
    getDnaLabel,
    getAccentLabel,
    getBgLabel,
  } = useMobileI18n();
  const [section, setSection] = useState<'cloud' | 'appearance' | 'structure'>(initialSection);

  useEffect(() => {
    if (open && initialSection) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  // Auth / E2EE forms
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState(syncStatus.email || '');
  const [password, setPassword] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [passphraseConfirm, setPassphraseConfirm] = useState('');
  const [unlockMode, setUnlockMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newPassAfterRecovery, setNewPassAfterRecovery] = useState('');
  const [shownRecoveryKey, setShownRecoveryKey] = useState<string | null>(null);
  const [showChangePass, setShowChangePass] = useState(false);
  const [curPassphrase, setCurPassphrase] = useState('');
  const [nextPassphrase, setNextPassphrase] = useState('');
  const [showCustomServer, setShowCustomServer] = useState(false);
  const [customUrl, setCustomUrl] = useState(
    syncStatus.hasCustomServer ? syncStatus.supabaseUrl : ''
  );
  const [customKey, setCustomKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmCloudAction, setConfirmCloudAction] = useState<null | 'signout' | 'delete'>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [cloudAiQuota, setCloudAiQuota] = useState<MobileCloudAiQuota | null>(null);
  const [cloudAiQuotaLoading, setCloudAiQuotaLoading] = useState(false);

  // Custom color editor state
  const [hexDraft, setHexDraft] = useState(appearance.accentHex || '#E86A33');
  const [showBgSliders, setShowBgSliders] = useState(appearance.bgPreset === 'custom');

  useEffect(() => {
    if (appearance.accentMode === 'preset') {
      const preset = ACCENT_PRESETS.find((p) => p.id === appearance.accentPreset);
      const swatch = theme === 'light' ? preset?.swatchLight : preset?.swatchDark;
      if (swatch) {
        setHexDraft(swatch.toUpperCase());
        return;
      }
    }
    if (appearance.accentHex) {
      setHexDraft(appearance.accentHex.toUpperCase());
    }
  }, [appearance.accentMode, appearance.accentPreset, appearance.accentHex, theme]);

  // Master PIN form state
  const [pinEditorOpen, setPinEditorOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  // AI provider setup state
  const [aiProviderDraft, setAiProviderDraft] = useState<AiProvider>(aiConfig.provider);
  const [aiKeyDraft, setAiKeyDraft] = useState('');
  const [aiSaving, setAiSaving] = useState(false);

  useEffect(() => {
    setAiProviderDraft(aiConfig.provider);
  }, [aiConfig.provider]);

  const isCloudAccountSignedIn =
    syncStatus.state !== 'signed_out' && syncStatus.state !== 'awaiting_email_confirm';

  useEffect(() => {
    if (!open || section !== 'appearance' || !isCloudAccountSignedIn) return;
    let cancelled = false;
    setCloudAiQuotaLoading(true);
    void fetchMobileCloudAiQuota(syncEngine)
      .then((quota) => {
        if (!cancelled) setCloudAiQuota(quota);
      })
      .finally(() => {
        if (!cancelled) setCloudAiQuotaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, section, isCloudAccountSignedIn, syncEngine]);

  useEffect(() => {
    if (!open) {
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinEditorOpen(false);
      setShownRecoveryKey(null);
    }
  }, [open]);

  // Trash & Archive state
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null);
  const [archiveBusyId, setArchiveBusyId] = useState<string | null>(null);

  const emailTouchedRef = useRef(false);

  useEffect(() => {
    if (syncStatus.email && !emailTouchedRef.current) {
      setEmail(syncStatus.email);
    }
  }, [syncStatus.email]);

  useEffect(() => {
    onSensitiveOverlayChange?.(open && Boolean(shownRecoveryKey));
    return () => {
      onSensitiveOverlayChange?.(false);
    };
  }, [open, shownRecoveryKey, onSensitiveOverlayChange]);

  // Orbits / Boards forms & inline editing
  const [newOrbitName, setNewOrbitName] = useState('');
  const [newOrbitColor, setNewOrbitColor] = useState(SECTION_COLOR_PALETTE[0]!);
  const [editingOrbitId, setEditingOrbitId] = useState<string | null>(null);
  const [editOrbitName, setEditOrbitName] = useState('');
  const [editOrbitColor, setEditOrbitColor] = useState(SECTION_COLOR_PALETTE[0]!);

  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardColor, setNewBoardColor] = useState(SECTION_COLOR_PALETTE[4]!);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [editBoardName, setEditBoardName] = useState('');
  const [editBoardColor, setEditBoardColor] = useState(SECTION_COLOR_PALETTE[4]!);

  const setupStrength = useMemo(
    () => evaluatePassphraseStrength(passphrase, locale),
    [passphrase, locale]
  );
  const changeStrength = useMemo(
    () => evaluatePassphraseStrength(nextPassphrase, locale),
    [nextPassphrase, locale]
  );

  const currentAccentHue = useMemo(() => {
    if (appearance.accentMode === 'custom') {
      return Math.round(hexToHsl(appearance.accentHex || '#E86A33').h);
    }
    const preset = ACCENT_PRESETS.find((p) => p.id === appearance.accentPreset);
    return Math.round(hexToHsl(preset?.swatchDark || '#E86A33').h);
  }, [appearance.accentMode, appearance.accentHex, appearance.accentPreset]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res =
        authMode === 'signin'
          ? await syncEngine.signIn(email, password)
          : await syncEngine.signUp(email, password);
      if (!res.ok) {
        toast.error(res.error || t('settings.signInError'));
      } else if (res.needsEmailConfirmation) {
        toast.info(t('settings.confirmEmailInfo'));
      } else {
        setPassword('');
        toast.success(t('settings.signInSuccess'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    mobileBridge.haptic('light');
    setGoogleBusy(true);
    try {
      const res = await syncEngine.signInWithGoogle();
      if (!res.ok) {
        toast.error(res.error || t('settings.googleError'));
      } else {
        toast.info(t('settings.googlePickAccount'));
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSetupPassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passphrase.trim().length < 10) {
      toast.error(t('settings.passMinLenErr'));
      return;
    }
    if (passphrase !== passphraseConfirm) {
      toast.error(t('settings.passMismatchErr'));
      return;
    }
    setBusy(true);
    try {
      const res = await syncEngine.setupPassphrase(passphrase);
      if (!res.ok) {
        toast.error(res.error || t('settings.setupE2eeErr'));
      } else {
        setPassphrase('');
        setPassphraseConfirm('');
        if (res.recoveryKey) {
          setShownRecoveryKey(res.recoveryKey);
        }
        toast.success(t('settings.setupE2eeSuccess'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      unlockMode === 'recovery' &&
      newPassAfterRecovery.trim().length > 0 &&
      newPassAfterRecovery.trim().length < 10
    ) {
      toast.error(t('settings.newPassMinLenErr'));
      return;
    }
    setBusy(true);
    try {
      const res =
        unlockMode === 'passphrase'
          ? await syncEngine.unlockWithPassphrase(passphrase)
          : await syncEngine.unlockWithRecoveryKey(
              recoveryInput,
              newPassAfterRecovery.trim() || undefined
            );
      if (!res.ok) {
        toast.error(res.error || t('settings.unlockErr'));
      } else {
        setPassphrase('');
        setRecoveryInput('');
        setNewPassAfterRecovery('');
        toast.success(t('settings.unlockSuccess'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleManualSync = async () => {
    setBusy(true);
    try {
      const res = await syncEngine.syncNow();
      if (res.ok) {
        toast.success(t('settings.syncDone', { pulled: res.pulled ?? 0, pushed: res.pushed ?? 0 }));
      } else if (res.error) {
        toast.error(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFullReconcile = async () => {
    setReconciling(true);
    try {
      const res = await syncEngine.reconcileFull();
      if (res.ok) {
        mobileBridge.haptic('success');
        toast.success(
          t('settings.reconcileDone', { pulled: res.pulled ?? 0, pushed: res.pushed ?? 0 })
        );
      } else if (res.error) {
        toast.error(res.error);
      }
    } finally {
      setReconciling(false);
    }
  };

  const handleCopyRecovery = async () => {
    if (!shownRecoveryKey) return;
    await mobileBridge.copySensitive(shownRecoveryKey, 60, true);
    toast.success(t('settings.recoveryCopied'));
  };

  const handleSaveMasterPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasMasterPin && !currentPin.trim()) {
      mobileBridge.haptic('error');
      toast.error(t('settings.enterCurrentPin'));
      return;
    }
    const clean = newPin.trim();
    if (clean.length < 4) {
      toast.error(t('settings.pinMinLen'));
      return;
    }
    if (clean !== confirmPin.trim()) {
      toast.error(t('settings.pinMismatch'));
      return;
    }
    setPinSaving(true);
    try {
      await onSetMasterPin(clean, hasMasterPin ? currentPin.trim() : undefined);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinEditorOpen(false);
      mobileBridge.haptic('success');
      toast.success(hasMasterPin ? t('settings.pinUpdated') : t('settings.pinSet'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('settings.pinSaveErr'));
    } finally {
      setPinSaving(false);
    }
  };

  const handleRemoveMasterPinClick = async () => {
    if (hasMasterPin && !currentPin.trim()) {
      mobileBridge.haptic('error');
      toast.error(t('settings.enterPinToRemove'));
      return;
    }
    setPinSaving(true);
    try {
      await onRemoveMasterPin(hasMasterPin ? currentPin.trim() : undefined);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinEditorOpen(false);
      mobileBridge.haptic('success');
      toast(t('settings.pinRemoved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('settings.pinRemoveErr'));
    } finally {
      setPinSaving(false);
    }
  };

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiSaving(true);
    try {
      const cleanKey = aiKeyDraft.trim();
      await onSaveAiConfig({
        provider: aiProviderDraft,
        ...(aiProviderDraft === 'google_ai_studio' && cleanKey ? { googleKey: cleanKey } : {}),
        ...(aiProviderDraft === 'openrouter' && cleanKey ? { openrouterKey: cleanKey } : {}),
      });
      setAiKeyDraft('');
      mobileBridge.haptic('success');
      toast.success(
        aiProviderDraft === 'local'
          ? isCloudAccountSignedIn
            ? t('settings.aiBuiltinEnabled')
            : t('settings.aiSaved')
          : t('settings.aiSaved')
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('settings.aiSaveErr'));
    } finally {
      setAiSaving(false);
    }
  };

  const deviceIcon = (platform: string) => {
    if (platform === 'android' || platform === 'ios') return DeviceMobile;
    if (platform === 'darwin') return Laptop;
    return Desktop;
  };

  const paletteSwatches = SECTION_COLOR_PALETTE.slice(0, 16);
  const bgPresets = theme === 'dark' ? DARK_BG_PRESETS : LIGHT_BG_PRESETS;
  const activeBgPreset = appearance.bgPreset;
  const activeBgHue = appearance.bgHue;
  const activeBgTint = appearance.bgTint;
  const activeBgLightness = appearance.bgLightness;
  const currentProviderHasKey =
    aiProviderDraft === 'google_ai_studio'
      ? aiConfig.hasGoogleKey
      : aiProviderDraft === 'openrouter'
        ? aiConfig.hasOpenRouterKey
        : false;
  const anyAiKeySaved = aiConfig.hasGoogleKey || aiConfig.hasOpenRouterKey;

  const cloudFooter =
    section === 'cloud' &&
    (syncStatus.state === 'signed_out' || syncStatus.state === 'awaiting_email_confirm') ? (
      <div className="px-4 pt-1 pb-4">
        <button
          type="submit"
          form="k-cloud-auth-form"
          data-testid="cloud-auth-submit"
          disabled={busy}
          className="k-cta-primary w-full h-12 text-[15px] font-bold"
        >
          {busy
            ? t('settings.connecting')
            : authMode === 'signin'
              ? t('settings.signInCloudBtn')
              : t('settings.signUpCloudBtn')}
        </button>
      </div>
    ) : section === 'cloud' && syncStatus.state === 'needs_passphrase_setup' ? (
      <div className="px-4 pt-1 pb-4">
        <button
          type="submit"
          form="k-cloud-setup-form"
          data-testid="cloud-setup-submit"
          disabled={busy}
          className="k-cta-primary w-full h-12 text-[15px] font-bold"
        >
          {busy ? t('settings.creatingKey') : t('settings.enableE2eeBtn')}
        </button>
      </div>
    ) : section === 'cloud' && syncStatus.state === 'needs_passphrase_unlock' ? (
      <div className="px-4 pt-1 pb-4">
        <button
          type="submit"
          form="k-cloud-unlock-form"
          data-testid="cloud-unlock-submit"
          disabled={busy}
          className="k-cta-primary w-full h-12 text-[15px] font-bold"
        >
          {busy ? t('settings.verifyingKey') : t('settings.decryptAndSyncBtn')}
        </button>
      </div>
    ) : undefined;

  return (
    <BottomSheet
      open={open}
      title={t('settings.title')}
      subtitle={
        syncStatus.email
          ? `${syncStatus.email} · ${syncStatus.deviceName}`
          : syncStatus.deviceName
      }
      isExpanded={isExpanded}
      hingeRightOffsetPx={hingeRightOffsetPx}
      maxWidthClass="max-w-xl"
      onClose={onClose}
      footer={cloudFooter}
    >
      <div
        data-testid="settings-cloud-sheet"
        className={keyboardOpen ? 'px-4 pt-2 pb-5 space-y-2.5' : 'px-4 pt-2 pb-10 space-y-4'}
      >
        {/* Carved Sona Section Switcher */}
        <LayoutGroup id="k-mobile-settings-tabs">
          <div className="k-well grid grid-cols-3 gap-1 p-1 rounded-[16px]">
            {(
              [
                { id: 'cloud', label: t('settings.tabCloud') },
                { id: 'appearance', label: t('settings.tabAppearance') },
                {
                  id: 'structure',
                  label:
                    trashedItems.length > 0
                      ? t('settings.tabSectionsCount', { count: trashedItems.length })
                      : t('settings.tabSections'),
                },
              ] as const
            ).map((tabItem) => {
              const active = section === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  data-testid={`settings-tab-${tabItem.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    mobileBridge.haptic('light');
                    setSection(tabItem.id);
                  }}
                  className={`relative min-h-[44px] ${keyboardOpen ? 'py-1.5' : 'py-2'} px-2 rounded-[12px] text-[13px] font-semibold transition-colors ${
                    active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="k-settings-section-pill"
                      style={{ borderRadius: 12 }}
                      transition={SPRING_SONA}
                      className="pointer-events-none absolute inset-0 k-raised-tab"
                    />
                  ) : null}
                  <span className="relative z-10 truncate block">{tabItem.label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        {/* ==================== CLOUD SYNC TAB ==================== */}
        {section === 'cloud' ? (
          <motion.div
            key="settings-cloud"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={QUICK_SONA}
            className={keyboardOpen ? 'space-y-2.5' : 'space-y-3.5'}
          >
            {shownRecoveryKey ? (
              <div className="rounded-[18px] p-4 bg-[color-mix(in_srgb,var(--accent)_13%,transparent)] space-y-3">
                <div className="flex items-center gap-2 text-[14.5px] font-bold text-[var(--ink)]">
                  <Key weight="duotone" className="w-5 h-5 text-[var(--accent)]" />
                  {t('settings.saveRecoveryTitle')}
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                  {t('settings.saveRecoveryHint')}
                </p>
                <div className="k-well k-mono text-[13.5px] p-3.5 rounded-[14px] break-all text-[var(--ink)] k-selectable">
                  {shownRecoveryKey}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyRecovery()}
                    className="k-pill-raised flex-1 h-11 rounded-[14px] text-[13.5px] font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-4 h-4" />
                    {t('settings.copyKeyBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShownRecoveryKey(null)}
                    className="k-tap px-4 h-11 rounded-[14px] bg-[color-mix(in_srgb,var(--well)_72%,transparent)] text-[13.5px] font-semibold text-[var(--ink-2)]"
                  >
                    {t('settings.savedKeyBtn')}
                  </button>
                </div>
              </div>
            ) : null}

            {syncStatus.state === 'signed_out' ||
            syncStatus.state === 'awaiting_email_confirm' ? (
              <form
                id="k-cloud-auth-form"
                onSubmit={(e) => void handleAuthSubmit(e)}
                className={keyboardOpen ? 'pt-1 space-y-2.5' : 'pt-1 space-y-3'}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[15.5px] font-bold text-[var(--ink)] truncate">
                    {t('settings.cloudTitle')}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setAuthMode((prev) => (prev === 'signin' ? 'signup' : 'signin'));
                    }}
                    className="k-tap px-2 min-h-[40px] rounded-[10px] text-[13px] font-semibold text-[var(--accent)] shrink-0"
                  >
                    {authMode === 'signin' ? t('settings.authSignUp') : t('settings.authSignIn')}
                  </button>
                </div>

                {!keyboardOpen ? (
                  <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                    {t('settings.cloudHint')}
                  </p>
                ) : null}

                {syncStatus.state === 'awaiting_email_confirm' ? (
                  <div className="rounded-[14px] p-3 bg-[var(--k-amber-soft)] text-[12.5px] text-[var(--k-amber)]">
                    {t('settings.emailSentHint')}
                  </div>
                ) : null}

                <button
                  type="button"
                  data-testid="cloud-google-signin-btn"
                  disabled={busy || googleBusy}
                  onClick={() => void handleGoogleSignIn()}
                  className="k-pill-raised w-full h-11 px-4 rounded-[14px] text-[14px] font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-2.5 disabled:opacity-50"
                >
                  <GoogleBrandIcon className="w-4.5 h-4.5 shrink-0" />
                  <span>{googleBusy ? t('settings.openingGoogle') : t('settings.signInGoogle')}</span>
                </button>

                <div className="flex items-center gap-2.5 text-[12px] text-[var(--ink-3)]">
                  <span className="h-px flex-1 bg-[var(--line)]" />
                  <span>{t('settings.orByEmail')}</span>
                  <span className="h-px flex-1 bg-[var(--line)]" />
                </div>

                <input
                  type="email"
                  required
                  data-testid="cloud-email-input"
                  value={email}
                  onChange={(e) => {
                    emailTouchedRef.current = true;
                    setEmail(e.target.value);
                  }}
                  placeholder={t('settings.emailPlaceholder')}
                  className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                <input
                  type="password"
                  required
                  data-testid="cloud-password-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('settings.passwordPlaceholder')}
                  className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />

                {syncStatus.error ? (
                  <div className="text-[13px] text-[var(--k-danger)]">{syncStatus.error}</div>
                ) : null}
              </form>
            ) : null}

            {syncStatus.state === 'needs_passphrase_setup' ? (
              <form
                id="k-cloud-setup-form"
                onSubmit={(e) => void handleSetupPassphrase(e)}
                className={`k-settings-section rounded-[18px] ${
                  keyboardOpen ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[15px] font-semibold text-[var(--ink)] truncate">
                    {t('settings.passphraseTitle')}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmCloudAction((prev) => (prev === 'signout' ? null : 'signout'))
                    }
                    className="k-tap min-h-[44px] px-2 text-[13px] text-[var(--ink-3)] hover:text-[var(--k-danger)] font-medium shrink-0 disabled:opacity-50"
                  >
                    {t('settings.signOutBtn')}
                  </button>
                </div>
                {!keyboardOpen ? (
                  <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                    {t('settings.passphraseHint')}
                  </p>
                ) : null}
                <input
                  type="password"
                  required
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder={t('settings.passphrasePlaceholder')}
                  className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                {passphrase.trim().length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className="h-1.5 rounded-full transition-colors"
                          style={{
                            background:
                              setupStrength.score >= step
                                ? setupStrength.color
                                : 'color-mix(in srgb, var(--ink) 12%, transparent)',
                          }}
                        />
                      ))}
                    </div>
                    <div
                      className="text-[12px] font-medium text-right"
                      style={{ color: setupStrength.color }}
                    >
                      {setupStrength.label}
                    </div>
                  </div>
                ) : null}
                <input
                  type="password"
                  required
                  value={passphraseConfirm}
                  onChange={(e) => setPassphraseConfirm(e.target.value)}
                  placeholder={t('settings.passphraseRepeatPlaceholder')}
                  className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
              </form>
            ) : null}

            {syncStatus.state === 'needs_passphrase_unlock' ? (
              <form
                id="k-cloud-unlock-form"
                onSubmit={(e) => void handleUnlock(e)}
                className={`k-settings-section rounded-[18px] ${
                  keyboardOpen ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[15px] font-semibold text-[var(--ink)] truncate">
                    {t('settings.decryptTitle')}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setUnlockMode(unlockMode === 'passphrase' ? 'recovery' : 'passphrase')
                      }
                      className="k-tap min-h-[44px] px-2 text-[12.5px] text-[var(--accent)] font-semibold"
                    >
                      {unlockMode === 'passphrase'
                        ? t('settings.byRecoveryKey')
                        : t('settings.byPassphrase')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmCloudAction((prev) => (prev === 'signout' ? null : 'signout'))
                      }
                      className="k-tap min-h-[44px] px-2 text-[12.5px] text-[var(--ink-3)] hover:text-[var(--k-danger)] font-medium disabled:opacity-50"
                    >
                      {t('settings.signOutBtn')}
                    </button>
                  </div>
                </div>

                {unlockMode === 'passphrase' ? (
                  <input
                    type="password"
                    required
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={t('settings.desktopPassphrasePlaceholder')}
                    className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                  />
                ) : (
                  <>
                    <input
                      type="text"
                      required
                      value={recoveryInput}
                      onChange={(e) => setRecoveryInput(e.target.value)}
                      placeholder="KAPS-XXXX-XXXX-…"
                      className="k-well w-full h-12 px-4 rounded-[14px] outline-none k-mono text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                    />
                    <input
                      type="password"
                      value={newPassAfterRecovery}
                      onChange={(e) => setNewPassAfterRecovery(e.target.value)}
                      placeholder={t('settings.newOptionalPassPlaceholder')}
                      className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                    />
                  </>
                )}

                {syncStatus.error ? (
                  <div className="text-[13px] text-[var(--k-danger)]">{syncStatus.error}</div>
                ) : null}
              </form>
            ) : null}

            {syncStatus.state === 'synced' ||
            syncStatus.state === 'syncing' ||
            syncStatus.state === 'offline' ||
            syncStatus.state === 'error' ? (
              <div className="space-y-3.5">
                <div className="k-settings-section rounded-[18px] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      {syncStatus.state === 'offline' || syncStatus.state === 'error' ? (
                        <CloudSlash
                          weight="duotone"
                          className="w-6 h-6 text-[var(--k-amber)] shrink-0"
                        />
                      ) : (
                        <CloudCheck
                          weight="duotone"
                          className="w-6 h-6 text-[var(--k-emerald)] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold text-[var(--ink)] truncate">
                          {syncStatus.state === 'syncing'
                            ? t('settings.statusSyncing')
                            : syncStatus.state === 'offline'
                              ? t('settings.statusOffline')
                              : syncStatus.state === 'error'
                                ? t('settings.statusError')
                                : t('settings.statusActive')}
                        </div>
                        <div className="text-[12.5px] text-[var(--ink-3)] truncate k-tabular">
                          {t('settings.syncQueueSummary', {
                            time: formatSyncTimeLabel(syncStatus.lastSyncAt, locale),
                            count: syncStatus.pendingCount,
                          })}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || reconciling || syncStatus.state === 'syncing'}
                      onClick={() => void handleManualSync()}
                      className="k-cta-primary inline-flex items-center gap-1.5 px-4 h-11 text-[13.5px] font-bold shrink-0"
                    >
                      <ArrowsClockwise
                        className={`w-4 h-4 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`}
                      />
                      {t('settings.refresh')}
                    </button>
                  </div>

                  {syncStatus.lastReconcileAt ? (
                    <div className="text-[12px] text-[var(--ink-3)] k-tabular">
                      {t('settings.reconcileStamp', {
                        time: formatSyncTimeLabel(syncStatus.lastReconcileAt, locale),
                      })}
                    </div>
                  ) : null}

                  {(syncStatus.failedDirtyCount ?? 0) > 0 ? (
                    <div className="flex items-center gap-2 rounded-[14px] p-3 bg-[var(--k-amber-soft)] text-[12.5px] text-[var(--k-amber)]">
                      <WarningCircle className="w-4 h-4 shrink-0" />
                      <span>
                        {t('settings.failedDirtyHint', { count: syncStatus.failedDirtyCount ?? 0 })}
                      </span>
                    </div>
                  ) : null}

                  {syncStatus.error ? (
                    <div className="rounded-[14px] p-3 bg-[var(--k-danger-soft)] text-[12.5px] text-[var(--k-danger)]">
                      {syncStatus.error}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    data-testid="cloud-reconcile-full-btn"
                    disabled={busy || reconciling || syncStatus.state === 'syncing'}
                    onClick={() => void handleFullReconcile()}
                    className="k-pill-raised w-full h-11 rounded-[14px] text-[13.5px] font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <ArrowsClockwise
                      className={`w-4 h-4 text-[var(--accent)] ${reconciling ? 'animate-spin' : ''}`}
                    />
                    {reconciling ? t('settings.reconciling') : t('settings.reconcileBtn')}
                  </button>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await syncEngine.regenerateRecoveryKey();
                          if (res.ok && res.recoveryKey) {
                            setShownRecoveryKey(res.recoveryKey);
                          } else if (res.error) {
                            toast.error(res.error);
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="k-tap px-3 min-h-[44px] rounded-[13px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] text-[13px] font-medium text-[var(--ink)]"
                    >
                      {t('settings.newRecoveryBtn')}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowChangePass((v) => !v)}
                      className="k-tap px-3 min-h-[44px] rounded-[13px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] text-[13px] font-medium text-[var(--ink)]"
                    >
                      {t('settings.changePassBtn')}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmCloudAction((prev) => (prev === 'signout' ? null : 'signout'))
                      }
                      className="k-tap inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-[13px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] text-[13px] font-medium text-[var(--k-danger)] disabled:opacity-50"
                    >
                      <SignOut className="w-4 h-4" />
                      {t('settings.signOutBtn')}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmCloudAction((prev) => (prev === 'delete' ? null : 'delete'))
                      }
                      className="k-tap inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-[13px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] text-[13px] font-medium text-[var(--ink-3)] hover:text-[var(--k-danger)] disabled:opacity-50"
                    >
                      <Trash className="w-4 h-4" />
                      {t('settings.deleteAccountBtn')}
                    </button>
                  </div>

                  {showChangePass ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (nextPassphrase.trim().length < 10) {
                          toast.error(t('settings.newPassMinLenErr'));
                          return;
                        }
                        setBusy(true);
                        try {
                          const res = await syncEngine.changePassphrase(
                            curPassphrase,
                            nextPassphrase
                          );
                          if (res.ok) {
                            setCurPassphrase('');
                            setNextPassphrase('');
                            setShowChangePass(false);
                            toast.success(t('settings.passUpdatedToast'));
                          } else {
                            toast.error(res.error || t('settings.passChangeErr'));
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="pt-2.5 space-y-2.5"
                    >
                      <input
                        type="password"
                        required
                        value={curPassphrase}
                        onChange={(e) => setCurPassphrase(e.target.value)}
                        placeholder={t('settings.currentPassPlaceholder')}
                        className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                      />
                      <input
                        type="password"
                        required
                        value={nextPassphrase}
                        onChange={(e) => setNextPassphrase(e.target.value)}
                        placeholder={t('settings.newPassPlaceholder')}
                        className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                      />
                      {nextPassphrase.trim().length > 0 ? (
                        <div
                          className="text-[12px] font-medium text-right"
                          style={{ color: changeStrength.color }}
                        >
                          {changeStrength.label}
                        </div>
                      ) : null}
                      <button
                        type="submit"
                        disabled={busy}
                        className="k-pill-raised w-full h-11 rounded-[14px] text-[13.5px] font-semibold text-[var(--ink)] disabled:opacity-50"
                      >
                        {t('settings.saveNewPassBtn')}
                      </button>
                    </form>
                  ) : null}
                </div>

                {syncStatus.devices.length > 0 ? (
                  <div className="k-settings-section rounded-[18px] p-4 space-y-2">
                    <div className="text-[13px] font-semibold text-[var(--ink-2)]">
                      {t('settings.devicesHeading', { count: syncStatus.devices.length })}
                    </div>
                    {syncStatus.devices.map((dev) => {
                      const DevIcon = deviceIcon(dev.platform);
                      return (
                        <div
                          key={dev.deviceId}
                          className="flex items-center justify-between gap-2.5 py-2 text-[14px]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <DevIcon className="w-4.5 h-4.5 text-[var(--accent)] shrink-0" />
                            <span className="text-[var(--ink)] truncate">{dev.deviceName}</span>
                            {dev.isCurrent ? (
                              <span className="px-2 py-0.5 rounded-[8px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[11.5px] font-semibold text-[var(--accent)] shrink-0">
                                {t('settings.thisDevice')}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            {syncStatus.userId && confirmCloudAction === 'signout' ? (
              <div className="rounded-[18px] p-4 bg-[var(--k-amber-soft)] space-y-3">
                <div className="flex items-start gap-2.5">
                  <WarningCircle className="w-5 h-5 text-[var(--k-amber)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--ink)]">
                      {t('settings.signOutConfirmTitle')}
                    </div>
                    <p className="text-[12.5px] text-[var(--ink-2)] mt-0.5 leading-relaxed">
                      {t('settings.signOutConfirmDesc')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmCloudAction(null)}
                    className="k-tap min-h-[44px] px-4 rounded-[13px] bg-[var(--k-bg-surface-1)] text-[13.5px] font-medium text-[var(--ink-2)] disabled:opacity-50"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await syncEngine.signOut();
                        setConfirmCloudAction(null);
                        toast(t('settings.signedOutToast'));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="k-tap min-h-[44px] px-4 rounded-[13px] bg-[var(--k-danger)] text-white text-[13.5px] font-semibold disabled:opacity-50"
                  >
                    {t('settings.signOutConfirmBtn')}
                  </button>
                </div>
              </div>
            ) : null}

            {syncStatus.userId && confirmCloudAction === 'delete' ? (
              <div className="rounded-[18px] p-4 bg-[var(--k-danger-soft)] space-y-3">
                <div className="flex items-start gap-2.5">
                  <WarningCircle className="w-5 h-5 text-[var(--k-danger)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--ink)]">
                      {t('settings.deleteAccountConfirmTitle')}
                    </div>
                    <p className="text-[12.5px] text-[var(--ink-2)] mt-0.5 leading-relaxed">
                      {t('settings.deleteAccountConfirmDesc')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmCloudAction(null)}
                    className="k-tap min-h-[44px] px-4 rounded-[13px] bg-[var(--k-bg-surface-1)] text-[13.5px] font-medium text-[var(--ink-2)] disabled:opacity-50"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await syncEngine.deleteAccount();
                        if (res.ok) {
                          setConfirmCloudAction(null);
                          toast.success(t('settings.deleteAccountDone'));
                        } else {
                          toast.error(res.error || t('settings.deleteAccountErr'));
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="k-tap min-h-[44px] px-4 rounded-[13px] bg-[var(--k-danger)] text-white text-[13.5px] font-semibold disabled:opacity-50"
                  >
                    {t('settings.deleteAccountConfirmBtn')}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="k-settings-section rounded-[18px] p-4">
              <button
                type="button"
                onClick={() => setShowCustomServer((v) => !v)}
                className="k-tap w-full min-h-[44px] flex items-center justify-between gap-2 text-left text-[13.5px] font-medium text-[var(--ink-2)]"
              >
                <span className="truncate">{t('settings.customServerTitle')}</span>
                <span className="text-[12px] text-[var(--ink-3)] whitespace-nowrap shrink-0">
                  {syncStatus.hasCustomServer ? t('settings.customBadge') : t('settings.defaultBadge')}
                </span>
              </button>

              {showCustomServer ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await syncEngine.configureServer({
                        supabaseUrl: customUrl,
                        supabasePublishableKey: customKey,
                      });
                      setCustomKey('');
                      toast.success(
                        customUrl.trim()
                          ? t('settings.customServerConnected')
                          : t('settings.defaultServerRestored')
                      );
                    } catch (err) {
                      toast.error(
                        err instanceof Error ? err.message : t('settings.invalidServerErr')
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="mt-2.5 space-y-2.5"
                >
                  <input
                    type="url"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder={t('settings.serverUrlPlaceholder')}
                    className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                  />
                  <input
                    type="password"
                    value={customKey}
                    onChange={(e) => setCustomKey(e.target.value)}
                    placeholder={t('settings.serverKeyPlaceholder')}
                    className="k-well w-full h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="k-pill-raised w-full h-11 rounded-[14px] text-[13.5px] font-semibold text-[var(--ink)] disabled:opacity-50"
                  >
                    {t('settings.applyServerBtn')}
                  </button>
                </form>
              ) : null}
            </div>

            {!(keyboardOpen && !isCloudAccountSignedIn) ? (
              <>
                {/* App Updates Card */}
                <div
                  data-testid="settings-updates-card"
                  className="k-settings-section rounded-[18px] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ArrowCircleUp
                        weight="duotone"
                        className="w-4.5 h-4.5 text-[var(--accent)] shrink-0"
                      />
                      <span className="text-[14px] font-semibold text-[var(--ink)] truncate">
                        {t('settings.appUpdatesTitle')}
                      </span>
                    </div>
                    <span className="k-well px-2.5 py-1 rounded-[9px] text-[11.5px] font-medium text-[var(--ink-3)] k-mono k-tabular shrink-0">
                      v{appVersion.versionName}
                    </span>
                  </div>

                  {!isSelfUpdateAllowed(appVersion) ? (
                    <div className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                      {t('settings.playUpdatesHint')}
                    </div>
                  ) : (
                    <>
                      <div className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                        {updateInfo?.status === 'update_available' && updateInfo.latestVersion ? (
                          <span className="text-[var(--accent)] font-medium">
                            {t('settings.updateAvailableLabel', { version: updateInfo.latestVersion })}
                          </span>
                        ) : updateInfo?.status === 'up_to_date' ? (
                          <span>{t('settings.upToDateLabel')}</span>
                        ) : updateInfo?.status === 'error' && updateInfo.error ? (
                          <span className="text-[var(--k-amber)]">{updateInfo.error}</span>
                        ) : (
                          <span>{t('settings.updatesHint')}</span>
                        )}
                      </div>

                      {updateInstalling && updateDownloadPercent !== null ? (
                        <div className="space-y-1.5">
                          <div className="k-well h-2 w-full rounded-full overflow-hidden">
                            <div
                              className="w-full h-full rounded-full bg-[var(--accent)] will-change-transform"
                              style={{
                                transform: `scaleX(${Math.max(0.04, Math.min(1, updateDownloadPercent / 100))})`,
                                transformOrigin: 'left',
                                transition: 'transform 160ms linear',
                              }}
                            />
                          </div>
                          <div className="text-[12px] text-[var(--ink-3)] text-right k-tabular">
                            {t('settings.downloadingPct', { pct: updateDownloadPercent })}
                          </div>
                        </div>
                      ) : null}

                      <div className="flex items-center gap-2">
                        {updateInfo?.status === 'update_available' && updateInfo.apkUrl ? (
                          <>
                            <button
                              type="button"
                              data-testid="settings-install-update-btn"
                              disabled={updateInstalling}
                              onClick={() => void onInstallUpdate()}
                              className="k-pill-raised flex-1 h-11 rounded-[14px] text-[13.5px] font-semibold text-[var(--ink)] disabled:opacity-50"
                            >
                              {updateInstalling
                                ? t('settings.downloadingShort')
                                : updateInfo.sha256
                                  ? t('settings.installUpdateBtn')
                                  : t('settings.openReleasePageBtn')}
                            </button>
                            <button
                              type="button"
                              data-testid="settings-check-updates-btn"
                              disabled={updateChecking || updateInstalling}
                              onClick={() => void onCheckUpdates()}
                              aria-label={t('settings.checkUpdatesAria')}
                              className="k-m-circle disabled:opacity-50 shrink-0"
                            >
                              <ArrowsClockwise
                                className={`w-4 h-4 ${updateChecking ? 'animate-spin' : ''}`}
                              />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            data-testid="settings-check-updates-btn"
                            disabled={updateChecking || updateInstalling}
                            onClick={() => void onCheckUpdates()}
                            className="k-pill-raised w-full h-11 rounded-[14px] text-[13.5px] font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                          >
                            <ArrowsClockwise
                              className={`w-4 h-4 text-[var(--accent)] ${updateChecking ? 'animate-spin' : ''}`}
                            />
                            {updateChecking ? t('settings.checkingUpdates') : t('settings.checkUpdatesBtn')}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Safe Redacted Diagnostics */}
                <div className="k-settings-section rounded-[18px] p-4 space-y-2.5">
                  <button
                    type="button"
                    data-testid="settings-copy-diagnostics-btn"
                    onClick={() => void onCopyDiagnostics()}
                    className="k-tap w-full h-11 rounded-[14px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] text-[13.5px] font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-2"
                  >
                    <ClipboardText className="w-4.5 h-4.5 text-[var(--accent)]" />
                    {t('settings.copyDiagnosticsBtn')}
                  </button>
                  <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                    {t('settings.diagnosticsHint')}
                  </p>
                </div>
              </>
            ) : null}
          </motion.div>
        ) : null}

        {/* ==================== APPEARANCE, VAULT & AI TAB ==================== */}
        {section === 'appearance' ? (
          <motion.div
            key="settings-appearance"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={QUICK_SONA}
            className="space-y-4"
          >
            {/* Language / Язык (flat directly on obsidian sheet — zero box matryoshka) */}
            <div
              data-testid="settings-language-selector"
              className="pt-1 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Globe weight="duotone" className="w-4.5 h-4.5 text-[var(--accent)] shrink-0" />
                <span className="text-[14px] font-semibold text-[var(--ink)] truncate">
                  {t('common.language')}
                </span>
              </div>
              <LayoutGroup id="k-settings-lang">
                <div className="k-well inline-flex items-center gap-0.5 p-1 rounded-[14px] shrink-0">
                  {localeOptions.map((opt) => {
                    const active = locale === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`settings-lang-${opt.id}`}
                        aria-pressed={active}
                        onClick={() => {
                          mobileBridge.haptic('light');
                          setLocale(opt.id);
                        }}
                        className={`relative px-3.5 min-h-[44px] rounded-[10px] text-[13px] font-semibold transition-colors ${
                          active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="k-settings-lang-pill"
                            style={{ borderRadius: 10 }}
                            transition={SPRING_SONA}
                            className="pointer-events-none absolute inset-0 k-raised-tab"
                          />
                        ) : null}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </LayoutGroup>
            </div>

            {/* Theme */}
            <div className="pt-3.5 border-t border-[var(--line)] space-y-2.5">
              <div className="text-[14px] font-semibold text-[var(--ink)]">
                {t('settings.themeHeading')}
              </div>
              <LayoutGroup id="k-settings-theme">
                <div className="k-well grid grid-cols-2 gap-1 p-1 rounded-[15px]">
                  <button
                    type="button"
                    data-testid="theme-dark-btn"
                    onClick={() => {
                      mobileBridge.haptic('light');
                      onChangeTheme('dark');
                    }}
                    className={`relative flex items-center justify-center gap-2 h-11 rounded-[11px] text-[13.5px] font-semibold transition-colors ${
                      theme === 'dark' ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                    }`}
                  >
                    {theme === 'dark' ? (
                      <motion.span
                        layoutId="k-settings-theme-pill"
                        style={{ borderRadius: 11 }}
                        transition={SPRING_SONA}
                        className="pointer-events-none absolute inset-0 k-raised-tab"
                      />
                    ) : null}
                    <Moon weight="duotone" className="relative z-10 w-4 h-4 shrink-0" />
                    <span className="relative z-10">{t('welcome.themeDark')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="theme-light-btn"
                    onClick={() => {
                      mobileBridge.haptic('light');
                      onChangeTheme('light');
                    }}
                    className={`relative flex items-center justify-center gap-2 h-11 rounded-[11px] text-[13.5px] font-semibold transition-colors ${
                      theme === 'light' ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                    }`}
                  >
                    {theme === 'light' ? (
                      <motion.span
                        layoutId="k-settings-theme-pill"
                        style={{ borderRadius: 11 }}
                        transition={SPRING_SONA}
                        className="pointer-events-none absolute inset-0 k-raised-tab"
                      />
                    ) : null}
                    <Sun weight="duotone" className="relative z-10 w-4 h-4 shrink-0" />
                    <span className="relative z-10">{t('welcome.themeLight')}</span>
                  </button>
                </div>
              </LayoutGroup>
            </div>

            {/* Accent Color: Flat Clean Presets + Custom Hue Slider + HEX Input */}
            <div className="pt-3.5 border-t border-[var(--line)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                  <Palette weight="duotone" className="w-4.5 h-4.5 text-[var(--accent)]" />
                  {t('settings.accentHeading')}
                </div>
                {appearance.accentMode === 'custom' ? (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeAppearance({
                        accentMode: 'preset',
                        accentPreset: DEFAULT_APPEARANCE_CONFIG.accentPreset,
                        accentHex: DEFAULT_APPEARANCE_CONFIG.accentHex,
                      })
                    }
                    className="k-tap min-h-[44px] px-2 text-[12.5px] text-[var(--accent)] font-semibold"
                  >
                    {t('common.reset')}
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const active =
                    appearance.accentMode === 'preset' && appearance.accentPreset === preset.id;
                  const swatch = theme === 'light' ? preset.swatchLight : preset.swatchDark;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`accent-preset-${preset.id}`}
                      aria-pressed={active}
                      onClick={() => {
                        mobileBridge.haptic('light');
                        setHexDraft(swatch.toUpperCase());
                        onChangeAppearance({
                          accentMode: 'preset',
                          accentPreset: preset.id,
                          accentHex: swatch,
                        });
                      }}
                      className={`k-tap flex items-center gap-2.5 px-3 h-11 rounded-[13px] text-left transition-colors ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_38%,transparent)] text-[var(--ink)]'
                          : 'bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] shadow-[inset_0_0_0_1px_var(--k-border-subtle)] text-[var(--ink-2)]'
                      }`}
                    >
                      <span
                        className="w-4.5 h-4.5 rounded-full shrink-0 flex items-center justify-center"
                        style={{ background: swatch }}
                      >
                        {active ? <Check weight="bold" className="w-2.5 h-2.5 text-white" /> : null}
                      </span>
                      <span className="text-[13px] font-medium whitespace-nowrap truncate">
                        {getAccentLabel(preset.id, preset.label)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 space-y-2.5">
                <div className="flex items-center justify-between text-[12px] text-[var(--ink-2)]">
                  <span>{t('settings.customHue')}</span>
                  <span className="k-mono k-tabular text-[var(--ink-3)]">{currentAccentHue}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={currentAccentHue}
                  aria-label={t('settings.accentHueAria')}
                  onChange={(e) => {
                    const hue = Number(e.target.value);
                    const hex = hslToHex(hue, 76, theme === 'dark' ? 58 : 48);
                    setHexDraft(hex.toUpperCase());
                    onChangeAppearance({ accentMode: 'custom', accentHex: hex });
                  }}
                  className="k-hue-slider w-full block"
                />
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-11 h-11 rounded-[12px] shrink-0"
                    style={{ background: 'var(--accent)' }}
                  />
                  <input
                    type="text"
                    value={hexDraft}
                    maxLength={7}
                    aria-label={t('settings.accentHexAria')}
                    onChange={(e) => {
                      const v = e.target.value;
                      setHexDraft(v);
                      const norm = normalizeHex(v);
                      if (norm) {
                        onChangeAppearance({ accentMode: 'custom', accentHex: norm });
                      }
                    }}
                    placeholder="#E86A33"
                    className="k-well flex-1 h-11 px-3.5 rounded-[12px] outline-none k-mono text-[16px] text-[var(--ink)]"
                  />
                </div>
              </div>
            </div>

            {/* Background Surface Presets (flat clean chips) & Custom Sliders */}
            <div className="k-settings-section rounded-[18px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="text-[14px] font-semibold text-[var(--ink)] whitespace-nowrap shrink-0">
                  {t('settings.bgHeading')}
                </div>
                <div className="flex items-center gap-1 shrink-0 -mr-1.5">
                  <button
                    type="button"
                    data-testid="bg-fine-tune-toggle"
                    onClick={() => setShowBgSliders((v) => !v)}
                    className="k-tap min-h-[44px] px-2.5 rounded-[10px] inline-flex items-center whitespace-nowrap text-[12.5px] text-[var(--accent)] font-semibold"
                  >
                    {showBgSliders ? t('settings.bgCollapse') : t('settings.bgExpand')}
                  </button>
                  {activeBgPreset !== (theme === 'dark' ? 'obsidian' : 'porcelain') ? (
                    <button
                      type="button"
                      data-testid="bg-preset-reset-btn"
                      onClick={() => {
                        const def = bgPresets[0]!;
                        onChangeAppearance({
                          bgPreset: def.id,
                          bgHue: def.bgHue,
                          bgTint: def.bgTint,
                          bgLightness: def.bgLightness,
                        });
                      }}
                      className="k-tap min-h-[44px] px-2 rounded-[10px] inline-flex items-center whitespace-nowrap text-[12.5px] text-[var(--ink-3)] hover:text-[var(--ink)]"
                    >
                      {t('common.reset')}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {bgPresets.map((preset) => {
                  const active = activeBgPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`bg-preset-${preset.id}`}
                      aria-pressed={active}
                      onClick={() => {
                        mobileBridge.haptic('light');
                        onChangeAppearance({
                          bgPreset: preset.id,
                          bgHue: preset.bgHue,
                          bgTint: preset.bgTint,
                          bgLightness: preset.bgLightness,
                        });
                      }}
                      className={`k-tap flex items-center justify-between gap-2 px-3 h-11 min-w-0 rounded-[13px] text-left transition-colors ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--ink)]'
                          : 'bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)] text-[var(--ink-2)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="relative w-[30px] h-[20px] rounded-[6px] shrink-0 overflow-hidden flex"
                          style={{
                            backgroundColor: preset.previewCanvas,
                            boxShadow:
                              theme === 'dark'
                                ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.2)'
                                : 'inset 0 0 0 1px rgba(15, 23, 42, 0.16)',
                          }}
                        >
                          <span
                            className="w-[46%] h-full shrink-0"
                            style={{ backgroundColor: preset.previewCanvas }}
                          />
                          <span
                            className="flex-1 h-full"
                            style={{ backgroundColor: preset.previewSurface }}
                          />
                        </span>
                        <span className="text-[12.5px] font-medium truncate">
                          {getBgLabel(theme, preset.id, preset.label)}
                        </span>
                      </span>
                      {active ? (
                        <Check weight="bold" className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {showBgSliders ? (
                <div className="pt-2 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[12px] text-[var(--ink-2)]">
                      <span>{t('settings.bgHue')}</span>
                      <span className="k-mono k-tabular text-[var(--ink-3)]">{Math.round(activeBgHue)}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={activeBgHue}
                      onChange={(e) => {
                        onChangeAppearance({ bgPreset: 'custom', bgHue: Number(e.target.value) });
                      }}
                      className="k-hue-slider w-full block"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[12px] text-[var(--ink-2)]">
                      <span>{t('settings.bgSaturation')}</span>
                      <span className="k-mono k-tabular text-[var(--ink-3)]">{Math.round(activeBgTint)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeBgTint}
                      onChange={(e) => {
                        onChangeAppearance({ bgPreset: 'custom', bgTint: Number(e.target.value) });
                      }}
                      className="k-range-slider w-full block"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[12px] text-[var(--ink-2)]">
                      <span>{t('settings.bgLightness')}</span>
                      <span className="k-mono k-tabular text-[var(--ink-3)]">
                        {Math.round(activeBgLightness)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeBgLightness}
                      onChange={(e) => {
                        onChangeAppearance({
                          bgPreset: 'custom',
                          bgLightness: Number(e.target.value),
                        });
                      }}
                      className="k-range-slider w-full block"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {/* UI Density */}
            <div className="k-settings-section rounded-[18px] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                <Rows weight="duotone" className="w-4.5 h-4.5 text-[var(--accent)]" />
                {t('settings.densityHeading')}
              </div>
              <LayoutGroup id="k-settings-density">
                <div className="k-well grid grid-cols-2 gap-1 p-1 rounded-[15px]">
                  {(
                    [
                      { id: 'comfortable', label: t('settings.densityComfortable') },
                      { id: 'compact', label: t('settings.densityCompact') },
                    ] as const
                  ).map((d) => {
                    const active = appearance.density === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-testid={`density-${d.id}-btn`}
                        onClick={() => {
                          mobileBridge.haptic('light');
                          onChangeAppearance({ density: d.id });
                        }}
                        className={`relative h-11 rounded-[11px] text-[13.5px] font-semibold transition-colors ${
                          active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="k-settings-density-pill"
                            style={{ borderRadius: 11 }}
                            transition={SPRING_SONA}
                            className="pointer-events-none absolute inset-0 k-raised-tab"
                          />
                        ) : null}
                        <span className="relative z-10">{d.label}</span>
                      </button>
                    );
                  })}
                </div>
              </LayoutGroup>
            </div>

            {/* Vault Security: Biometric + Master PIN + Idle Auto-Lock + Clipboard Wipe */}
            <div className="k-settings-section rounded-[18px] p-4 space-y-4">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                <ShieldCheck weight="duotone" className="w-5 h-5 text-[var(--k-emerald)]" />
                {t('settings.vaultSecurityHeading')}
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Fingerprint className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-[var(--ink)]">
                      {t('settings.biometricTitle')}
                    </div>
                    <div className="text-[12px] text-[var(--ink-3)]">
                      {!biometricEnabled && hasMasterPin && vaultLocked
                        ? t('settings.biometricLockedHint')
                        : t('settings.biometricAutoLockHint')}
                    </div>
                  </div>
                </div>
                <Switch.Root
                  data-testid="settings-biometric-switch"
                  checked={biometricEnabled}
                  onCheckedChange={(checked) => {
                    if (!(checked && hasMasterPin && vaultLocked)) {
                      mobileBridge.haptic('light');
                    }
                    onChangeBiometric(checked);
                  }}
                  aria-label={t('settings.biometricTitle')}
                  className={`k-switch-root${!biometricEnabled && hasMasterPin && vaultLocked ? ' opacity-60' : ''}`}
                >
                  <Switch.Thumb className="k-switch-thumb" />
                </Switch.Root>
              </div>

              {/* Master PIN Setup */}
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LockKey className="w-5 h-5 text-[var(--accent)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-[var(--ink)]">
                        {t('settings.masterPinTitle')}
                      </div>
                      <div className="text-[12px] text-[var(--ink-3)]">
                        {hasMasterPin
                          ? t('settings.masterPinActiveHint')
                          : t('settings.masterPinEmptyHint')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-master-pin-toggle"
                    onClick={() => setPinEditorOpen((v) => !v)}
                    className="k-tap px-3.5 min-h-[44px] rounded-[13px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] text-[13px] font-semibold text-[var(--ink)] shrink-0"
                  >
                    {hasMasterPin ? t('settings.changeBtn') : t('settings.setBtn')}
                  </button>
                </div>

                {pinEditorOpen ? (
                  <form
                    onSubmit={(e) => void handleSaveMasterPin(e)}
                    className="p-3.5 rounded-[16px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_62%,transparent)] space-y-2.5"
                  >
                    {hasMasterPin ? (
                      <input
                        type="password"
                        inputMode="numeric"
                        data-testid="settings-current-pin-input"
                        value={currentPin}
                        onChange={(e) => setCurrentPin(e.target.value)}
                        placeholder={t('settings.currentPinPlaceholder')}
                        className="k-well w-full h-12 px-4 rounded-[14px] outline-none k-mono text-[16px] text-[var(--ink)] placeholder:tracking-normal placeholder:text-[var(--ink-3)]"
                      />
                    ) : null}
                    <input
                      type="password"
                      inputMode="numeric"
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder={t('settings.newPinPlaceholder')}
                      className="k-well w-full h-12 px-4 rounded-[14px] outline-none k-mono text-[16px] text-[var(--ink)] placeholder:tracking-normal placeholder:text-[var(--ink-3)]"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      placeholder={t('settings.repeatPinPlaceholder')}
                      className="k-well w-full h-12 px-4 rounded-[14px] outline-none k-mono text-[16px] text-[var(--ink)] placeholder:tracking-normal placeholder:text-[var(--ink-3)]"
                    />
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="submit"
                        disabled={pinSaving}
                        className="k-pill-raised flex-1 h-11 rounded-[13px] text-[13.5px] font-semibold text-[var(--ink)] disabled:opacity-50"
                      >
                        {t('settings.savePinBtn')}
                      </button>
                      {hasMasterPin ? (
                        <button
                          type="button"
                          data-testid="settings-remove-pin-btn"
                          disabled={pinSaving}
                          onClick={() => void handleRemoveMasterPinClick()}
                          className="k-tap px-4 h-11 rounded-[13px] bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[13px] font-semibold disabled:opacity-50"
                        >
                          {t('settings.removePinBtn')}
                        </button>
                      ) : null}
                    </div>
                  </form>
                ) : null}
              </div>

              {/* Idle Auto-Lock Timeout */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5 text-[13px] text-[var(--ink-2)]">
                  <Timer className="w-4 h-4 text-[var(--accent)]" />
                  {t('settings.autoLockLabel')}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {AUTO_LOCK_VALUES.map((val) => {
                    const lockedOffBlocked =
                      val === 0 && (hasMasterPin || biometricEnabled) && vaultLocked;
                    const active = autoLockMinutes === val;
                    const optLabel =
                      val === 0 ? t('settings.autoLockOff') : t('settings.autoLockMin', { min: val });
                    return (
                      <button
                        key={val}
                        type="button"
                        data-testid={`settings-autolock-${val}`}
                        aria-pressed={active}
                        onClick={() => {
                          if (!lockedOffBlocked) {
                            mobileBridge.haptic('light');
                          }
                          onChangeAutoLockMinutes(val);
                        }}
                        className={`k-tap min-h-[44px] rounded-[12px] text-[12px] font-semibold transition-colors k-tabular ${
                          active
                            ? 'k-well text-[var(--ink)]'
                            : 'bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)] text-[var(--ink-2)]'
                        }${lockedOffBlocked ? ' opacity-60' : ''}`}
                      >
                        {optLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clipboard Auto-Wipe */}
              <div className="space-y-2 pt-1">
                <div className="text-[13px] text-[var(--ink-2)]">
                  {t('settings.clipboardWipeLabel')}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[15, 30, 60].map((sec) => {
                    const active = wipeSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          mobileBridge.haptic('light');
                          onChangeWipeSeconds(sec);
                        }}
                        className={`k-tap min-h-[44px] rounded-[13px] text-[13.5px] font-semibold transition-colors k-tabular ${
                          active
                            ? 'k-well text-[var(--ink)]'
                            : 'bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)] text-[var(--ink-2)]'
                        }`}
                      >
                        {t('common.secondsShort', { count: sec })}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* AI Provider & Key (matching Desktop Sona Settings: Cpu icon + honest MinusCircle status) */}
            <form
              onSubmit={(e) => void handleSaveAi(e)}
              className="k-settings-section rounded-[18px] p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                  <Cpu weight="duotone" className="w-5 h-5 text-[var(--accent)]" />
                  {t('settings.aiHeading')}
                </div>
                {currentProviderHasKey && aiProviderDraft !== 'local' ? (
                  <span className="px-2.5 py-0.5 rounded-[8px] bg-[var(--k-emerald-soft)] text-[11.5px] font-semibold text-[var(--k-emerald)] shrink-0">
                    {t('settings.aiKeySavedBadge')}
                  </span>
                ) : null}
              </div>

              {/* Built-in Kapsula Cloud AI Status & Quota Bar */}
              <div
                data-testid="settings-cloud-ai-status"
                className="rounded-[15px] p-3.5 bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[var(--ink)]">
                    {anyAiKeySaved ? t('settings.aiCustomActiveTitle') : t('settings.aiBuiltinTitle')}
                  </span>
                  {anyAiKeySaved ? (
                    <span className="px-2 py-0.5 rounded-[8px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[11.5px] font-semibold text-[var(--accent)] shrink-0">
                      {t('settings.aiPersonalBadge')}
                    </span>
                  ) : isCloudAccountSignedIn ? (
                    <span
                      className={`px-2 py-0.5 rounded-[8px] text-[11.5px] font-semibold shrink-0 ${
                        cloudAiQuota &&
                        (cloudAiQuota.blocked ||
                          cloudAiQuota.globalExhausted ||
                          cloudAiQuota.remainingUsd <= 0)
                          ? 'bg-[var(--k-danger-soft)] text-[var(--k-danger)]'
                          : 'bg-[var(--k-emerald-soft)] text-[var(--k-emerald)]'
                      }`}
                    >
                      {cloudAiQuota &&
                      (cloudAiQuota.blocked ||
                        cloudAiQuota.globalExhausted ||
                        cloudAiQuota.remainingUsd <= 0)
                        ? t('settings.aiQuotaExhausted')
                        : t('settings.aiActiveBadge')}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-[8px] bg-[var(--well)] text-[11.5px] font-medium text-[var(--ink-3)] shrink-0">
                      {t('settings.aiSignInNeededBadge')}
                    </span>
                  )}
                </div>

                {anyAiKeySaved ? (
                  <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                    {t('settings.aiPersonalActiveHint')}
                  </p>
                ) : isCloudAccountSignedIn ? (
                  (() => {
                    const spent = cloudAiQuota?.spentUsd ?? 0;
                    const limit = cloudAiQuota?.limitUsd ?? 1;
                    const ratio = Math.max(0, Math.min(1, limit > 0 ? spent / limit : 0));
                    const barColor =
                      ratio >= 1 || cloudAiQuota?.blocked || cloudAiQuota?.globalExhausted
                        ? 'var(--k-danger)'
                        : ratio >= 0.8
                          ? 'var(--k-amber)'
                          : 'var(--accent)';
                    return (
                      <div className="space-y-1.5">
                        <div className="k-well h-2 w-full rounded-full overflow-hidden">
                          <div
                            className="w-full h-full rounded-full will-change-transform"
                            style={{
                              transform: `scaleX(${ratio})`,
                              transformOrigin: 'left',
                              background: barColor,
                              transition: 'transform 220ms cubic-bezier(0.23, 1, 0.32, 1)',
                            }}
                          />
                        </div>
                        <div className="text-[12px] text-[var(--ink-2)] k-tabular">
                          {cloudAiQuotaLoading && !cloudAiQuota
                            ? t('settings.aiQuotaLoading')
                            : t('settings.aiQuotaUsage', {
                                spent: formatUsd(spent),
                                limit: formatUsd(limit),
                              })}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                    {t('settings.aiSignInPrompt')}
                  </p>
                )}
              </div>

              {/* Honest key status indicators (MinusCircle when unset, matching Desktop Settings) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--ink-2)]">
                <span className="inline-flex items-center gap-1.5">
                  {aiConfig.hasGoogleKey ? (
                    <CheckCircle weight="fill" className="w-4 h-4 text-[var(--k-emerald)] shrink-0" />
                  ) : (
                    <MinusCircle className="w-4 h-4 text-[var(--ink-3)]/70 shrink-0" />
                  )}
                  <span>Gemini</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  {aiConfig.hasOpenRouterKey ? (
                    <CheckCircle weight="fill" className="w-4 h-4 text-[var(--k-emerald)] shrink-0" />
                  ) : (
                    <MinusCircle className="w-4 h-4 text-[var(--ink-3)]/70 shrink-0" />
                  )}
                  <span>OpenRouter</span>
                </span>
              </div>

              <div className="space-y-1 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                <p>{t('settings.aiKeyOptionalHint')}</p>
                <p className="text-[12px]">{t('settings.aiCloudPrivacyHint')}</p>
              </div>

              <LayoutGroup id="k-settings-ai-provider">
                <div className="k-well grid grid-cols-3 gap-1 p-1 rounded-[14px]">
                  {(
                    [
                      { id: 'local', label: t('settings.aiProviderBuiltin') },
                      { id: 'google_ai_studio', label: 'Gemini' },
                      { id: 'openrouter', label: 'OpenRouter' },
                    ] as const
                  ).map((p) => {
                    const active = aiProviderDraft === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          mobileBridge.haptic('light');
                          setAiProviderDraft(p.id);
                        }}
                        className={`relative min-h-[44px] px-1 rounded-[10px] text-[12.5px] font-semibold transition-colors ${
                          active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="k-settings-ai-pill"
                            style={{ borderRadius: 10 }}
                            transition={SPRING_SONA}
                            className="pointer-events-none absolute inset-0 k-raised-tab"
                          />
                        ) : null}
                        <span className="relative z-10 truncate block">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </LayoutGroup>

              {aiProviderDraft !== 'local' ? (
                <input
                  type="password"
                  data-testid="settings-ai-key-input"
                  value={aiKeyDraft}
                  onChange={(e) => setAiKeyDraft(e.target.value)}
                  placeholder={
                    currentProviderHasKey
                      ? t('settings.aiKeySetPlaceholder')
                      : aiProviderDraft === 'google_ai_studio'
                        ? t('settings.aiGoogleKeyPlaceholder')
                        : t('settings.aiOpenRouterKeyPlaceholder')
                  }
                  className="k-well w-full h-12 px-4 rounded-[14px] outline-none k-mono text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
              ) : null}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="submit"
                  disabled={aiSaving}
                  className="k-cta-primary flex-1 h-12 text-[14.5px] font-bold"
                >
                  {aiSaving ? t('settings.aiSaving') : t('settings.aiSaveBtn')}
                </button>
                {anyAiKeySaved ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await onSaveAiConfig({
                        provider: 'local',
                        googleKey: null,
                        openrouterKey: null,
                      });
                      setAiProviderDraft('local');
                      setAiKeyDraft('');
                      toast(t('settings.aiKeyRemoved'));
                    }}
                    className="k-tap px-4 h-12 rounded-full bg-[var(--k-danger-soft)] text-[13.5px] font-semibold text-[var(--k-danger)]"
                  >
                    {t('common.reset')}
                  </button>
                ) : null}
              </div>
            </form>
          </motion.div>
        ) : null}

        {/* ==================== ORBITS, BOARDS & TRASH TAB ==================== */}
        {section === 'structure' ? (
          <motion.div
            key="settings-structure"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={QUICK_SONA}
            className="space-y-3.5"
          >
            {/* Sections */}
            <div className="k-settings-section rounded-[18px] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)] k-tabular">
                <FolderSimple className="w-4.5 h-4.5 text-[var(--accent)]" />
                {t('settings.orbitsHeading', { count: orbits.length })}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newOrbitName.trim()) return;
                  await onCreateOrbit(newOrbitName.trim(), newOrbitColor);
                  setNewOrbitName('');
                  mobileBridge.haptic('success');
                  toast.success(t('settings.orbitCreated'));
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  data-testid="settings-new-orbit-input"
                  value={newOrbitName}
                  onChange={(e) => setNewOrbitName(e.target.value)}
                  placeholder={t('settings.newOrbitPlaceholder')}
                  className="k-well flex-1 min-w-0 h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                <button
                  type="submit"
                  disabled={!newOrbitName.trim()}
                  aria-label={t('settings.createOrbitAria')}
                  className="k-pill-raised inline-flex items-center justify-center w-12 h-12 rounded-[14px] text-[var(--ink)] disabled:opacity-40 shrink-0"
                >
                  <Plus weight="bold" className="w-5 h-5" />
                </button>
              </form>

              <div className="grid grid-cols-8 gap-0.5 justify-items-center">
                {paletteSwatches.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setNewOrbitColor(c);
                    }}
                    className="k-tap inline-flex items-center justify-center w-10 h-10 rounded-full"
                  >
                    <span
                      style={{
                        background: c,
                        boxShadow:
                          newOrbitColor === c
                            ? '0 0 0 2px var(--k-bg-surface-1), 0 0 0 3.5px var(--ink)'
                            : 'none',
                      }}
                      className="w-6 h-6 rounded-full flex items-center justify-center"
                    >
                      {newOrbitColor === c ? (
                        <Check weight="bold" className="w-3 h-3 text-white" />
                      ) : null}
                    </span>
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {orbits.map((o) => {
                  const isEditing = editingOrbitId === o.id;
                  if (isEditing) {
                    return (
                      <form
                        key={o.id}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!editOrbitName.trim()) return;
                          await onUpdateOrbit(o.id, {
                            name: editOrbitName.trim(),
                            color: editOrbitColor,
                          });
                          setEditingOrbitId(null);
                          toast.success(t('common.orbitUpdated'));
                        }}
                        className="p-3 rounded-[16px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] space-y-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            autoFocus
                            value={editOrbitName}
                            onChange={(e) => setEditOrbitName(e.target.value)}
                            className="k-well flex-1 min-w-0 h-11 px-3.5 rounded-[12px] outline-none text-[16px] text-[var(--ink)]"
                          />
                          <button
                            type="submit"
                            className="k-pill-raised inline-flex items-center justify-center w-11 h-11 rounded-[12px] text-[var(--accent)] shrink-0"
                            aria-label={t('common.save')}
                          >
                            <Check weight="bold" className="w-4.5 h-4.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOrbitId(null)}
                            className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] bg-[var(--well)] text-[var(--ink-2)] shrink-0"
                            aria-label={t('common.cancel')}
                          >
                            <X className="w-4.5 h-4.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-8 gap-0.5 justify-items-center">
                          {paletteSwatches.map((c) => (
                            <button
                              key={c}
                              type="button"
                              aria-label={c}
                              onClick={() => setEditOrbitColor(c)}
                              className="k-tap inline-flex items-center justify-center w-9 h-9 rounded-full"
                            >
                              <span
                                style={{
                                  background: c,
                                  boxShadow:
                                    editOrbitColor === c
                                      ? '0 0 0 2px var(--k-bg-surface-1), 0 0 0 3.5px var(--ink)'
                                      : 'none',
                                }}
                                className="w-5 h-5 rounded-full flex items-center justify-center"
                              >
                                {editOrbitColor === c ? (
                                  <Check weight="bold" className="w-2.5 h-2.5 text-white" />
                                ) : null}
                              </span>
                            </button>
                          ))}
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={o.id}
                      className="flex items-center justify-between gap-2 pl-3.5 pr-1 py-1 min-h-[52px] rounded-[14px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: o.color }}
                        />
                        <span className="text-[14.5px] font-medium text-[var(--ink)] truncate">
                          {o.name}
                        </span>
                        <span className="text-[12px] text-[var(--ink-3)] k-tabular shrink-0">
                          {o.itemCount ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrbitId(o.id);
                            setEditOrbitName(o.name);
                            setEditOrbitColor(o.color);
                          }}
                          aria-label={t('settings.editOrbitAria')}
                          className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] text-[var(--ink-3)] hover:text-[var(--ink)]"
                        >
                          <PencilSimple className="w-4.5 h-4.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onDeleteOrbit(o.id);
                            toast(t('settings.orbitDeleted'));
                          }}
                          aria-label={t('settings.deleteOrbitAria')}
                          className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] text-[var(--ink-3)] hover:text-[var(--k-danger)]"
                        >
                          <Trash className="w-4.5 h-4.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Canvases */}
            <div className="k-settings-section rounded-[18px] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)] k-tabular">
                <Swatches className="w-4.5 h-4.5 text-[var(--k-emerald)]" />
                {t('settings.boardsHeading', { count: boards.length })}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newBoardName.trim()) return;
                  await onCreateBoard(newBoardName.trim(), newBoardColor);
                  setNewBoardName('');
                  mobileBridge.haptic('success');
                  toast.success(t('settings.boardCreated'));
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newBoardName}
                  onChange={(e) => setNewBoardName(e.target.value)}
                  placeholder={t('settings.newBoardPlaceholder')}
                  className="k-well flex-1 min-w-0 h-12 px-4 rounded-[14px] outline-none text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-3)]"
                />
                <button
                  type="submit"
                  disabled={!newBoardName.trim()}
                  aria-label={t('settings.createBoardAria')}
                  className="k-pill-raised inline-flex items-center justify-center w-12 h-12 rounded-[14px] text-[var(--ink)] disabled:opacity-40 shrink-0"
                >
                  <Plus weight="bold" className="w-5 h-5" />
                </button>
              </form>

              <div className="grid grid-cols-8 gap-0.5 justify-items-center">
                {paletteSwatches.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => {
                      mobileBridge.haptic('light');
                      setNewBoardColor(c);
                    }}
                    className="k-tap inline-flex items-center justify-center w-10 h-10 rounded-full"
                  >
                    <span
                      style={{
                        background: c,
                        boxShadow:
                          newBoardColor === c
                            ? '0 0 0 2px var(--k-bg-surface-1), 0 0 0 3.5px var(--ink)'
                            : 'none',
                      }}
                      className="w-6 h-6 rounded-full flex items-center justify-center"
                    >
                      {newBoardColor === c ? (
                        <Check weight="bold" className="w-3 h-3 text-white" />
                      ) : null}
                    </span>
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {boards.map((b) => {
                  const isEditing = editingBoardId === b.id;
                  if (isEditing) {
                    return (
                      <form
                        key={b.id}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!editBoardName.trim()) return;
                          await onUpdateBoard(b.id, {
                            name: editBoardName.trim(),
                            color: editBoardColor,
                          });
                          setEditingBoardId(null);
                          toast.success(t('common.boardUpdated'));
                        }}
                        className="p-3 rounded-[16px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_76%,transparent)] space-y-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            autoFocus
                            value={editBoardName}
                            onChange={(e) => setEditBoardName(e.target.value)}
                            className="k-well flex-1 min-w-0 h-11 px-3.5 rounded-[12px] outline-none text-[16px] text-[var(--ink)]"
                          />
                          <button
                            type="submit"
                            className="k-pill-raised inline-flex items-center justify-center w-11 h-11 rounded-[12px] text-[var(--accent)] shrink-0"
                            aria-label={t('common.save')}
                          >
                            <Check weight="bold" className="w-4.5 h-4.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBoardId(null)}
                            className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] bg-[var(--well)] text-[var(--ink-2)] shrink-0"
                            aria-label={t('common.cancel')}
                          >
                            <X className="w-4.5 h-4.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-8 gap-0.5 justify-items-center">
                          {paletteSwatches.map((c) => (
                            <button
                              key={c}
                              type="button"
                              aria-label={c}
                              onClick={() => setEditBoardColor(c)}
                              className="k-tap inline-flex items-center justify-center w-9 h-9 rounded-full"
                            >
                              <span
                                style={{
                                  background: c,
                                  boxShadow:
                                    editBoardColor === c
                                      ? '0 0 0 2px var(--k-bg-surface-1), 0 0 0 3.5px var(--ink)'
                                      : 'none',
                                }}
                                className="w-5 h-5 rounded-full flex items-center justify-center"
                              >
                                {editBoardColor === c ? (
                                  <Check weight="bold" className="w-2.5 h-2.5 text-white" />
                                ) : null}
                              </span>
                            </button>
                          ))}
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 pl-3.5 pr-1 py-1 min-h-[52px] rounded-[14px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Swatches
                          weight="duotone"
                          className="w-4.5 h-4.5 shrink-0"
                          style={{ color: b.color }}
                        />
                        <span className="text-[14.5px] font-medium text-[var(--ink)] truncate">
                          {b.name}
                        </span>
                        <span className="text-[12px] text-[var(--ink-3)] k-tabular shrink-0">
                          {b.itemCount ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBoardId(b.id);
                            setEditBoardName(b.name);
                            setEditBoardColor(b.color);
                          }}
                          aria-label={t('settings.editBoardAria')}
                          className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] text-[var(--ink-3)] hover:text-[var(--ink)]"
                        >
                          <PencilSimple className="w-4.5 h-4.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onDeleteBoard(b.id);
                            toast(t('settings.boardDeleted'));
                          }}
                          aria-label={t('settings.deleteBoardAria')}
                          className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] text-[var(--ink-3)] hover:text-[var(--k-danger)]"
                        >
                          <Trash className="w-4.5 h-4.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Archive */}
            <div
              data-testid="settings-archive-section"
              className="k-settings-section rounded-[18px] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)] k-tabular">
                <Archive className="w-4.5 h-4.5 text-[var(--accent)]" />
                {t('settings.archiveHeading', { count: archivedItems.length })}
              </div>

              {archivedItems.length === 0 ? (
                <p className="text-[13px] text-[var(--ink-3)]">
                  {t('settings.archiveEmptyHint')}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {archivedItems.map((it) => {
                    const busyRow = archiveBusyId === it.id;
                    return (
                      <div
                        key={it.id}
                        data-testid={`archive-item-${it.id}`}
                        className="flex items-center justify-between gap-2.5 pl-3.5 pr-1.5 py-1.5 min-h-[56px] rounded-[14px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-medium text-[var(--ink)] truncate">
                            {it.title || t('common.noTitle')}
                          </div>
                          <div className="text-[12px] text-[var(--ink-3)] truncate">
                            {getDnaLabel(it.dna, it.subKind)}
                            {it.updatedAt ? ` · ${formatRelativeDate(it.updatedAt)}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyRow}
                          onClick={async () => {
                            setArchiveBusyId(it.id);
                            try {
                              await onUnarchiveItem(it.id);
                              mobileBridge.haptic('success');
                              toast.success(t('settings.unarchivedToast'));
                            } finally {
                              setArchiveBusyId(null);
                            }
                          }}
                          aria-label={t('settings.unarchiveAria')}
                          className="k-tap inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-[12px] bg-[var(--k-accent-soft)] text-[var(--accent)] text-[12.5px] font-semibold shrink-0"
                        >
                          <ArrowCounterClockwise className="w-4 h-4" />
                          {t('common.restore')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Trash */}
            <div
              data-testid="settings-trash-section"
              className="k-settings-section rounded-[18px] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)] k-tabular">
                  <Trash className="w-4.5 h-4.5 text-[var(--k-danger)]" />
                  {t('settings.trashHeading', { count: trashedItems.length })}
                </div>
                {trashedItems.length > 0 ? (
                  confirmEmptyTrash ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="trash-empty-confirm-btn"
                        onClick={async () => {
                          const count = await onEmptyTrash();
                          setConfirmEmptyTrash(false);
                          mobileBridge.haptic('medium');
                          toast.success(
                            t('settings.trashEmptiedToast', {
                              count: plural('item', count),
                            })
                          );
                        }}
                        className="k-tap px-3 min-h-[44px] rounded-[12px] bg-[var(--k-danger)] text-white text-[12.5px] font-semibold"
                      >
                        {t('settings.emptyTrashConfirmBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEmptyTrash(false)}
                        className="k-tap px-3 min-h-[44px] rounded-[12px] bg-[var(--k-bg-surface-1)] text-[12.5px] font-medium text-[var(--ink-2)]"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="trash-empty-btn"
                      onClick={() => setConfirmEmptyTrash(true)}
                      className="k-tap px-3.5 min-h-[44px] rounded-[12px] bg-[var(--k-danger-soft)] text-[var(--k-danger)] text-[12.5px] font-semibold"
                    >
                      {t('settings.emptyTrashBtn')}
                    </button>
                  )
                ) : null}
              </div>

              {trashedItems.length === 0 ? (
                <p className="text-[13px] text-[var(--ink-3)]">
                  {t('settings.trashEmptyHint')}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {trashedItems.map((it) => {
                    const busyRow = trashBusyId === it.id;
                    return (
                      <div
                        key={it.id}
                        data-testid={`trash-item-${it.id}`}
                        className="flex items-center justify-between gap-2 pl-3.5 pr-1.5 py-1.5 min-h-[56px] rounded-[14px] bg-[color-mix(in_srgb,var(--k-bg-surface-1)_68%,transparent)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-medium text-[var(--ink)] truncate">
                            {it.title || t('common.noTitle')}
                          </div>
                          <div className="text-[12px] text-[var(--ink-3)] truncate">
                            {getDnaLabel(it.dna, it.subKind)}
                            {it.deletedAt
                              ? ` · ${t('settings.deletedRelative', { time: formatRelativeDate(it.deletedAt) })}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={async () => {
                              setTrashBusyId(it.id);
                              try {
                                await onRestoreTrashedItem(it.id);
                                mobileBridge.haptic('success');
                                toast.success(t('settings.restoredFromTrashToast'));
                              } finally {
                                setTrashBusyId(null);
                              }
                            }}
                            aria-label={t('common.restoreAria')}
                            className="k-tap inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-[12px] bg-[var(--k-accent-soft)] text-[var(--accent)] text-[12.5px] font-semibold"
                          >
                            <ArrowCounterClockwise className="w-4 h-4" />
                            {t('common.restore')}
                          </button>
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={async () => {
                              setTrashBusyId(it.id);
                              try {
                                await onPurgeTrashedItem(it.id);
                                mobileBridge.haptic('medium');
                                toast(t('settings.purgedToast'));
                              } finally {
                                setTrashBusyId(null);
                              }
                            }}
                            aria-label={t('common.purgeAria')}
                            className="k-tap inline-flex items-center justify-center w-11 h-11 rounded-[12px] bg-[var(--k-danger-soft)] text-[var(--k-danger)]"
                          >
                            <Trash className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        ) : null}
      </div>
    </BottomSheet>
  );
};
