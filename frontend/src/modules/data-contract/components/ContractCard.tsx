import type React from 'react';
import { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import { Dialog, Transition } from '@headlessui/react';
import { useDeleteDataContractMutation } from '../data-contract';
import type { Description, TeamMember } from '../interface';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '@/modules/auth/auth';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import { Eye, Trash2, AlertTriangle, ScrollText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { logger } from '@/common/utils/logger';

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
    if (
      deleteInput.toLowerCase() !==
      t('dataContract.deleteDataContract.confirmWord').toLowerCase()
    )
      return;
    try {
      await deleteDataContract(id).unwrap();
      closeDelete();
      toast.success(
        t('dataContract.deleteDataContract.deleteDataContractSuccess')
      );
    } catch (error) {
      // eslint-disable-next-line no-console
      logger.error(error);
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
  const canDelete =
    deleteInput.toLowerCase() ===
    t('dataContract.deleteDataContract.confirmWord').toLowerCase();

  return (
    <div
      className="pipeline-card bg-white rounded-[8px] border border-[#EBE6E8] flex flex-col"
      data-testid="dc-card"
    >
      {/* ── Content area ── */}
      <div className="px-[25px] pt-[25px]">
        {/* Type badge */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f0fdfb] border border-[#ccede9] text-[#56a09a] mb-3">
          <ScrollText className="w-3 h-3" />
          <span className="text-[11px] font-semibold">
            {t('contractCard.typeBadge')}
          </span>
        </div>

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
          className="fixed inset-0 z-[10000] overflow-y-auto"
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
              <div className="relative w-full max-w-[560px] bg-white rounded-[16px] shadow-2xl p-6 flex flex-col gap-4">
                {/* Header */}
                <div className="flex flex-col gap-1 pb-4 border-b border-[#e5e7eb]">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 bg-[#fef2f2] rounded-[10px] flex items-center justify-center shrink-0">
                      <Trash2 className="w-5 h-5 text-[#ef4444]" />
                    </div>
                    <div>
                      <Dialog.Title
                        as="h2"
                        className="text-[18px] font-semibold text-[#1f2937] leading-6"
                      >
                        {t('dataContract.deleteDataContract.confirmDel')}
                      </Dialog.Title>
                      <p className="text-[12px] text-[#6b7280]">{title}</p>
                    </div>
                  </div>
                </div>

                {/* Warning bar */}
                <div className="flex items-start gap-3 px-4 py-3 bg-[#fff7ed] border border-[#fed7aa] rounded-[10px]">
                  <AlertTriangle className="w-4 h-4 text-[#f97316] shrink-0 mt-0.5" />
                  <p className="text-[13px] text-[#9a3412] leading-5">
                    {t('dataContract.deleteDataContract.textDel')}{' '}
                    {t('dataContract.deleteDataContract.cannotUndo')}
                  </p>
                </div>

                {/* Confirmation input */}
                <div>
                  <p className="text-[13px] text-[#6b7280] leading-5 mb-2">
                    {t('dataContract.deleteDataContract.typeToConfirm')}{' '}
                    <span className="font-semibold text-[#1f2937]">
                      &quot;{t('dataContract.deleteDataContract.confirmWord')}
                      &quot;
                    </span>{' '}
                    {t('dataContract.deleteDataContract.toConfirm')}
                  </p>
                  <input
                    type="text"
                    value={deleteInput}
                    onChange={(e) => setDeleteInput(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && canDelete && handleDelete()
                    }
                    placeholder={t(
                      'dataContract.deleteDataContract.confirmWord'
                    )}
                    autoFocus
                    className="w-full h-[42px] px-3 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#ef4444]/20 focus:border-[#ef4444] transition-colors"
                    data-testid="dc-delete-input"
                  />
                  {deleteInput.length > 0 && !canDelete && (
                    <p className="mt-1.5 text-[12px] text-red-500">
                      {t('dataContract.deleteDataContract.nameMismatch')}
                    </p>
                  )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e5e7eb]">
                  <button
                    type="button"
                    onClick={closeDelete}
                    className="h-[38px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#6b7280] hover:bg-gray-50 hover:text-[#1f2937] transition-colors"
                    data-testid="dc-cancel-delete"
                  >
                    {t('dataContract.deleteDataContract.cancelButton') ||
                      'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={!canDelete}
                    className="h-[38px] px-5 rounded-[10px] bg-[#ef4444] hover:bg-[#dc2626] text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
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
