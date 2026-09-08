import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useRollbackDataContractMutation } from '../data-contract';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface RollbackButtonProps {
  contractId: string;
  versionId: string | null;
  contractName: string;
  versionLabel: string;
  onSuccess?: () => void;
}

export function RollbackButton({
  contractId,
  versionId,
  contractName,
  versionLabel,
  onSuccess,
}: RollbackButtonProps) {
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [rolledBack, setRolledBack] = useState(false);
  const [rollbackContract] = useRollbackDataContractMutation();
  const { t } = useTranslation();

  const handleRollback = async () => {
    try {
      await rollbackContract({ id: contractId, versionId }).unwrap();
      setShowConfirmation(false);
      setRolledBack(true);
      onSuccess?.();
    } catch {
      toast.error(t('dataContract.rollback.errorMessage'));
    }
  };

  return (
    <>
      {/* Trigger button — styled by parent, exposed as a plain button */}
      <button
        onClick={() => setShowConfirmation(true)}
        className="inline-flex items-center gap-1.5 h-8 px-3 border border-[#EBE6E8] rounded-[6px] text-[13px] font-medium text-primary bg-white hover:bg-[#f0fdf4] hover:border-primary transition-colors"
        data-testid="dc-rollback-open"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {t('dataContract.rollback.buttonText')}
      </button>

      {showConfirmation && (
        <ConfirmationModal
          variant="warning"
          icon={<RotateCcw className="w-6 h-6" strokeWidth={2.2} />}
          title={t('dataContract.rollback.confirmTitle')}
          message={
            <>
              {t('dataContract.rollback.confirmMessage')}{' '}
              <span className="font-semibold text-[#0B0B0B]">
                {contractName}
              </span>{' '}
              {t('dataContract.rollback.toVersion')}{' '}
              <span className="font-semibold text-[#0B0B0B]">
                {versionLabel}
              </span>
              .
            </>
          }
          warning={t('dataContract.rollback.warningUndo')}
          requireConfirmationText="rollback"
          confirmationPrompt={
            <>
              {t('dataContract.rollback.typeToConfirm')}{' '}
              <span className="font-bold text-[#0B0B0B]">
                &quot;rollback&quot;
              </span>{' '}
              {t('dataContract.rollback.toConfirmSuffix')}
            </>
          }
          confirmationMismatch={t('dataContract.rollback.inputMismatch')}
          confirmationPlaceholder="rollback"
          confirmLabel={t('dataContract.rollback.confirmButton')}
          cancelLabel={t('dataContract.rollback.cancelButton')}
          onConfirm={handleRollback}
          closeOnConfirm={false}
          onClose={() => setShowConfirmation(false)}
          dataTestId="dc-rollback-dialog"
          confirmInputTestId="dc-rollback-input"
          confirmButtonTestId="dc-rollback-confirm"
          cancelButtonTestId="dc-rollback-cancel"
        />
      )}

      {rolledBack && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('dataContract.rollback.successTitle')}
          message={t('dataContract.rollback.successMessage', { contractName })}
          detail={versionLabel}
          confirmLabel={t('buttons.close')}
          onClose={() => setRolledBack(false)}
        />
      )}
    </>
  );
}
