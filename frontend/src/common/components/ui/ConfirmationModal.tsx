import React, { useEffect, useRef, useState } from 'react';
import ReactDom from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Trash2,
  AlertTriangle,
  Info,
  X,
  type LucideIcon,
} from 'lucide-react';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import { usePopupStack } from './popupStack';

/**
 * A single, configurable confirmation / status popup used across the platform.
 *
 * It replaces the many hand-written "are you sure?" and "action completed"
 * modals that previously duplicated the same markup and styling. Configure it
 * with props instead of copy-pasting a new modal:
 *
 *  - Success / completion popup (single button):
 *      <ConfirmationModal variant="success" solidIcon title=... confirmLabel=... onClose=... />
 *
 *  - Destructive / confirmation popup (Cancel + confirm button):
 *      <ConfirmationModal variant="danger" title=... confirmLabel=... cancelLabel=...
 *                         onConfirm={...} onClose={...} />
 *
 * The component is meant to be rendered conditionally by the parent
 * (e.g. `{target && <ConfirmationModal ... />}`). It fades itself in on mount
 * and, on close, fades out before invoking `onClose`, mirroring the previous
 * hand-written behaviour.
 */

export type ConfirmationVariant = 'success' | 'danger' | 'warning' | 'info';

interface VariantTokens {
  /** Soft icon badge: tinted background + border + coloured glyph. */
  soft: string;
  /** Solid icon badge: filled brand/status circle + white glyph. */
  solid: string;
  /** Confirm button background. */
  confirmBtn: string;
  /** Button variant used for the confirm action. */
  button: 'primary' | 'danger' | 'warning';
  /** Accent text colour (progress label, warning bar). */
  accent: string;
  /** Progress bar fill colour. */
  bar: string;
  /** Focus ring / border colour for the confirmation input. */
  focus: string;
  defaultIcon: LucideIcon;
}

const VARIANTS: Record<ConfirmationVariant, VariantTokens> = {
  success: {
    soft: 'bg-primary-50 border border-primary/30 text-primary',
    solid: 'bg-primary text-white shadow-md',
    confirmBtn: 'bg-primary hover:bg-primary-hover',
    button: 'primary',
    accent: 'text-primary',
    bar: 'bg-primary',
    focus: 'focus:ring-primary focus:border-primary',
    defaultIcon: Check,
  },
  danger: {
    soft: 'bg-red-50 border border-red-200 text-red-500',
    solid: 'bg-red-500 text-white shadow-md',
    confirmBtn: 'bg-red-500 hover:bg-red-600',
    button: 'danger',
    accent: 'text-red-500',
    bar: 'bg-red-500',
    focus: 'focus:ring-red-500 focus:border-red-500',
    defaultIcon: Trash2,
  },
  warning: {
    soft: 'bg-amber-50 border border-amber-200 text-amber-500',
    solid: 'bg-amber-500 text-white shadow-md',
    confirmBtn: 'bg-amber-500 hover:bg-amber-600',
    button: 'warning',
    accent: 'text-amber-600',
    bar: 'bg-amber-500',
    focus: 'focus:ring-amber-500 focus:border-amber-500',
    defaultIcon: AlertTriangle,
  },
  info: {
    soft: 'bg-blue-50 border border-blue-200 text-blue-500',
    solid: 'bg-blue-500 text-white shadow-md',
    confirmBtn: 'bg-blue-500 hover:bg-blue-600',
    button: 'primary',
    accent: 'text-blue-600',
    bar: 'bg-blue-500',
    focus: 'focus:ring-blue-500 focus:border-blue-500',
    defaultIcon: Info,
  },
};

