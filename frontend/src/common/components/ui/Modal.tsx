import React, { ReactNode, useId, useRef, useEffect, useState } from 'react';
import ReactDom from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import { InModalContext } from './modalContext';
import { usePopupStack } from './popupStack';
import { useBodyScrollLock } from './bodyScrollLock';

export type ModalSize = 'sm' | 'md' | 'lg' | 'wide';
export type ModalTone = 'default' | 'danger';

export const MODAL_WIDTHS: Record<ModalSize, string> = {
  sm: '440px',
  md: '560px',
  lg: '720px',
  wide: '1040px',
};

interface ModalProps {
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  title?: string | React.ReactNode;
  subtitle?: string;
  closeOnEscape?: boolean;
  closeOnOverlayClick?: boolean;
  closeOnCloseButton?: boolean;
  /** Named width: `sm` for short forms and messages, `md` (default) for the usual popup, `lg` for forms and lists, `wide` for tables and logs. */
  size?: ModalSize;
  /** An exact width, for the rare popup the named sizes do not fit. Wins over `size`. */
  maxWidth?: string;
  /** `danger` tints the header red, for the step where something is about to be removed or revoked. The subtitle then reads as a short warning label. */
  tone?: ModalTone;
  /** A leading visual in the header, such as an avatar or a warning badge. */
  icon?: ReactNode;
  /** Something small beside the close button, such as a status pill. */
  headerExtra?: ReactNode;
  height?: string;
  footer?: ReactNode;
  customHeader?: ReactNode;
  /** Fixed content between the header and the scrolling body, such as a step bar. */
  belowHeader?: ReactNode;
  /** Names the dialog when a `customHeader` replaces the title. */
  'aria-label'?: string;
  'data-testid'?: string;
  /** Test id for the close button in the header. */
  closeTestId?: string;
  /** Moves the window to the left on wide screens, so the guided tour's card
   * fits next to it instead of covering it; on narrower screens the card sits
   * at the bottom and the window keeps its height free (SPEED-2095). */
  dockedForTour?: boolean;
}

