import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Copy,
  CreditCard,
  Key,
  Lock,
  LockOpen,
  User,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { SecretCopyField, SecretPayload, VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { formatCardPanGroups } from '../../lib/format';
import { useTotpSnapshot } from '../../lib/totp-ticker';
import { Spotlight } from '../motion-primitives/spotlight';
import { CopySlotPill } from '../ui/CopySlotPill';
import { SecretMorphField } from '../ui/SecretMorphField';
import { DeleteIcon } from '../icons/delete';
import { EyeIcon } from '../icons/eye';
import { EyeOffIcon } from '../icons/eye-off';
import { LockKeyholeIcon } from '../icons/lock-keyhole';
import { ShieldCheckIcon } from '../icons/shield-check';
import { LiveIcon } from '../icons/LiveIcon';

interface VaultSecretCardProps {
  item: VaultItem;
  compactList?: boolean;
  vaultLocked: boolean;
  wipeSeconds: number;
  onOpen?: (item: VaultItem) => void;
  onDelete: (id: string) => void;
  onUnlockRequest: () => void;
}

const CARD_BRAND_LABEL: Record<string, string> = {
  visa: 'VISA',
  mastercard: 'Mastercard',
  amex: 'AMEX',
  unionpay: 'UnionPay',
};

function formatTotpDisplay(code: string): string {
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  return code;
}

interface TotpCountdownRingProps {
  remainingSec: number;
  period: number;
  size?: number;
}

const TotpCountdownRing: React.FC<TotpCountdownRingProps> = ({
  remainingSec,
  period,
  size = 20,
}) => {
  const stroke = 2.2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = Math.max(0, Math.min(1, remainingSec / Math.max(1, period)));
  const offset = c * (1 - ratio);
  const urgent = remainingSec <= 5;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className="shrink-0 -rotate-90"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--k-border-strong)"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={urgent ? 'var(--k-amber)' : 'var(--k-accent)'}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 0.85s linear, stroke 180ms ease' }}
      />
    </svg>
  );
};