export interface ConfirmationModalProps {
  /** Called (after the fade-out) when the modal should be removed. */
  onClose: () => void;
  /** Visual/status colour. Defaults to `info`. */
  variant?: ConfirmationVariant;
  /** Override the default variant icon. Pass a rendered node. */
  icon?: React.ReactNode;
  /** Render a filled status circle with a white glyph (used for completion popups). */
  solidIcon?: boolean;
  title: React.ReactNode;
  message?: React.ReactNode;
  /** Optional secondary detail line (e.g. the affected user's email). */
  detail?: React.ReactNode;
  /** Optional amber warning banner shown above the actions. */
  warning?: React.ReactNode;
  /** Confirm / primary button label. */
  confirmLabel: string;
  /**
   * Action run when the primary button is pressed. If omitted the button just
   * closes the modal (acknowledge-only success popups).
   */
  onConfirm?: () => void | Promise<void>;
  /** Cancel button label. Omit for a single-button (acknowledge) popup. */
  cancelLabel?: string;
  /** Accessible label for the close button. */
  closeLabel?: string;
  /** Label shown on the confirm button while `onConfirm` is running. */
  loadingLabel?: string;
  /**
   * When set, the confirm button starts a hold-to-confirm countdown of this
   * many ms (with a progress bar the user can still cancel) before running
   * `onConfirm`.
   */
  confirmHoldMs?: number;
  /** Label shown next to the progress bar during the hold countdown. */
  holdingLabel?: React.ReactNode;
  /** When set, the user must type this word before the confirm button enables. */
  requireConfirmationText?: string;
  /** Prompt rendered above the type-to-confirm input. */
  confirmationPrompt?: React.ReactNode;
  /** Message shown when the typed text does not match. */
  confirmationMismatch?: string;
  /** Placeholder for the type-to-confirm input. */
  confirmationPlaceholder?: string;
  /** Close automatically after `onConfirm` resolves. Defaults to true. */
  closeOnConfirm?: boolean;
  /** Keeps the confirm button disabled from outside, for example while something is still being looked up. */
  disableConfirm?: boolean;
  /** Tailwind z-index class for the overlay. Defaults to `z-[10000]` so it
   *  dims over the sidebar (`z-501`). */
  zIndexClassName?: string;
  /** Tailwind max-width class for the card. Defaults to `max-w-[440px]`.
   *  Widen it when passing rich `children` (e.g. an affected-resources table). */
  maxWidthClassName?: string;
  /**
   * Extra body content rendered full-width (left-aligned) between the
   * message/warning and the confirm input/actions — e.g. a table of the
   * resources a delete will affect. Keeps unique per-flow content in the flow
   * while the confirm scaffolding stays in this shared component.
   */
  children?: React.ReactNode;
  /** data-testid for the modal card container. */
  dataTestId?: string;
  /** data-testid for the type-to-confirm input. */
  confirmInputTestId?: string;
  /** data-testid for the confirm / primary button. */
  confirmButtonTestId?: string;
  /** data-testid for the cancel button. */
  cancelButtonTestId?: string;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  onClose,
  variant = 'info',
  icon,
  solidIcon = false,
  title,
  message,
  detail,
  warning,
  confirmLabel,
  onConfirm,
  cancelLabel,
  closeLabel,
  loadingLabel,
  confirmHoldMs,
  holdingLabel,
  requireConfirmationText,
  confirmationPrompt,
  confirmationMismatch,
  confirmationPlaceholder,
  closeOnConfirm = true,
  disableConfirm = false,
  zIndexClassName = 'z-[10000]',
  maxWidthClassName = 'max-w-[440px]',
  children,
  dataTestId,
  confirmInputTestId,
  confirmButtonTestId,
  cancelButtonTestId,
}) => {
  const tokens = VARIANTS[variant];
  const { t } = useTranslation();
  const closeName = closeLabel ?? t('common.close');

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [typed, setTyped] = useState('');
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Portal target is only available on the client.
  useEffect(() => setMounted(true), []);

  // Fade in on mount.
  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    []
  );

  // Only the popup on top answers Escape: this one may sit over a wizard.
  const claimEscape = usePopupStack(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && claimEscape(e)) requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const busy = submitting || holding;

  const requestClose = () => {
    if (busy) return;
    setVisible(false);
    setTimeout(onClose, 200);
  };

  const runConfirm = async () => {
    if (!onConfirm) {
      requestClose();
      return;
    }
    try {
      setSubmitting(true);
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
    if (closeOnConfirm) {
      setVisible(false);
      setTimeout(onClose, 200);
    }
  };

  const cancelHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    setHolding(false);
    setProgress(0);
  };

  const startHold = () => {
    setHolding(true);
    setProgress(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setProgress(100));
    });
    holdTimer.current = setTimeout(async () => {
      setHolding(false);
      await runConfirm();
    }, confirmHoldMs);
  };

  const confirmDisabled =
    submitting ||
    disableConfirm ||
    (requireConfirmationText != null &&
      typed.trim().toLowerCase() !==
        requireConfirmationText.trim().toLowerCase());

  const handleConfirmClick = () => {
    if (confirmDisabled) return;
    if (confirmHoldMs && confirmHoldMs > 0) {
      startHold();
    } else {
      runConfirm();
    }
  };

  const handleBackdropClick = () => {
    if (holding) {
      cancelHold();
      return;
    }
    requestClose();
  };

  const DefaultIcon = tokens.defaultIcon;
  const renderedIcon = icon ?? (
    <DefaultIcon
      className={solidIcon ? 'w-7 h-7' : 'w-6 h-6'}
      strokeWidth={2.2}
    />
  );

  const typeMismatch =
    requireConfirmationText != null &&
    typed.length > 0 &&
    typed.trim().toLowerCase() !== requireConfirmationText.trim().toLowerCase();

  const modal = (
    <div
      className={`fixed inset-0 ${zIndexClassName} flex items-center justify-center px-4 transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={handleBackdropClick}
      />
      <div
        data-testid={dataTestId}
        className={`relative bg-white rounded-2xl shadow-xl w-full ${maxWidthClassName} overflow-hidden transition-transform duration-200 ${
          visible ? 'translate-y-0' : 'translate-y-3'
        }`}
      >
        <Button
          variant="ghost"
          size="sm"
          icon={X}
          onClick={requestClose}
          disabled={busy}
          className="absolute top-3.5 right-3.5"
          aria-label={closeName}
          title={closeName}
        />
        <div className="flex flex-col items-center px-8 pt-8 pb-7 text-center">
          <div
            className={`${
              solidIcon ? 'w-16 h-16 mb-5' : 'w-14 h-14 mb-4'
            } rounded-full flex items-center justify-center ${
              solidIcon ? tokens.solid : tokens.soft
            }`}
          >
            {renderedIcon}
          </div>

          <h2 className="text-[18px] font-semibold text-gray-900 mb-2">
            {title}
          </h2>

          {message != null && (
            <p className="text-[13.5px] text-gray-500 leading-relaxed">
              {message}
            </p>
          )}

          {detail != null && (
            <p className="text-[12.5px] text-gray-400 mt-1 break-all">
              {detail}
            </p>
          )}

          {warning != null && (
            <div className="w-full mt-4 flex items-start gap-2.5 px-3.5 py-2.5 bg-orange-50 border border-orange-200 rounded-lg text-left">
              <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
              <p className="text-[12.5px] text-orange-800 leading-5">
                {warning}
              </p>
            </div>
          )}

          {children != null && (
            <div className="w-full mt-4 text-left">{children}</div>
          )}

          {requireConfirmationText != null && (
            <div className="w-full mt-4 text-left">
              {confirmationPrompt != null && (
                <p className="text-[12.5px] text-gray-500 leading-5 mb-1.5">
                  {confirmationPrompt}
                </p>
              )}
              <Input
                type="text"
                value={typed}
                autoFocus
                data-testid={confirmInputTestId}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmClick();
                }}
                placeholder={confirmationPlaceholder ?? requireConfirmationText}
                inputClassName={`h-[42px] ${tokens.focus}`}
              />
              {typeMismatch && confirmationMismatch && (
                <p className="mt-1.5 text-[12px] text-red-500">
                  {confirmationMismatch}
                </p>
              )}
            </div>
          )}

          {holding ? (
            <div className="w-full mt-7 space-y-3">
              {holdingLabel != null && (
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-[12.5px] font-medium ${tokens.accent}`}
                  >
                    {holdingLabel}
                  </span>
                </div>
              )}
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${tokens.bar}`}
                  style={{
                    width: `${progress}%`,
                    transition:
                      progress === 100
                        ? `width ${confirmHoldMs}ms linear`
                        : 'none',
                  }}
                />
              </div>
              <Button
                variant="neutral"
                size="lg"
                onClick={cancelHold}
                className="w-full mt-1"
              >
                {cancelLabel ?? 'Cancel'}
              </Button>
            </div>
          ) : (
            <div className="flex gap-3 w-full mt-7">
              {cancelLabel != null && (
                <Button
                  variant="neutral"
                  size="lg"
                  data-testid={cancelButtonTestId}
                  onClick={requestClose}
                  disabled={submitting}
                  className="flex-1"
                >
                  {cancelLabel}
                </Button>
              )}
              <Button
                variant={tokens.button}
                size="lg"
                data-testid={confirmButtonTestId}
                onClick={handleConfirmClick}
                disabled={confirmDisabled}
                className="flex-1"
              >
                {submitting && loadingLabel ? loadingLabel : confirmLabel}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (!mounted) return null;
  return ReactDom.createPortal(modal, document.body);
};

export default ConfirmationModal;
