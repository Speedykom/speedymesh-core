import type React from 'react';
import { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import { Dialog, Transition } from '@headlessui/react';
import { useDeleteDataContractMutation } from '../data-contract';
import type { Description, TeamMember } from '../interface';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '@/modules/auth/auth';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import { Eye, Trash2, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';

interface ContractCardProps {
  id: string;
  title: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
}

const STATUS_BADGE: Record<string, { bg: string; text: string }> = {
  active: { bg: '#DCFCE7', text: '#56A09A' },
  draft: { bg: '#F3F4F6', text: '#6B7280' },
  deprecated: { bg: '#FEF3C7', text: '#D97706' },
};

export default function ContractCard({
  id,
  title,
  version,
  status,
  team,
}: ContractCardProps) {
  const { t } = useTranslation();
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleteDataContract] = useDeleteDataContractMutation();
  const router = useRouter();
  const owner = team.find((m: TeamMember) => m.role === 'owner');
  const currentUserId = useSelector(selectCurrentUserId);
  const isOwner = owner?.userID === currentUserId;

  const openDelete = () => {
    setDeleteInput('');
    setShowDeleteConfirmation(true);
  };

  const closeDelete = () => {
    setDeleteInput('');
    setShowDeleteConfirmation(false);
  };

  const handleDelete = async () => {
    if (deleteInput !== title) return;
    try {
      await deleteDataContract(id).unwrap();
      closeDelete();
      toast.success(
        t('dataContract.deleteDataContract.deleteDataContractSuccess')
      );
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
      toast.error(t('dataContract.deleteDataContract.deleteDataContractError'));
    }
  };

  const { data: dataProductsResponse } = useListDataProductsQuery({
    page: 1,
    filter: 'All',
    tab: '1',
  });

  const dataProducts = dataProductsResponse?.resources;
  const consumerCount = dataProducts
    ? dataProducts.filter(
        (product: any) =>
          product.output_ports &&
          product.output_ports.some(
            (port: { dataContractId: string }) => port.dataContractId === id
          )
      ).length
    : 0;

  const badge = STATUS_BADGE[status] ?? STATUS_BADGE.draft;
  const canDelete = deleteInput.toLowerCase() === 'delete';

  return (
    <div
      className="bg-white rounded-[8px] border border-[#EBE6E8] flex flex-col"
      data-testid="dc-card"
    >
      {/* ── Content area ── */}
      <div className="px-[25px] pt-[25px]">
        {/* Row 0 · name + status badge */}
        <div className="flex items-start justify-between gap-3">
          <h3
            className="text-[18px] font-bold leading-7 text-[#0B0B0B] min-h-[56px]"
            title={title}
          >
            {title}
          </h3>
          <span
            className="text-[12px] font-semibold rounded-full px-3 py-1 whitespace-nowrap flex-shrink-0 mt-1 capitalize"
            style={{ backgroundColor: badge.bg, color: badge.text }}
          >
            {status}
          </span>
        </div>

        {/* Rows 1-3 · metadata */}
        <div className="mt-4 space-y-4">
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('contractCard.owner')}:
            </span>{' '}
            <span className="text-[#717171]">{owner?.username ?? '—'}</span>
          </p>
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('contractCard.consumers')}:
            </span>{' '}
            <span className="text-[#717171]">{consumerCount}</span>
          </p>
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('contractCard.version')}:
            </span>{' '}
            <span className="text-[#717171]">{version}</span>
          </p>
        </div>
      </div>

      {/* ── Footer · View button + delete icon (owner only) ── */}
      <div className="px-[25px] pb-[25px] pt-4 mt-auto flex items-center gap-2">
        <button
          onClick={() => router.push(`/data-contracts/${id}`)}
          className="flex-1 flex items-center justify-center gap-2 h-9 bg-[#56A09A] hover:bg-[#4a908a] text-white text-[14px] font-medium rounded-[6px] transition-colors"
        >
          <Eye className="w-4 h-4" />
          {t('contractCard.viewDetails')}
        </button>

        {isOwner && (
          <button
            onClick={openDelete}
            className="h-9 w-9 flex-shrink-0 flex items-center justify-center border border-[#EBE6E8] rounded-[6px] text-[#717171] hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-colors"
            aria-label="Delete contract"
            data-testid="dc-delete-button"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ── Delete confirmation dialog ── */}
      <Transition show={showDeleteConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-50 overflow-y-auto"
          onClose={closeDelete}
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
              <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 flex flex-col items-center text-center">
                {/* Icon */}
                <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mb-5">
                  <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5 text-red-600" />
                  </div>
                </div>

                {/* Title */}
                <Dialog.Title
                  as="h3"
                  className="text-[20px] font-bold text-[#0B0B0B] mb-2"
                >
                  {t('dataContract.deleteDataContract.confirmDel')}
                </Dialog.Title>

                {/* Subtitle */}
                <p className="text-[14px] text-[#717171] leading-6 mb-6">
                  {t('dataContract.deleteDataContract.textDel')}{' '}
                  <span className="font-semibold text-[#0B0B0B]">
                    {t('dataContract.deleteDataContract.cannotUndo')}
                  </span>
                </p>

                {/* Type-to-confirm input */}
                <div className="w-full mb-6 text-left">
                  <label className="block text-[13px] font-medium text-[#717171] mb-1.5">
                    {t('dataContract.deleteDataContract.typeToConfirm')}{' '}
                    <span className="font-bold text-[#0B0B0B]">
                      &quot;delete&quot;
                    </span>{' '}
                    {t('dataContract.deleteDataContract.toConfirm')}
                  </label>
                  <input
                    type="text"
                    value={deleteInput}
                    onChange={(e) => setDeleteInput(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && canDelete && handleDelete()
                    }
                    placeholder="delete"
                    autoFocus
                    className="w-full h-[42px] px-3 border border-[#EBE6E8] rounded-[8px] text-[14px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400 transition-colors"
                    data-testid="dc-delete-input"
                  />
                  {deleteInput.length > 0 && !canDelete && (
                    <p className="mt-1.5 text-[12px] text-red-500">
                      {t('dataContract.deleteDataContract.nameMismatch')}
                    </p>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex w-full gap-3">
                  <button
                    type="button"
                    onClick={closeDelete}
                    className="flex-1 h-[42px] border border-[#EBE6E8] rounded-[8px] text-[14px] font-medium text-[#717171] hover:bg-gray-50 transition-colors"
                    data-testid="dc-cancel-delete"
                  >
                    {t('dataContract.deleteDataContract.cancelButton') ||
                      'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={!canDelete}
                    className="flex-1 h-[42px] bg-red-600 hover:bg-red-700 disabled:bg-red-200 disabled:cursor-not-allowed text-white rounded-[8px] text-[14px] font-medium transition-colors flex items-center justify-center gap-2"
                    data-testid="dc-confirm-delete"
                  >
                    <Trash2 className="w-4 h-4" />
                    {t('dataContract.deleteDataContract.deleteButton') ||
                      'Delete'}
                  </button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
}