export const VaultSecretCard: React.FC<VaultSecretCardProps> = React.memo(({
  item,
  compactList = false,
  vaultLocked,
  wipeSeconds,
  onOpen,
  onDelete,
  onUnlockRequest,
}) => {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();
  const [revealed, setRevealed] = useState(false);
  const [payload, setPayload] = useState<SecretPayload | null>(null);
  const [loadingReveal, setLoadingReveal] = useState(false);
  const [totpCopied, setTotpCopied] = useState(false);

  const meta = item.secretMeta;
  const kind = meta?.kind ?? 'note';
  const hasTotp = Boolean(meta?.hasTotp);
  const isTrashed = Boolean(item.deletedAt);

  useEffect(() => {
    if (vaultLocked || isTrashed) {
      setRevealed(false);
      setPayload(null);
    }
  }, [vaultLocked, isTrashed]);

  useEffect(() => {
    setRevealed(false);
    setPayload(null);
  }, [item.id, item.updatedAt, item.contentUpdatedAt]);

  const effectiveRevealed = revealed && !vaultLocked && !isTrashed;
  const totpSnap = useTotpSnapshot(
    item.id,
    hasTotp && !vaultLocked && !isTrashed,
    item.updatedAt
  );

  const handleToggleReveal = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTrashed) return;
    if (effectiveRevealed) {
      setRevealed(false);
      return;
    }
    if (vaultLocked) {
      onUnlockRequest();
      return;
    }
    if (payload) {
      setRevealed(true);
      return;
    }
    setLoadingReveal(true);
    try {
      const dec = await window.kapsula.revealSecret(item.id);
      if (!dec) {
        onUnlockRequest();
        return;
      }
      setPayload(dec);
      setRevealed(true);
    } catch {
      toast.error(t('vault.unlockFirst'));
      onUnlockRequest();
    } finally {
      setLoadingReveal(false);
    }
  };

  const handleCopyField = async (field: SecretCopyField): Promise<number | boolean> => {
    if (vaultLocked) {
      onUnlockRequest();
      return false;
    }
    try {
      const res = await window.kapsula.copySecretField(item.id, field);
      if (!res.ok) {
        if (res.locked) onUnlockRequest();
        else toast.error(t('error.copyDataFailed'));
        return false;
      }
      if (field === 'expiry' || field === 'login') {
        if (field === 'expiry') toast.success(t('vault.cardExpiryCopied'));
        return true;
      }
      if (field === 'totp') {
        setTotpCopied(true);
        window.setTimeout(() => setTotpCopied(false), 1600);
        toast.success(t('vault.totpCopied'));
        return true;
      }
      const effectiveWipe = res.wipeSeconds ?? wipeSeconds ?? 30;
      return effectiveWipe > 0 ? effectiveWipe : true;
    } catch {
      toast.error(t('error.copyDataFailed'));
      return false;
    }
  };

  const handleCopyDefault = async (): Promise<number | boolean> => {
    if (vaultLocked) {
      onUnlockRequest();
      return false;
    }
    try {
      const res = await window.kapsula.copySecret(item.id);
      if (!res.ok) {
        if (res.locked) onUnlockRequest();
        else toast.error(t('error.copySecretFailed'));
        return false;
      }
      const effectiveWipe = res.wipeSeconds ?? wipeSeconds ?? 30;
      return effectiveWipe > 0 ? effectiveWipe : true;
    } catch {
      toast.error(t('error.copySecretFailed'));
      return false;
    }
  };

  const renderTotpStrip = () => {
    if (!hasTotp || isTrashed) return null;
    if (vaultLocked) {
      return (
        <div className="k-well mb-2.5 flex items-center justify-between gap-2 rounded-[13px] px-3 py-2 text-[11.5px] text-[var(--k-ink-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <LiveIcon icon={ShieldCheckIcon} size={14} className="text-[var(--k-amber)]" />
            <span>{t('vault.totpProtected')}</span>
          </span>
          <span className="k-mono k-tabular tracking-wider text-[var(--k-ink-muted)]">••• •••</span>
        </div>
      );
    }
    if (!totpSnap) return null;
    const urgent = totpSnap.remainingSec <= 5;
    return (
      <div
        data-testid={`secret-totp-row-${item.id}`}
        onClick={(e) => {
          e.stopPropagation();
          void handleCopyField('totp');
        }}
        title={t('vault.totpCopyTitle')}
        className="k-well k-interactive mb-2.5 flex items-center justify-between gap-2 rounded-[13px] px-3 py-1.5 cursor-pointer hover:brightness-105"
      >
        <div className="flex items-center gap-2 min-w-0">
          <TotpCountdownRing remainingSec={totpSnap.remainingSec} period={totpSnap.period} size={20} />
          <span className="text-[11px] font-semibold text-[var(--k-ink-muted)]">
            2FA
          </span>
          <span
            data-testid={`secret-totp-code-${item.id}`}
            className={`k-mono k-tabular relative inline-flex items-center overflow-hidden h-[20px] align-middle text-[14.5px] font-semibold tracking-[0.12em] select-text ${
              urgent ? 'text-[var(--k-amber)]' : 'text-[var(--k-ink-primary)]'
            }`}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={totpSnap.code}
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                className="inline-block"
              >
                {formatTotpDisplay(totpSnap.code)}
              </motion.span>
            </AnimatePresence>
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`k-mono text-[11px] k-tabular min-w-[30px] text-right ${
              urgent ? 'text-[var(--k-amber)] font-semibold' : 'text-[var(--k-ink-secondary)]'
            }`}
          >
            {totpSnap.remainingSec} {t('common.secUnit')}
          </span>
          <span className="k-pill-raised inline-flex items-center justify-center w-6.5 h-6.5 rounded-[8px] text-[var(--k-ink-primary)]">
            {totpCopied ? (
              <Check weight="bold" className="w-3 h-3 text-[var(--k-emerald)]" />
            ) : (
              <Copy className="w-3 h-3 opacity-80" />
            )}
          </span>
        </div>
      </div>
    );
  };

  if (kind === 'bank_card') {
    const brandName =
      meta?.cardBrand && meta.cardBrand.toLowerCase() === 'mir'
        ? t('vault.brand.mir')
        : (meta?.cardBrand && (CARD_BRAND_LABEL[meta.cardBrand.toLowerCase()] || meta.cardBrand)) ||
          t('vault.brand.cardFallback');
    const last4 = meta?.last4 || '••••';
    const maskedPan = `••••  ••••  ••••  ${last4}`;
    const revealedPan = effectiveRevealed && payload?.secretValue ? formatCardPanGroups(payload.secretValue) : null;
    const expiryText = meta?.expiry || (effectiveRevealed ? payload?.expiry : undefined);
    const hasCvv = Boolean(meta?.hasCvv || payload?.cvv);

    if (compactList) {
      return (
        <div
          data-testid={`secret-card-${item.id}`}
          onClick={() => {
            if (!isTrashed) onOpen?.(item);
          }}
          style={{
            background: 'var(--k-secret-bg)',
          }}
          className="k-card-surface px-4 py-3 text-[var(--k-ink-primary)] flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="k-well inline-flex items-center justify-center w-8 h-8 rounded-[11px] shrink-0">
              <CreditCard weight="duotone" className="w-4 h-4 text-[var(--k-accent)]" />
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold truncate text-[var(--k-ink-primary)]">
                {item.title || t('vault.type.bank_card')}
              </div>
              <div className="k-mono k-tabular text-[11.5px] text-[var(--k-ink-secondary)] truncate">
                {brandName} · •••• {last4}{expiryText ? ` · ${expiryText}` : ''}
              </div>
            </div>
          </div>

          {!isTrashed ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <CopySlotPill
                data-testid={`secret-copy-pan-${item.id}`}
                label={t('vault.number')}
                copiedLabel={t('common.done')}
                widthPx={100}
                heightPx={28}
                tone="default"
                className="!bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                wipeSeconds={wipeSeconds ?? 30}
                onCopy={() => handleCopyField('secretValue')}
              />
              {expiryText ? (
                <CopySlotPill
                  data-testid={`secret-copy-expiry-${item.id}`}
                  label={expiryText}
                  copiedLabel={t('common.done')}
                  widthPx={84}
                  heightPx={28}
                  tone="default"
                  className="!bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                  onCopy={() => handleCopyField('expiry')}
                />
              ) : null}
              {hasCvv ? (
                <CopySlotPill
                  data-testid={`secret-copy-cvv-${item.id}`}
                  label="CVV"
                  copiedLabel={t('common.done')}
                  widthPx={98}
                  heightPx={28}
                  tone="default"
                  className="!bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                  wipeSeconds={wipeSeconds ?? 30}
                  onCopy={() => handleCopyField('cvv')}
                />
              ) : null}
            </div>
          ) : (
            <span className="text-[11px] text-[var(--k-ink-muted)] shrink-0">{t('vault.hiddenInTrash')}</span>
          )}
        </div>
      );
    }

    return (
      <div
        data-testid={`secret-card-${item.id}`}
        onClick={() => {
          if (!isTrashed) onOpen?.(item);
        }}
        style={{
          background: 'var(--k-secret-bg)',
        }}
        className="k-card-surface group relative p-4 text-[var(--k-ink-primary)] overflow-clip cursor-pointer"
      >
        <Spotlight
          size={200}
          className="from-[var(--k-accent)]/22 via-[var(--k-accent)]/6 to-transparent opacity-65"
        />

        {/* Header Row */}
        <div className="relative flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="k-well inline-flex items-center justify-center w-8 h-8 rounded-[11px] shrink-0">
              <CreditCard weight="duotone" className="w-4 h-4 text-[var(--k-accent)]" />
            </span>
            <div className="min-w-0">
              <div className="text-[16px] tracking-[-0.02em] font-bold leading-tight truncate text-[var(--k-ink-primary)]">
                {item.title || t('vault.type.bank_card')}
              </div>
              <div className="text-[11.5px] text-[var(--k-ink-muted)] font-medium mt-0.5">
                {brandName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 -mt-1 -mr-1">
            {!isTrashed ? (
              <button
                type="button"
                data-testid={`secret-reveal-${item.id}`}
                disabled={loadingReveal}
                onClick={(e) => void handleToggleReveal(e)}
                aria-label={effectiveRevealed ? t('vault.hideCardAria') : t('vault.showCardAria')}
                className="k-interactive k-focus-ring inline-flex items-center justify-center w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
              >
                {vaultLocked ? (
                  <LiveIcon icon={LockKeyholeIcon} size={14} className="text-[var(--k-amber)]" />
                ) : effectiveRevealed ? (
                  <LiveIcon icon={EyeOffIcon} size={14} />
                ) : (
                  <LiveIcon icon={EyeIcon} size={14} />
                )}
              </button>
            ) : null}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(item.id);
              }}
              aria-label={t('vault.deleteCardAria')}
              className="k-interactive k-focus-ring inline-flex items-center justify-center w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer shrink-0"
            >
              <LiveIcon icon={DeleteIcon} size={14} />
            </button>
          </div>
        </div>

        {/* PAN Line */}
        <div className="relative h-7 flex items-center mb-2.5 overflow-clip">
          <SecretMorphField
            revealed={effectiveRevealed}
            maskedText={maskedPan}
            revealedText={revealedPan}
            instantHide={vaultLocked}
            className="text-[15px] tracking-[0.06em] font-medium text-[var(--k-ink-primary)] w-full"
          />
        </div>

        {/* Persistent Card Metadata Line */}
        <div className="relative flex items-center justify-between gap-3 text-[12px] text-[var(--k-ink-secondary)] mb-2.5">
          <span className="k-mono whitespace-nowrap">
            {expiryText ? (
              <>
                <span className="text-[11px] text-[var(--k-ink-muted)] mr-1.5">{t('vault.cardExpiryShort')}</span>
                <span className="text-[var(--k-ink-primary)]">{expiryText}</span>
              </>
            ) : (
              <span className="text-[11px] text-[var(--k-ink-muted)]">{t('vault.cardNoExpiry')}</span>
            )}
          </span>
          {hasCvv ? (
            <span
              data-testid={`secret-cvv-display-${item.id}`}
              className="k-mono whitespace-nowrap inline-flex items-center gap-1 shrink-0"
            >
              <span className="text-[10.5px] text-[var(--k-ink-muted)]">CVV</span>
              <SecretMorphField
                revealed={effectiveRevealed}
                maskedText="•••"
                revealedText={effectiveRevealed ? payload?.cvv || '•••' : '•••'}
                instantHide={vaultLocked}
                className="text-[var(--k-ink-primary)]"
              />
            </span>
          ) : null}
        </div>

        {renderTotpStrip()}

        {/* Revealed Comment Preview */}
        {effectiveRevealed && payload?.notes?.trim() ? (
          <div className="k-well relative mb-2.5 rounded-[11px] px-3 py-2 text-[11.5px] leading-snug text-[var(--k-ink-secondary)] line-clamp-2 whitespace-pre-wrap">
            {payload.notes.trim()}
          </div>
        ) : null}

        {/* Copy Pills Row */}
        <div className="relative flex items-center gap-1.5 pt-1">
          {isTrashed ? (
            <span className="text-[11.5px] text-[var(--k-ink-muted)]">
              {t('vault.hiddenInTrashRestore')}
            </span>
          ) : (
            <>
              <CopySlotPill
                data-testid={`secret-copy-pan-${item.id}`}
                label={t('vault.number')}
                copiedLabel={t('common.done')}
                widthPx={100}
                heightPx={28}
                tone="default"
                className="flex-1 min-w-0 !w-auto !shrink max-w-[118px] !bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                wipeSeconds={wipeSeconds ?? 30}
                onCopy={() => handleCopyField('secretValue')}
              />
              {expiryText ? (
                <CopySlotPill
                  data-testid={`secret-copy-expiry-${item.id}`}
                  label={expiryText}
                  copiedLabel={t('common.done')}
                  widthPx={82}
                  heightPx={28}
                  tone="default"
                  className="flex-1 min-w-0 !w-auto !shrink max-w-[104px] !bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                  onCopy={() => handleCopyField('expiry')}
                />
              ) : null}
              {hasCvv ? (
                <CopySlotPill
                  data-testid={`secret-copy-cvv-${item.id}`}
                  label="CVV"
                  copiedLabel={t('common.done')}
                  widthPx={98}
                  heightPx={28}
                  tone="default"
                  className="flex-1 min-w-0 !w-auto !shrink max-w-[112px] !bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                  wipeSeconds={wipeSeconds ?? 30}
                  onCopy={() => handleCopyField('cvv')}
                />
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  // Password / API Key / Seed / Secret Note
  const Icon = kind === 'password' ? User : Key;
  const kindDefaultTitle =
    kind === 'password'
      ? t('vault.account')
      : kind === 'api_key'
        ? t('vault.secretKey')
        : kind === 'seed'
          ? t('dna.seed')
          : kind === 'note'
            ? t('vault.type.note')
            : t('vault.secretWord');
  const kindLabel =
    kind === 'password'
      ? t('vault.passwordLabel')
      : kind === 'api_key'
        ? t('dna.apiKey')
        : kind === 'seed'
          ? t('dna.seed')
          : kind === 'note'
            ? t('vault.type.note')
            : t('vault.secretWord');
  const copyValueLabel =
    kind === 'password'
      ? t('vault.passwordLabel')
      : kind === 'api_key'
        ? t('vault.keyLabel')
        : kind === 'seed'
          ? t('vault.phraseLabel')
          : kind === 'note'
            ? t('vault.noteLabel')
            : t('vault.secretWord');
  const hasLoginField = meta?.hasLogin ?? Boolean(meta?.loginHint && kind === 'password');
  const displayTitle = (item.title || kindDefaultTitle).trim();
  const normalizedTitle = displayTitle.toLowerCase();
  const normalizedService = (meta?.service || '').trim().toLowerCase();
  const subtitleText =
    meta?.service && normalizedService && normalizedService !== normalizedTitle
      ? meta.service.trim()
      : !meta?.service && kindLabel.toLowerCase() !== normalizedTitle
        ? kindLabel
        : null;

  const maskedBody = subtitleText && meta?.loginHint ? `${meta.loginHint} · ••••••••` : '••••••••••••';
  const subtitleSlotActive = Boolean(subtitleText || hasLoginField || meta?.loginHint);
  const revealedSubtitle =
    effectiveRevealed && payload?.login
      ? subtitleText && subtitleText.toLowerCase() !== payload.login.trim().toLowerCase()
        ? `${subtitleText} · ${payload.login}`
        : payload.login
      : subtitleText || meta?.loginHint || '';
  const revealedInlineSecret =
    effectiveRevealed && payload?.login && !subtitleSlotActive
      ? `${payload.login} · ${payload?.secretValue || ''}`
      : effectiveRevealed
        ? payload?.secretValue || ''
        : '';

  return (
    <div
      data-testid={`secret-card-${item.id}`}
      onClick={() => {
        if (!isTrashed) onOpen?.(item);
      }}
      style={{
        background: 'var(--k-secret-bg)',
      }}
      className="k-card-surface @container group relative px-4 py-3.5 text-[var(--k-ink-primary)] overflow-clip cursor-pointer"
    >
      <Spotlight
        size={180}
        className="from-[var(--k-accent)]/20 via-[var(--k-accent)]/6 to-transparent opacity-65"
      />

      <div className="relative flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="k-well inline-flex items-center justify-center w-8 h-8 rounded-[11px] shrink-0">
            <Icon weight="duotone" className="w-4 h-4 text-[var(--k-accent)]" />
          </span>
          <div className="min-w-0">
            <div className="text-[16px] tracking-[-0.02em] font-bold leading-tight truncate text-[var(--k-ink-primary)]">
              {displayTitle}
            </div>
            {subtitleSlotActive ? (
              <div className="text-[11px] leading-[15px] h-[15px] text-[var(--k-ink-muted)] truncate k-selectable mt-0.5">
                {revealedSubtitle || '\u00A0'}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0 -mt-1 -mr-1">
          {!isTrashed ? (
            <button
              type="button"
              data-testid={`secret-reveal-${item.id}`}
              disabled={loadingReveal}
              onClick={(e) => void handleToggleReveal(e)}
              aria-label={effectiveRevealed ? t('common.hide') : t('common.show')}
              className="k-interactive k-focus-ring inline-flex items-center justify-center w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] hover:bg-[var(--k-bg-surface-2)] cursor-pointer shrink-0"
            >
              {vaultLocked ? (
                <LiveIcon icon={LockKeyholeIcon} size={14} className="text-[var(--k-amber)]" />
              ) : effectiveRevealed ? (
                <LiveIcon icon={EyeOffIcon} size={14} />
              ) : (
                <LiveIcon icon={EyeIcon} size={14} />
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item.id);
            }}
            aria-label={t('common.delete')}
            className="k-interactive k-focus-ring inline-flex items-center justify-center w-7 h-7 rounded-lg text-[var(--k-ink-muted)] hover:text-[var(--k-danger)] hover:bg-[var(--k-danger-soft)] cursor-pointer shrink-0"
          >
            <LiveIcon icon={DeleteIcon} size={14} />
          </button>
        </div>
      </div>

      <div className="k-well relative rounded-[12px] px-3 py-3 mb-3">
        <SecretMorphField
          revealed={effectiveRevealed}
          maskedText={maskedBody}
          revealedText={revealedInlineSecret}
          instantHide={vaultLocked}
          className="text-[12.5px] leading-[18px] h-[18px] text-[var(--k-ink-primary)] w-full truncate block"
        />
      </div>

      {renderTotpStrip()}

      <div className="relative flex items-center justify-between gap-2 min-w-0">
        {(() => {
          const statusLabel = isTrashed
            ? t('vault.hiddenInTrash')
            : vaultLocked
              ? t('vault.underMasterCode')
              : t('vault.encryptedLocally');
          return (
            <span
              title={statusLabel}
              className="min-w-0 flex-1 overflow-hidden inline-flex items-center gap-1 text-[11px] text-[var(--k-ink-muted)]"
            >
              {isTrashed ? (
                <Lock className="w-3 h-3 text-[var(--k-ink-muted)] shrink-0" />
              ) : vaultLocked ? (
                <Lock className="w-3 h-3 text-[var(--k-amber)] shrink-0" />
              ) : (
                <LockOpen className="w-3 h-3 text-[var(--k-emerald)] shrink-0" />
              )}
              <span className={hasLoginField ? 'hidden @[315px]:inline truncate' : 'truncate'}>
                {statusLabel}
              </span>
            </span>
          );
        })()}

        {!isTrashed ? (
          <div className="flex items-center gap-1.5 shrink-0">
            {hasLoginField ? (
              <CopySlotPill
                data-testid={`secret-copy-login-${item.id}`}
                label={t('vault.login')}
                copiedLabel={t('common.done')}
                widthPx={76}
                heightPx={26}
                tone="default"
                className="!bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
                onCopy={() => handleCopyField('login')}
              />
            ) : null}
            <CopySlotPill
              data-testid={`secret-copy-value-${item.id}`}
              label={copyValueLabel}
              copiedLabel={t('common.done')}
              widthPx={100}
              heightPx={26}
              tone="default"
              className="!bg-[var(--k-bg-surface-1)]/90 hover:!bg-[var(--k-bg-surface-2)]"
              wipeSeconds={wipeSeconds ?? 30}
              onCopy={handleCopyDefault}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
});
