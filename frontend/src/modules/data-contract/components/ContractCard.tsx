import type React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { useDeleteDataContractMutation } from '../data-contract';
import type { Description, TeamMember } from '../interface';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '@/modules/auth/auth';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import { Eye, Trash2, ScrollText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface ContractCardProps {
  id: string;
  title: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  onDeleted?: () => void;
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
  onDeleted,
}: ContractCardProps) {
  const { t } = useTranslation();
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deleteDataContract] = useDeleteDataContractMutation();
  const router = useRouter();
  const owner = team.find((m: TeamMember) => m.role === 'owner');
  const currentUserId = useSelector(selectCurrentUserId);
  const isOwner = owner?.userID === currentUserId;

  const openDelete = () => setShowDeleteConfirmation(true);
  const closeDelete = () => setShowDeleteConfirmation(false);

  const handleDelete = async () => {
    try {
      await deleteDataContract(id).unwrap();
      onDeleted?.();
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
      {showDeleteConfirmation && (
        <ConfirmationModal
          variant="danger"
          zIndexClassName="z-[10000]"
          title={t('dataContract.deleteDataContract.confirmDel')}
          detail={title}
          warning={
            <>
              {t('dataContract.deleteDataContract.textDel')}{' '}
              {t('dataContract.deleteDataContract.cannotUndo')}
            </>
          }
          requireConfirmationText={t(
            'dataContract.deleteDataContract.confirmWord'
          )}
          confirmationPrompt={
            <>
              {t('dataContract.deleteDataContract.typeToConfirm')}{' '}
              <span className="font-semibold text-gray-700">
                &quot;{t('dataContract.deleteDataContract.confirmWord')}&quot;
              </span>{' '}
              {t('dataContract.deleteDataContract.toConfirm')}
            </>
          }
          confirmationPlaceholder={t(
            'dataContract.deleteDataContract.confirmWord'
          )}
          confirmationMismatch={t(
            'dataContract.deleteDataContract.nameMismatch'
          )}
          confirmLabel={t('dataContract.deleteDataContract.deleteButton')}
          cancelLabel={t('dataContract.deleteDataContract.cancelButton')}
          onConfirm={handleDelete}
          onClose={closeDelete}
        />
      )}
    </div>
  );
}