const Portal = ({ children }: { children: ReactNode }) => {
  return ReactDom.createPortal(children, document.body);
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"]):not([data-modal-sentinel])';

const Modal: React.FC<ModalProps> = ({
  children,
  isOpen,
  onClose,
  title,
  subtitle,
  closeOnEscape = true,
  closeOnOverlayClick = true,
  closeOnCloseButton = true,
  size = 'md',
  maxWidth,
  tone = 'default',
  icon,
  headerExtra,
  height,
  footer,
  customHeader,
  belowHeader,
  dockedForTour = false,
  'aria-label': ariaLabel,
  'data-testid': dataTestId,
  closeTestId,
}) => {
  const [mounted, setMounted] = useState(isOpen);
  const [visible, setVisible] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const { t } = useTranslation();

  // Reacts only to the real isOpen prop — never fades itself out
  // optimistically on Escape/backdrop, so a consumer that refuses to close
  // (e.g. mid-upload) simply keeps the dialog fully visible and interactive.
  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    } else {
      setVisible(false);
      const timer = setTimeout(() => setMounted(false), 200);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Held while open and released on close or on unmount, whichever comes
  // first, so a consumer that keeps the Modal mounted while closed (the search
  // palette) does not leave the page unscrollable.
  useBodyScrollLock(isOpen);

  // Only the popup on top answers Escape. One that does not close on Escape
  // (it is saving) still takes the press, so the popup under it stays open too.
  const claimEscape = usePopupStack(isOpen);
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !claimEscape(e)) return;
      if (closeOnEscape) onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [closeOnEscape, onClose, isOpen, claimEscape]);

  // Focus management: move focus into the dialog on open, and restore focus
  // to whatever triggered it on close. Trapping Tab itself is done with
  // sentinel elements below rather than intercepting keydown, since native
  // Tab-order changes aren't reliably interceptable that way (e.g. inputs
  // rendered by third-party libraries like react-dropzone).
  useEffect(() => {
    if (!isOpen) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;

    const node = modalRef.current;
    const focusFirst = () => {
      const focusable = node?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      (focusable?.[0] ?? node)?.focus();
    };
    const id = requestAnimationFrame(focusFirst);

    return () => {
      cancelAnimationFrame(id);
      previouslyFocused.current?.focus?.();
    };
  }, [isOpen]);

  const focusLast = () => {
    const focusable =
      modalRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (!focusable?.length) return;
    focusable[focusable.length - 1].focus();
  };

  const focusFirstInside = () => {
    const focusable =
      modalRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    focusable?.[0]?.focus();
  };

  if (!mounted) return null;

  return (
    <Portal>
      <div
        className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 py-6 transition-opacity duration-200 ${dockedForTour ? 'max-lg:pb-[calc(var(--tour-card-height,0px)+2.25rem)] lg:justify-start lg:pl-8 lg:pr-[376px]' : ''} ${visible ? 'opacity-100' : 'opacity-0'}`}
      >
        <div
          className="absolute inset-0 bg-black/30 backdrop-blur-sm"
          onClick={closeOnOverlayClick ? onClose : undefined}
        />
        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={!customHeader && title ? titleId : undefined}
          aria-label={ariaLabel}
          data-testid={dataTestId}
          className={`relative bg-white rounded-2xl shadow-xl w-full flex flex-col transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
          style={{
            maxWidth: maxWidth ?? MODAL_WIDTHS[size],
            // Never taller than the room the overlay leaves (less on a narrow
            // screen while the tour's card sits below the window).
            maxHeight: 'min(calc(100vh - 3rem), 100%)',
            ...(height ? { height } : {}),
          }}
        >
          {/* Focus-trap sentinels: reaching either end via Tab loops back
              inside the dialog instead of escaping to the page behind it. */}
          <div
            tabIndex={0}
            data-modal-sentinel
            onFocus={focusLast}
            style={{ position: 'fixed', width: 1, height: 1, opacity: 0 }}
          />

          {customHeader || (
            <div
              className={`px-6 pt-6 pb-4 border-b flex-shrink-0 rounded-t-2xl overflow-hidden ${tone === 'danger' ? 'bg-red-50 border-red-100' : 'bg-white border-gray-100'}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {icon}
                  <div className="min-w-0">
                    <h2
                      id={titleId}
                      className="text-[18px] font-semibold text-gray-900 leading-tight"
                    >
                      {title}
                    </h2>
                    {subtitle && (
                      <p
                        className={
                          tone === 'danger'
                            ? 'text-[11px] font-bold text-red-600 uppercase tracking-widest mt-1'
                            : 'text-[13.5px] text-gray-500 mt-1'
                        }
                      >
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {headerExtra}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={X}
                    aria-label={t('common.close')}
                    title={t('common.close')}
                    onClick={closeOnCloseButton ? onClose : undefined}
                    disabled={!closeOnCloseButton}
                    data-testid={closeTestId}
                    data-entity-action="close"
                    className="mt-0.5"
                  />
                </div>
              </div>
            </div>
          )}

          {belowHeader}

          <div className="px-6 py-5 overflow-y-auto flex-1 min-h-0">
            <InModalContext.Provider value>{children}</InModalContext.Provider>
          </div>

          {footer && (
            <div className="px-6 pb-6 pt-4 border-t border-gray-100 flex items-center justify-end gap-3 flex-shrink-0 rounded-b-2xl bg-white overflow-hidden">
              {footer}
            </div>
          )}

          <div
            tabIndex={0}
            data-modal-sentinel
            onFocus={focusFirstInside}
            style={{ position: 'fixed', width: 1, height: 1, opacity: 0 }}
          />
        </div>
      </div>
    </Portal>
  );
};

export default Modal;
