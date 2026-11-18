import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal, {
  type ConfirmationVariant,
} from '@/common/components/ui/ConfirmationModal';

interface TypeToConfirmModalProps {
  /** What is about to happen, as a title: "Delete Data Product". */
  title: string;
  /** The thing it is about, shown under the title: a name or an email. */
  itemName?: string;
  /** What will happen, in a sentence (it may name the thing). */
  message?: ReactNode;
  /** One warning sentence, such as "This action cannot be undone." */
  warning?: ReactNode;
  /** The word to type. Defaults to the word for "delete" in the person's language. It is always shown in capitals, and typing it in any letter case works. */
  word?: string;
  /** Defaults to `danger`. */
  variant?: ConfirmationVariant;
  /** Replaces the icon of the variant. */
  icon?: ReactNode;
  /** True while something that affects the choice is still being looked up (for example the charts that use a product). Shows a small line and keeps the confirm button disabled. */
  checking?: boolean;
  /** What is being looked up: "Checking which charts use this data product…". */
  checkingLabel?: string;
  /** Defaults to "Delete". */
  confirmLabel?: string;
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  /** Set to false to keep the popup open after confirming, for example to show an error. */
  closeOnConfirm?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  /** What the action affects, such as a table of charts, or an error. */
  children?: ReactNode;
  dataTestId?: string;
  confirmInputTestId?: string;
  confirmButtonTestId?: string;
  cancelButtonTestId?: string;
}

/**
 * The one popup for an action that has to be confirmed by typing a word:
 * deleting something, removing or suspending a tenant, disabling an account,
 * rolling back a contract. Every such action uses it, so they all look and
 * read the same: a title, the thing or a sentence about it, one warning, what
 * it affects, then the word to type, always in capitals. The width is fixed so
 * they never differ.
 */
export default function TypeToConfirmModal({
  title,
  itemName,
  message,
  warning,
  word,
  variant = 'danger',
  icon,
  checking = false,
  checkingLabel,
  confirmLabel,
  cancelLabel,
  closeOnConfirm,
  onConfirm,
  onClose,
  children,
  dataTestId,
  confirmInputTestId,
  confirmButtonTestId,
  cancelButtonTestId,
}: TypeToConfirmModalProps) {
  const { t } = useTranslation();
  const shownWord = (
    word ?? t('common.typeToConfirm.deleteWord')
  ).toUpperCase();

  return (
    <ConfirmationModal
      variant={variant}
      icon={icon}
      maxWidthClassName="max-w-[560px]"
      title={title}
      detail={itemName}
      message={message}
      warning={warning}
      requireConfirmationText={shownWord}
      confirmationPrompt={
        <>
          {t('common.typeToConfirm.type')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{shownWord}&quot;
          </span>{' '}
          {t('common.typeToConfirm.toConfirm')}
        </>
      }
      confirmationPlaceholder={shownWord}
      confirmationMismatch={t('common.typeToConfirm.mismatch', {
        word: shownWord,
      })}
      confirmLabel={confirmLabel ?? t('buttons.delete')}
      cancelLabel={cancelLabel ?? t('buttons.cancel')}
      closeOnConfirm={closeOnConfirm}
      disableConfirm={checking}
      onConfirm={onConfirm}
      onClose={onClose}
      dataTestId={dataTestId}
      confirmInputTestId={confirmInputTestId}
      confirmButtonTestId={confirmButtonTestId}
      cancelButtonTestId={cancelButtonTestId}
    >
      {checking && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-[13px] text-gray-500"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {checkingLabel}
        </p>
      )}
      {children}
    </ConfirmationModal>
  );
}
