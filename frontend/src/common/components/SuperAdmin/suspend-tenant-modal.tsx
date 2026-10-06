import { useState, Fragment, useEffect } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { ShieldOff, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSuspendSovereignTenantMutation } from '@/modules/tenant-mgmt/tenant-mgmt';
import type { SovereignTenant } from '@/modules/tenant-mgmt/interface';
import { reportGlobalSuccess } from '@/common/utils/globalNotificationStore';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

interface SuspendTenantModalProps {
  tenant: SovereignTenant | null;
  onClose: () => void;
}

export default function SuspendTenantModal({
  tenant,
  onClose,
}: SuspendTenantModalProps) {
  const { t } = useTranslation();
  const [suspendSovereignTenant, { isLoading }] =
    useSuspendSovereignTenantMutation();
  const [confirmInput, setConfirmInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setConfirmInput('');
    setError('');
  }, [tenant?.id]);

  const isOpen = tenant !== null;
  const orgName = tenant?.org_name ?? '';
  const canSuspend = confirmInput === orgName;

  function handleClose() {
    setConfirmInput('');
    onClose();
  }

  async function handleConfirm() {
    if (!tenant || !canSuspend) return;
    try {
      await suspendSovereignTenant(tenant.id).unwrap();
      reportGlobalSuccess(
        'sovereign-tenant-suspended',
        t('sovereignTenants.suspendModal.successMessage')
      );
      handleClose();
    } catch {
      setError(t('sovereignTenants.suspendModal.errorMessage'));
    }
  }

  return (
    <Transition show={isOpen} as={Fragment}>
      <Dialog
        as="div"
        className="fixed inset-0 z-[10000] overflow-y-auto"
        onClose={handleClose}
      >
        <div className="min-h-screen px-4 flex items-center justify-center">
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
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-200"
            enterFrom="opacity-0 scale-95"
            enterTo="opacity-100 scale-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100 scale-100"
            leaveTo="opacity-0 scale-95"
          >
            <div className="relative w-full max-w-[560px] bg-white rounded-[16px] shadow-2xl p-6 flex flex-col gap-4">
              <div className="flex flex-col gap-1 pb-4 border-b border-tremor-border">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 bg-red-50 rounded-[10px] flex items-center justify-center shrink-0">
                    <ShieldOff className="w-5 h-5 text-red-500" />
                  </div>
                  <Dialog.Title
                    as="h2"
                    className="text-[18px] font-semibold text-gray-800 leading-6"
                  >
                    {t('sovereignTenants.suspendModal.title')}
                  </Dialog.Title>
                </div>
              </div>
              <div className="flex items-start gap-3 px-4 py-3 bg-orange-50 border border-orange-200 rounded-[10px]">
                <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                <p className="text-[13px] text-orange-800 leading-5">
                  {t('sovereignTenants.suspendModal.warning')}{' '}
                  {t('sovereignTenants.suspendModal.cannotUndo')}
                </p>
              </div>
              <div>
                <p className="text-[13px] text-tremor-content leading-5 mb-2">
                  {t('sovereignTenants.suspendModal.typeToConfirm')}{' '}
                  <span className="font-semibold text-gray-800">
                    &quot;{orgName}&quot;
                  </span>{' '}
                  {t('sovereignTenants.suspendModal.toConfirm')}
                </p>
                <input
                  type="text"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && canSuspend && handleConfirm()
                  }
                  placeholder={orgName}
                  autoFocus
                  className="w-full h-[42px] px-3 bg-white border border-tremor-border rounded-[10px] text-[14px] text-gray-800 placeholder:text-tremor-content-subtle focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-colors"
                />
                {confirmInput.length > 0 && !canSuspend && (
                  <p className="mt-1.5 text-[12px] text-red-500">
                    {t('sovereignTenants.suspendModal.nameMismatch')}
                  </p>
                )}
              </div>
              {error && (
                <InlineAlert
                  variant="error"
                  message={error}
                  data-testid="suspend-tenant-modal-error"
                />
              )}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-tremor-border">
                <button
                  type="button"
                  onClick={handleClose}
                  className="h-[38px] px-5 rounded-[10px] border border-tremor-border bg-white text-[14px] text-tremor-content hover:bg-gray-50 hover:text-gray-800 transition-colors"
                >
                  {t('sovereignTenants.suspendModal.cancelButton')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!canSuspend || isLoading}
                  className="h-[38px] px-5 rounded-[10px] bg-red-500 hover:bg-red-600 text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  <ShieldOff className="w-4 h-4" />
                  {t('sovereignTenants.suspendModal.suspendButton')}
                </button>
              </div>
            </div>
          </Transition.Child>
        </div>
      </Dialog>
    </Transition>
  );
}
