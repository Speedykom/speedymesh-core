import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import type { Publication } from '../interface';

interface RequestChangesModalProps {
  publication: Publication;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void> | void;
}

// Mirrors RejectPublicationModal's shape — same pattern, different outcome:
// this sends the publication back to the drafter (CHANGES_REQUESTED)
// instead of a terminal rejection.
export function RequestChangesModal({
  publication,
  onClose,
  onSubmit,
}: RequestChangesModalProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <ConfirmationModal
      variant="warning"
      title={t('dataspace.teamApprovals.requestChangesModal.title')}
      message={t('dataspace.teamApprovals.requestChangesModal.message', {
        name: publication.dataProductName,
      })}
      confirmLabel={t('dataspace.teamApprovals.requestChangesModal.submit')}
      cancelLabel={t('dataspace.teamApprovals.requestChangesModal.cancel')}
      loadingLabel={t('dataspace.teamApprovals.requestChangesModal.submitting')}
      closeOnConfirm={false}
      onClose={onClose}
      onConfirm={async () => {
        if (!reason.trim()) {
          setError(
            t('dataspace.teamApprovals.requestChangesModal.reasonRequired')
          );
          return;
        }
        setError(null);
        await onSubmit(reason.trim());
      }}
    >
      <Textarea
        label={t('dataspace.teamApprovals.requestChangesModal.reasonLabel')}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          if (error) setError(null);
        }}
        rows={4}
        placeholder={t(
          'dataspace.teamApprovals.requestChangesModal.placeholder'
        )}
        error={error ?? undefined}
      />
    </ConfirmationModal>
  );
}
