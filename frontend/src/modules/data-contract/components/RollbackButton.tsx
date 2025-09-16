import React, { useState, Fragment } from 'react';
import { Button } from '@tremor/react';
import { Dialog, Transition } from '@headlessui/react';
import { useRollbackDataContractMutation } from '../data-contract';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

interface RollbackButtonProps {
  contractId: string;
  versionId: string | null;
  contractName: string;
  onSuccess?: () => void;
}

export function RollbackButton({
  contractId,
  versionId,
  contractName,
  onSuccess,
}: RollbackButtonProps) {
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [rollbackContract] = useRollbackDataContractMutation();
  const { t } = useTranslation();

  const handleRollback = async () => {
    try {
      await rollbackContract({
        id: contractId,
        versionId,
      }).unwrap();
      setShowConfirmation(false);
      toast.success(
        t('dataContract.rollback.successMessage', { contractName })
      );
      onSuccess?.();
    } catch (error) {
      toast.error(t('dataContract.rollback.errorMessage'));
    }
  };
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setShowConfirmation(true)}
        data-testid="dc-rollback-open"
      >
        {t('dataContract.rollback.buttonText')}
      </Button>

      <Transition show={showConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-10 overflow-y-auto"
          onClose={() => setShowConfirmation(false)}
        >
          <div className="min-h-screen px-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Dialog.Overlay className="fixed inset-0 bg-black opacity-30" />
            </Transition.Child>

            <span
              className="inline-block h-screen align-middle"
              aria-hidden="true"
            >
              &#8203;
            </span>
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <div
                className="inline-block w-full max-w-md p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-2xl"
                data-testid="dc-rollback-dialog"
              >
                <Dialog.Title
                  as="h3"
                  className="text-lg font-medium leading-6 text-gray-900"
                >
                  {t('dataContract.rollback.confirmTitle')}
                </Dialog.Title>
                <div className="mt-2">
                  <p className="text-sm text-gray-500">
                    {t('dataContract.rollback.confirmMessage')}
                  </p>
                </div>
                <div className="mt-4 space-x-2">
                  <Button
                    className="bg-primary border-0"
                    onClick={handleRollback}
                    data-testid="dc-rollback-confirm"
                  >
                    {t('dataContract.rollback.confirmButton')}
                  </Button>
                  <Button
                    className="bg-gray-200 text-primary hover:text-white border-0"
                    onClick={() => setShowConfirmation(false)}
                    data-testid="dc-rollback-cancel"
                  >
                    {t('dataContract.rollback.cancelButton')}
                  </Button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </>
  );
}
