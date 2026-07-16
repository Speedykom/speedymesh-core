import React, { useState, Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { RotateCcw } from 'lucide-react';
import { useRollbackDataContractMutation } from '../data-contract';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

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
  const [rollbackInput, setRollbackInput] = useState('');
  const [rollbackContract] = useRollbackDataContractMutation();
  const { t } = useTranslation();

  const canRollback = rollbackInput.toLowerCase() === 'rollback';

  const openDialog = () => {
    setRollbackInput('');
    setShowConfirmation(true);
  };
  const closeDialog = () => {
    setRollbackInput('');
    setShowConfirmation(false);
  };

  const handleRollback = async () => {
    if (!canRollback) return;
    try {
      await rollbackContract({ id: contractId, versionId }).unwrap();
      closeDialog();
      toast.success(
        t('dataContract.rollback.successMessage', { contractName })
      );
      onSuccess?.();
    } catch {
      toast.error(t('dataContract.rollback.errorMessage'));
    }
  };

  return (
    <>
      {/* Trigger button — styled by parent, exposed as a plain button */}
      <button
        onClick={openDialog}
        className="inline-flex items-center gap-1.5 h-8 px-3 border border-[#EBE6E8] rounded-[6px] text-[13px] font-medium text-[#56A09A] bg-white hover:bg-[#f0fdf4] hover:border-[#56A09A] transition-colors"
        data-testid="dc-rollback-open"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {t('dataContract.rollback.buttonText')}
      </button>

      {/* Enhanced confirmation dialog */}
      <Transition show={showConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-[10000] overflow-y-auto"
          onClose={closeDialog}
        >
          <div className="min-h-screen px-4 flex items-center justify-center">
            {/* Backdrop */}
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Dialog.Overlay className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" />
            </Transition.Child>

            {/* Panel */}
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <div
                className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 flex flex-col items-center text-center"
                data-testid="dc-rollback-dialog"
              >
                {/* Icon */}
                <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mb-5">
                  <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
                    <RotateCcw className="w-5 h-5 text-amber-600" />
                  </div>
                </div>

                {/* Title */}
                <Dialog.Title
                  as="h3"
                  className="text-[20px] font-bold text-[#0B0B0B] mb-2"
                >
                  {t('dataContract.rollback.confirmTitle')}
                </Dialog.Title>

                {/* Subtitle */}
                <p className="text-[14px] text-[#717171] leading-6 mb-6">
                  {t('dataContract.rollback.confirmMessage') ||
                    'This will restore'}{' '}
                  <span className="font-semibold text-[#0B0B0B]">
                    {contractName}
                  </span>{' '}
                  {t('dataContract.rollback.toVersion') || 'to version'}{' '}
                  <span className="font-semibold text-[#0B0B0B]">
                    {versionLabel}
                  </span>
                  .{' '}
                  <span className="font-semibold text-[#0B0B0B]">
                    {t('dataContract.rollback.warningUndo') ||
                      'Changes after this version will be lost.'}
                  </span>
                </p>

                {/* Type-to-confirm input */}
                <div className="w-full mb-6 text-left">
                  <label className="block text-[13px] font-medium text-[#717171] mb-1.5">
                    {t('dataContract.rollback.typeToConfirm') || 'Type'}{' '}
                    <span className="font-bold text-[#0B0B0B]">
                      &quot;rollback&quot;
                    </span>{' '}
                    {t('dataContract.rollback.toConfirmSuffix') ||
                      'to confirm.'}
                  </label>
                  <input
                    type="text"
                    value={rollbackInput}
                    onChange={(e) => setRollbackInput(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && canRollback && handleRollback()
                    }
                    placeholder="rollback"
                    autoFocus
                    className="w-full h-[42px] px-3 border border-[#EBE6E8] rounded-[8px] text-[14px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-400 transition-colors"
                    data-testid="dc-rollback-input"
                  />
                  {rollbackInput.length > 0 && !canRollback && (
                    <p className="mt-1.5 text-[12px] text-amber-600">
                      {t('dataContract.rollback.inputMismatch') ||
                        "Please type 'rollback' to confirm."}
                    </p>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex w-full gap-3">
                  <button
                    type="button"
                    onClick={closeDialog}
                    className="flex-1 h-[42px] border border-[#EBE6E8] rounded-[8px] text-[14px] font-medium text-[#717171] hover:bg-gray-50 transition-colors"
                    data-testid="dc-rollback-cancel"
                  >
                    {t('dataContract.rollback.cancelButton')}
                  </button>
                  <button
                    type="button"
                    onClick={handleRollback}
                    disabled={!canRollback}
                    className="flex-1 h-[42px] bg-[#56A09A] hover:bg-[#4a908a] disabled:bg-[#56A09A]/30 disabled:cursor-not-allowed text-white rounded-[8px] text-[14px] font-medium transition-colors flex items-center justify-center gap-2"
                    data-testid="dc-rollback-confirm"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t('dataContract.rollback.confirmButton')}
                  </button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </>
  );
}
