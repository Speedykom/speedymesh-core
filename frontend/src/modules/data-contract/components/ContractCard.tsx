import type React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { useDeleteDataContractMutation } from '../data-contract';
import type { Description, TeamMember } from '../interface';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '@/modules/auth/auth';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import { Edit3, Eye, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EntityCard from '@/common/components/ui/EntityCard';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { Status } from '@/common/components/ui/Status';
import { errorMetadata, logger } from '@/common/utils/logger';
import CardActionMenu from '@/common/components/ui/CardActionMenu';

interface ContractCardProps {
  id: string;
  title: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  variant?: 'grid' | 'list';
  onDeleted?: () => void;
  /** Opens the edit popup. Only the owner sees it. */
  onEdit?: () => void;
  /**
   * ConfirmationModal closes itself right after onConfirm settles (whether
   * it succeeded or not, since this handler never rethrows) — so an inline
   * alert rendered inside it would vanish before it could be read. The
   * error is surfaced through this callback instead, so the parent list
   * page (which stays mounted, and already shows other per-row errors the
   * same way — see request-list.tsx) can show one banner above the grid.
   */
  onDeleteError: (message: string) => void;
}

export default function ContractCard({
  id,
  title,
  version,
  status,
  team,
  variant = 'grid',
  onDeleted,
  onEdit,
  onDeleteError,
}: ContractCardProps) {
  const { t } = useTranslation();
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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
      onDeleteError(
        t('dataContract.deleteDataContract.deleteDataContractError')
      );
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

  return (
    <>
      <EntityCard
        data-testid="dc-card"
        variant={variant}
        className={menuOpen ? 'z-10' : ''}
        title={title}
        status={
          <Status
            status={status}
            label={status.charAt(0).toUpperCase() + status.slice(1)}
          />
        }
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
            <CardActionMenu
              onOpenChange={setMenuOpen}
              items={[
                ...(onEdit
                  ? [
                      {
                        key: 'edit',
                        label: t('buttons.edit'),
                        icon: Edit3,
                        onClick: onEdit,
                        testId: 'dc-edit-button',
                      },
                    ]
                  : []),
                {
                  key: 'delete',
                  label: t('buttons.delete'),
                  icon: Trash2,
                  onClick: openDelete,
                  danger: true,
                  testId: 'dc-delete-button',
                },
              ]}
            />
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
          cancelLabel={t('buttons.cancel')}
          onConfirm={handleDelete}
          onClose={closeDelete}
        />
      )}
    </>
  );
}
