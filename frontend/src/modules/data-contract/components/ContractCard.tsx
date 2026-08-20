import type React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { useDeleteDataContractMutation } from '../data-contract';
import type { Description, TeamMember } from '../interface';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '@/modules/auth/auth';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import { Eye, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import EntityCard from '@/common/components/ui/EntityCard';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { errorMetadata, logger } from '@/common/utils/logger';

interface ContractCardProps {
  id: string;
  title: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  variant?: 'grid' | 'list';
  onDeleted?: () => void;
}

const STATUS_BADGE: Record<string, { bg: string; text: string }> = {
  active: { bg: '#DCFCE7', text: 'rgb(var(--color-primary))' },
  draft: { bg: '#F3F4F6', text: '#6B7280' },
  deprecated: { bg: '#FEF3C7', text: '#D97706' },
};

export default function ContractCard({
  id,
  title,
  version,
  status,
  team,
  variant = 'grid',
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
      logger.error('Data contract deletion failed', errorMetadata(error));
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
    <>
      <EntityCard
        data-testid="dc-card"
        variant={variant}
        title={title}
        status={{
          label: status,
          style: { backgroundColor: badge.bg, color: badge.text },
        }}
        metadata={[
          { label: t('contractCard.owner'), value: owner?.username ?? '—' },
          { label: t('contractCard.consumers'), value: consumerCount },
          { label: t('contractCard.version'), value: version },
        ]}
        primaryAction={{
          label: t('contractCard.viewDetails'),
          icon: <Eye className="w-4 h-4" />,
          onClick: () => router.push(`/data-contracts/${id}`),
        }}
        secondaryAction={
          isOwner ? (
            <button
              onClick={openDelete}
              className="h-9 w-9 flex-shrink-0 flex items-center justify-center border border-[#EBE6E8] rounded-[6px] text-[#717171] hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-colors"
              aria-label="Delete contract"
              data-testid="dc-delete-button"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : undefined
        }
      />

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
    </>
  );
}
