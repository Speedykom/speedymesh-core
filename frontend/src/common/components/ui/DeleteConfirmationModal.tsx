import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface DeleteConfirmationModalProps {
  /** What is being deleted, as a title: "Delete Data Product". */
  title: string;
  /** The name of the thing being deleted, shown under the title. */
  itemName?: string;
  /** One sentence on what deleting does. */
  warning?: ReactNode;
  /** True while something that affects the choice is still being looked up (for example the charts that use a product). Shows a small line and keeps Delete disabled. */
  checking?: boolean;
  /** What is being looked up: "Checking which charts use this data product…". */
  checkingLabel?: string;
  /** Defaults to "Delete". */
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  /** What deleting affects, such as a table of charts or process chains. */
  children?: ReactNode;
  dataTestId?: string;
  confirmInputTestId?: string;
  confirmButtonTestId?: string;
  cancelButtonTestId?: string;
}

/**
 * The one popup for deleting something that has to be confirmed by typing a
 * word. Every such delete uses it, so they all look and read the same: a
 * title, the name of the thing, one warning, what it affects, then the word to
 * type. The width is fixed so they never differ.
 */
export default function DeleteConfirmationModal({
  title,
  itemName,
  warning,
  checking = false,
  checkingLabel,
  confirmLabel,
  onConfirm,
  onClose,
  children,
  dataTestId,
  confirmInputTestId,
  confirmButtonTestId,
  cancelButtonTestId,
}: DeleteConfirmationModalProps) {
  const { t } = useTranslation();
  const word = t('common.deleteConfirm.word');

  return (
    <ConfirmationModal
      variant="danger"
      maxWidthClassName="max-w-[560px]"
      title={title}
      detail={itemName}
      warning={warning}
      requireConfirmationText={word}
      confirmationPrompt={
        <>
          {t('common.deleteConfirm.type')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{word}&quot;
          </span>{' '}
          {t('common.deleteConfirm.toConfirm')}
        </>
      }
      confirmationPlaceholder={word}
      confirmationMismatch={t('common.deleteConfirm.mismatch', { word })}
      confirmLabel={confirmLabel ?? t('buttons.delete')}
      cancelLabel={t('buttons.cancel')}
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
