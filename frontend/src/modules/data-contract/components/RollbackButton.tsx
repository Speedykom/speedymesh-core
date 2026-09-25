import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useRollbackDataContractMutation } from '../data-contract';
import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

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
  const [rollbackError, setRollbackError] = useState<string | null>(null);
  const [rollbackContract] = useRollbackDataContractMutation();
  const { t } = useTranslation();

  const handleRollback = async () => {
    try {
      await rollbackContract({ id: contractId, versionId }).unwrap();
      setShowConfirmation(false);
      setRolledBack(true);
      onSuccess?.();
    } catch {
      setRollbackError(t('dataContract.rollback.errorMessage'));
    }
  };

  return (
    <>
      {/* Trigger button — styled by parent, exposed as a plain button */}
      <Button
        variant="secondary"
        size="sm"
        icon={RotateCcw}
        onClick={() => {
          setRollbackError(null);
          setShowConfirmation(true);
        }}
        data-testid="dc-rollback-open"
      >
        {t('dataContract.rollback.buttonText')}
      </Button>

      {showConfirmation && (
        <ConfirmationModal
          variant="warning"
          icon={<RotateCcw className="w-6 h-6" strokeWidth={2.2} />}
          title={t('dataContract.rollback.confirmTitle')}
          message={
            <>
              {t('dataContract.rollback.confirmMessage')}{' '}
              <span className="font-semibold text-ink">{contractName}</span>{' '}
              {t('dataContract.rollback.toVersion')}{' '}
              <span className="font-semibold text-ink">{versionLabel}</span>.
            </>
          }
          warning={t('dataContract.rollback.warningUndo')}
          requireConfirmationText="rollback"
          confirmationPrompt={
            <>
              {t('dataContract.rollback.typeToConfirm')}{' '}
              <span className="font-bold text-ink">&quot;rollback&quot;</span>{' '}
              {t('dataContract.rollback.toConfirmSuffix')}
            </>
          }
          confirmationMismatch={t('dataContract.rollback.inputMismatch')}
          confirmationPlaceholder="rollback"
          confirmLabel={t('dataContract.rollback.confirmButton')}
          cancelLabel={t('buttons.cancel')}
          onConfirm={handleRollback}
          closeOnConfirm={false}
          onClose={() => setShowConfirmation(false)}
          dataTestId="dc-rollback-dialog"
          confirmInputTestId="dc-rollback-input"
          confirmButtonTestId="dc-rollback-confirm"
          cancelButtonTestId="dc-rollback-cancel"
        >
          {rollbackError && (
            <InlineAlert
              variant="error"
              message={rollbackError}
              onDismiss={() => setRollbackError(null)}
              data-testid="dc-rollback-error"
            />
          )}
        </ConfirmationModal>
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
