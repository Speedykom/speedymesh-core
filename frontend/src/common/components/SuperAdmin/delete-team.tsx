import type React from 'react';
import { useState, Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { Trash2, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  useDeleteOrganizationMutation,
  useDeleteTeamMutation,
} from '@/modules/admin/admin';
import { toast } from 'react-toastify';

export default function DeleteTeamModal({
  isOpen,
  setIsOpen,
  teamId,
  orgId,
  orgName,
}: {
  isOpen: boolean;
  teamId: string | null;
  orgId: string | null;
  orgName?: string;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { t } = useTranslation();
  const [deleteOrganization] = useDeleteOrganizationMutation();
  const [deleteTeam, { isLoading }] = useDeleteTeamMutation();
  const [deleteInput, setDeleteInput] = useState('');

  const confirmWord = t('DeleteTeamSidebar.confirmWord');
  const canDelete = deleteInput.toLowerCase() === confirmWord.toLowerCase();

  function handleClose() {
    setDeleteInput('');
    setIsOpen(false);
  }

  async function handleConfirm() {
    if (!canDelete) return;
    try {
      if (orgId !== null) await deleteOrganization({ id: orgId }).unwrap();
      if (teamId !== null) await deleteTeam({ id: teamId }).unwrap();
      toast.success(t('DeleteTeamSidebar.deleteTeamSuccess'));
      handleClose();
    } catch {
      toast.error(t('DeleteTeamSidebar.deleteTeamError'));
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
              <div className="flex flex-col gap-1 pb-4 border-b border-[#e5e7eb]">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 bg-[#fef2f2] rounded-[10px] flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5 text-[#ef4444]" />
                  </div>
                  <Dialog.Title
                    as="h2"
                    className="text-[18px] font-semibold text-[#1f2937] leading-6"
                  >
                    {t('DeleteTeamSidebar.confirmDel')}
                  </Dialog.Title>
                </div>
              </div>
              <div className="flex items-start gap-3 px-4 py-3 bg-[#fff7ed] border border-[#fed7aa] rounded-[10px]">
                <AlertTriangle className="w-4 h-4 text-[#f97316] shrink-0 mt-0.5" />
                <p className="text-[13px] text-[#9a3412] leading-5">
                  {t('DeleteTeamSidebar.textDel')}{' '}
                  {t('DeleteTeamSidebar.cannotUndo')}
                </p>
              </div>
              <div>
                <p className="text-[13px] text-[#6b7280] leading-5 mb-2">
                  {t('DeleteTeamSidebar.typeToConfirm')}{' '}
                  <span className="font-semibold text-[#1f2937]">
                    &quot;{confirmWord}&quot;
                  </span>{' '}
                  {t('DeleteTeamSidebar.toConfirm')}
                </p>
                <input
                  type="text"
                  value={deleteInput}
                  onChange={(e) => setDeleteInput(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && canDelete && handleConfirm()
                  }
                  placeholder={confirmWord}
                  autoFocus
                  className="w-full h-[42px] px-3 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#ef4444]/20 focus:border-[#ef4444] transition-colors"
                />
                {deleteInput.length > 0 && !canDelete && (
                  <p className="mt-1.5 text-[12px] text-red-500">
                    {t('DeleteTeamSidebar.nameMismatch')}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={handleClose}
                  className="h-[38px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#6b7280] hover:bg-gray-50 hover:text-[#1f2937] transition-colors"
                >
                  {t('DeleteTeamSidebar.cancelButton')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!canDelete || isLoading}
                  className="h-[38px] px-5 rounded-[10px] bg-[#ef4444] hover:bg-[#dc2626] text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  {t('DeleteTeamSidebar.deleteButton')}
                </button>
              </div>

            </div>
          </Transition.Child>
        </div>
      </Dialog>
    </Transition>
  );
}
