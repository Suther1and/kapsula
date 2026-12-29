import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CaretDown,
  CreditCard,
  Eye,
  EyeSlash,
  Key,
  ShieldCheck,
  ShieldPlus,
  User,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { SecretKind, VaultItem } from '@shared/types';
import { useI18n } from '@shared/i18n/react';
import { formatCardExpiryDraft } from '@shared/russian-event-parser';
import { generateTotp, isValidTotpInput, parseOtpAuthUri } from '@shared/totp';
import { formatCardPanGroups, friendlyErrorMessage } from '../../lib/format';
import { Spotlight } from '../motion-primitives/spotlight';
import { Tilt } from '../motion-primitives/tilt';
import { ModalDialog } from '../ui/ModalDialog';
import { SegmentedControl } from '../ui/SegmentedControl';

interface NewSecretModalProps {
  open: boolean;
  initialKind?: 'bank_card' | 'password' | 'api_key' | 'note';
  onOpenChange: (open: boolean) => void;
  onCreated: (item: VaultItem) => void;
}

function formatTotpCode(code: string): string {
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  return code;
}

export const NewSecretModal: React.FC<NewSecretModalProps> = ({
  open,
  initialKind = 'bank_card',
  onOpenChange,
  onCreated,
}) => {
  const { t, locale } = useI18n();
  const prefersReduced = useReducedMotion();
  const [kind, setKind] = useState<'bank_card' | 'password' | 'api_key' | 'note'>(initialKind);
  useEffect(() => {
    if (open) setKind(initialKind);
  }, [open, initialKind]);

  const [title, setTitle] = useState('');
  const [pan, setPan] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [login, setLogin] = useState('');
  const [website, setWebsite] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [notes, setNotes] = useState('');
  const [totpOpen, setTotpOpen] = useState(false);
  const [totpInput, setTotpInput] = useState('');
  const [totpTick, setTotpTick] = useState(0);
  const [showCvv, setShowCvv] = useState(false);
  const [showValue, setShowValue] = useState(false);
  const [saving, setSaving] = useState(false);

  const digits = pan.replace(/\D/g, '').slice(0, 19);
  const detectedBrand = useMemo(() => {
    if (digits.startsWith('220')) return t('vault.brand.mir');
    if (digits.startsWith('4')) return 'VISA';
    if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
    if (/^3[47]/.test(digits)) return 'AMEX';
    return t('vault.brand.cardFallback');
  }, [digits, t]);

  const trimmedTotp = totpInput.trim();
  const parsedTotp = useMemo(
    () => (trimmedTotp ? parseOtpAuthUri(trimmedTotp) : null),
    [trimmedTotp]
  );
  const totpValid = !trimmedTotp || isValidTotpInput(trimmedTotp);

  useEffect(() => {
    if (!open || !parsedTotp) return;
    const timer = window.setInterval(() => setTotpTick((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [open, parsedTotp]);

  const totpPreview = useMemo(() => {
    if (!parsedTotp) return null;
    try {
      return generateTotp({
        secret: parsedTotp.secret,
        algorithm: parsedTotp.algorithm,
        digits: parsedTotp.digits,
        period: parsedTotp.period,
      });
    } catch {
      return null;
    }
  }, [parsedTotp, totpTick]);

  const reset = () => {
    setTitle('');
    setPan('');
    setExpiry('');
    setCvv('');
    setLogin('');
    setWebsite('');
    setSecretValue('');
    setNotes('');
    setTotpOpen(false);
    setTotpInput('');
    setShowCvv(false);
    setShowValue(false);
  };

  useEffect(() => {
    if (!open) {
      reset();
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (kind === 'bank_card' && digits.length < 12) {
      toast.info(t('secret.modal.errCard'));
      return;
    }
    if (kind !== 'bank_card' && !secretValue.trim()) {
      toast.info(t('secret.modal.errSecret'));
      return;
    }
    if (trimmedTotp && !totpValid) {
      toast.info(t('secret.modal.errTotp'));
      return;
    }

    setSaving(true);
    try {
      const secretKind: SecretKind = kind;
      const serviceName =
        kind === 'password'
          ? website.trim() || title.trim() || t('vault.account')
          : title.trim() ||
            (kind === 'bank_card'
              ? detectedBrand
              : kind === 'note'
                ? t('vault.type.note')
                : t('dna.apiKey'));
      const item = await window.kapsula.saveStructuredSecret({
        kind: secretKind,
        service: serviceName,
        title:
          title.trim() ||
          (kind === 'bank_card'
            ? ''
            : kind === 'password'
              ? website.trim() || t('vault.account')
              : kind === 'note'
                ? t('vault.type.note')
                : t('vault.secretKey')),
        secretValue: kind === 'bank_card' ? digits : secretValue.trim(),
        ...(kind === 'bank_card'
          ? { expiry: expiry.trim() || undefined, cvv: cvv.trim() || undefined }
          : {}),
        ...(kind === 'password' ? { login: login.trim() || undefined } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(trimmedTotp && parsedTotp
          ? {
              totpUriOrSecret: trimmedTotp,
              totpAlgorithm: parsedTotp.algorithm,
              totpDigits: parsedTotp.digits,
              totpPeriod: parsedTotp.period,
            }
          : {}),
      });
      if (item) {
        onCreated(item);
        reset();
        onOpenChange(false);
        toast.success(t('secret.modal.saved'));
      }
    } catch (err) {
      toast.error(friendlyErrorMessage(err, t('secret.sheet.saveFailed'), locale));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      topAligned
      title={t('secret.modal.title')}
      subtitle={t('secret.modal.subtitle')}
      maxWidthClass="max-w-[540px]"
    >
      <form onSubmit={handleSubmit} data-testid="new-secret-form" className="p-5 flex flex-col gap-4">
        <SegmentedControl
          value={kind}
          onChange={setKind}
          size="md"
          fullWidth
          options={[
            { value: 'bank_card', label: t('secret.modal.tabCard'), icon: <CreditCard className="w-3.5 h-3.5" /> },
            { value: 'password', label: t('secret.modal.tabPassword'), icon: <User className="w-3.5 h-3.5" /> },
            { value: 'api_key', label: t('secret.modal.tabKey'), icon: <Key className="w-3.5 h-3.5" /> },
            { value: 'note', label: t('secret.modal.tabNote'), icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          ]}
        />

        {/* Fixed-height body prevents any vertical modal jumping when switching tabs */}
        <motion.div
          key={kind}
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="h-[388px] flex flex-col gap-3 overflow-y-auto pr-0.5"
        >
          {kind === 'bank_card' ? (
            <>
              <Tilt
                rotationFactor={prefersReduced ? 0 : 7}
                springOptions={{ stiffness: 260, damping: 24 }}
                className="shrink-0"
              >
                <div
                  style={{
                    background: 'var(--k-secret-bg)',
                  }}
                  className="relative overflow-hidden rounded-[20px] p-4.5 text-[var(--k-ink-primary)] shadow-[var(--rise)] flex flex-col gap-3"
                >
                  <Spotlight
                    size={190}
                    className="from-[var(--k-accent)]/24 via-[var(--k-accent)]/8 to-transparent opacity-75"
                  />
                  <div className="relative flex items-center justify-between text-[12px]">
                    <span className="font-semibold truncate text-[var(--k-ink-primary)]">
                      {title.trim() || t('vault.type.bank_card')}
                    </span>
                    <span className="text-[11.5px] text-[var(--k-accent)] font-semibold">
                      {detectedBrand}
                    </span>
                  </div>
                  <div className="relative k-mono k-tabular text-[16.5px] tracking-[0.08em] text-[var(--k-ink-primary)]">
                    {digits ? formatCardPanGroups(digits) : '••••  ••••  ••••  ••••'}
                  </div>
                  <div className="relative flex items-center gap-4 text-[12px] text-[var(--k-ink-secondary)] k-mono k-tabular">
                    <span>{expiry.trim() || 'MM/YY'}</span>
                    <span>CVV {cvv ? (showCvv ? cvv : '•••') : '---'}</span>
                  </div>
                </div>
              </Tilt>

              <div className="flex flex-col gap-2.5">
                <input
                  type="text"
                  data-testid="secret-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('secret.modal.titlePlaceholderCard')}
                  className="k-well h-9.5 px-3.5 rounded-[12px] text-[13px] outline-none"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  data-testid="secret-pan-input"
                  value={formatCardPanGroups(digits)}
                  onChange={(e) => setPan(e.target.value)}
                  placeholder={t('secret.modal.cardNumberPlaceholder')}
                  className="k-well h-9.5 px-3.5 rounded-[12px] text-[13px] k-mono k-tabular outline-none"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    data-testid="secret-expiry-input"
                    value={expiry}
                    onChange={(e) => setExpiry(formatCardExpiryDraft(e.target.value))}
                    placeholder={t('secret.modal.expiryPlaceholder')}
                    className="k-well h-9.5 px-3.5 rounded-[12px] text-[13px] k-mono k-tabular outline-none"
                  />
                  <div className="k-well flex items-center gap-1.5 rounded-[12px] px-3.5 h-9.5">
                    <input
                      type={showCvv ? 'text' : 'password'}
                      inputMode="numeric"
                      data-testid="secret-cvv-input"
                      value={cvv}
                      onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="CVV / CVC"
                      className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] k-mono k-tabular"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCvv((v) => !v)}
                      aria-label={showCvv ? t('secret.modal.hideCvv') : t('secret.modal.showCvv')}
                      className="text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] cursor-pointer shrink-0"
                    >
                      {showCvv ? <EyeSlash className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  data-testid="secret-card-notes-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('secret.modal.cardCommentPlaceholder')}
                  className="k-well px-3.5 py-2.5 rounded-[12px] text-[13px] resize-none outline-none"
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2.5">
              <input
                type="text"
                data-testid="secret-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  kind === 'password'
                    ? t('secret.modal.servicePassword')
                    : kind === 'note'
                      ? t('secret.modal.serviceNote')
                      : t('secret.modal.serviceKey')
                }
                className="k-well h-9.5 px-3.5 rounded-[12px] text-[13px] outline-none"
              />
              {kind === 'password' ? (
                <>
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder={t('secret.modal.websitePlaceholder')}
                    className="k-well h-9.5 px-3.5 rounded-[12px] text-[13px] outline-none"
                  />
                  <input
                    type="text"
                    data-testid="secret-login-input"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder={t('secret.modal.loginPlaceholder')}
                    className="k-well h-9.5 px-3.5 rounded-[12px] text-[13px] outline-none"
                  />
                </>
              ) : null}

              {kind === 'note' ? (
                <textarea
                  rows={4}
                  data-testid="secret-value-input"
                  value={secretValue}
                  onChange={(e) => setSecretValue(e.target.value)}
                  placeholder={t('secret.modal.noteBodyPlaceholder')}
                  className="k-well px-3.5 py-2.5 rounded-[12px] text-[13px] resize-none outline-none"
                />
              ) : (
                <div className="k-well flex items-center gap-1.5 rounded-[12px] px-3.5 h-9.5">
                  <input
                    type={showValue ? 'text' : 'password'}
                    data-testid="secret-value-input"
                    value={secretValue}
                    onChange={(e) => setSecretValue(e.target.value)}
                    placeholder={
                      kind === 'password' ? t('vault.passwordLabel') : t('secret.modal.keyBodyPlaceholder')
                    }
                    className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] k-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowValue((v) => !v)}
                    className="text-[var(--k-ink-muted)] hover:text-[var(--k-ink-primary)] cursor-pointer shrink-0"
                  >
                    {showValue ? <EyeSlash className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* Collapsible 2FA TOTP code field */}
              <div className="k-settings-section overflow-hidden">
                <button
                  type="button"
                  data-testid="secret-totp-toggle"
                  onClick={() => setTotpOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-[12px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldPlus className="w-3.5 h-3.5 text-[var(--k-accent)]" />
                    <span>{t('secret.modal.totpToggle')}</span>
                    {totpPreview ? (
                      <span className="k-mono k-tabular ml-1 px-1.5 py-0.5 rounded-md bg-[var(--k-emerald-soft)] text-[var(--k-emerald)] text-[11px]">
                        {formatTotpCode(totpPreview.code)}
                      </span>
                    ) : null}
                  </span>
                  <CaretDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${totpOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {totpOpen ? (
                    <motion.div
                      key="totp-body"
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={prefersReduced ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="px-3.5 pb-3 pt-1 space-y-2">
                        <input
                          type="text"
                          data-testid="secret-totp-input"
                          value={totpInput}
                          onChange={(e) => setTotpInput(e.target.value)}
                          placeholder={t('secret.modal.totpPlaceholder')}
                          className="k-well w-full h-9 px-3 rounded-[11px] text-[12px] k-mono outline-none"
                        />
                        {trimmedTotp ? (
                          totpPreview ? (
                            <div
                              data-testid="secret-totp-preview"
                              className="flex items-center justify-between gap-2 rounded-[10px] bg-[var(--k-emerald-soft)] px-3 py-1.5"
                            >
                              <span className="text-[11.5px] text-[var(--k-ink-secondary)]">
                                {t('secret.modal.totpCurrent')}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="k-mono k-tabular text-[14px] font-semibold tracking-[0.1em] text-[var(--k-ink-primary)]">
                                  {formatTotpCode(totpPreview.code)}
                                </span>
                                <span className="k-mono k-tabular text-[11px] text-[var(--k-ink-muted)] min-w-[28px] text-right">
                                  {totpPreview.remainingSec} {t('common.secUnit')}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11.5px] text-[var(--k-danger)]">
                              {t('secret.modal.totpInvalid')}
                            </div>
                          )
                        ) : null}
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('secret.modal.commentOptional')}
                className="k-well px-3.5 py-2.5 rounded-[12px] text-[13px] resize-none outline-none"
              />
            </div>
          )}
        </motion.div>

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="k-pill-raised h-9 px-4 rounded-full text-[13px] font-medium text-[var(--k-ink-secondary)] hover:text-[var(--k-ink-primary)] cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            data-testid="secret-submit-btn"
            disabled={saving || (Boolean(trimmedTotp) && !totpValid)}
            className="k-cta-primary h-9 px-5 text-[13px] font-semibold cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-default"
          >
            {t('secret.modal.submit')}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
