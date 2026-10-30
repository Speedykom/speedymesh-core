import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Textarea from '@/common/components/ui/Textarea/Textarea';

interface RejectPublicationModalProps {
  publication: { dataProductName: string };
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void> | void;
  // The backend's message for the reason field, after a 400.
  reasonError?: string;
  // Why the last attempt wasn't recorded, if it wasn't.
  error?: ReactNode;
}

export function RejectPublicationModal({
  publication,
  onClose,
  onSubmit,
  reasonError,
  error: decisionError,
}: RejectPublicationModalProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <ConfirmationModal
      variant="danger"
      title={t('dataspace.approvals.rejectModal.title')}
      message={t('dataspace.approvals.rejectModal.message', {
        name: publication.dataProductName,
      })}
      confirmLabel={t('dataspace.approvals.rejectModal.submit')}
      cancelLabel={t('dataspace.approvals.rejectModal.cancel')}
      loadingLabel={t('dataspace.approvals.rejectModal.submitting')}
      closeOnConfirm={false}
      onClose={onClose}
      onConfirm={async () => {
        if (!reason.trim()) {
          setError(t('dataspace.approvals.rejectModal.reasonRequired'));
          return;
        }
        setError(null);
        await onSubmit(reason.trim());
      }}
    >
      <Textarea
        label={t('dataspace.approvals.rejectModal.reasonLabel')}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          if (error) setError(null);
        }}
        rows={4}
        placeholder={t('dataspace.approvals.rejectModal.placeholder')}
        error={error ?? reasonError}
      />
      {decisionError && <div className="mt-3">{decisionError}</div>}
    </ConfirmationModal>
  );
}
