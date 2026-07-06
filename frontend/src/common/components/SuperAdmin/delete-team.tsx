import type React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import {
  useDeleteOrganizationMutation,
  useDeleteTeamMutation,
} from '@/modules/admin/admin';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

export default function DeleteTeamModal({
  isOpen,
  setIsOpen,
  teamId,
  orgId,
}: {
  isOpen: boolean;
  teamId: string | null;
  orgId: string | null;
  orgName?: string;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { t } = useTranslation();
  const [deleteOrganization] = useDeleteOrganizationMutation();
  const [deleteTeam] = useDeleteTeamMutation();

  const confirmWord = t('DeleteTeamSidebar.confirmWord');

  async function handleConfirm() {
    try {
      if (orgId !== null) await deleteOrganization({ id: orgId }).unwrap();
      if (teamId !== null) await deleteTeam({ id: teamId }).unwrap();
      toast.success(t('DeleteTeamSidebar.deleteTeamSuccess'));
    } catch {
      toast.error(t('DeleteTeamSidebar.deleteTeamError'));
    }
  }

  if (!isOpen) return null;

  return (
    <ConfirmationModal
      variant="danger"
      zIndexClassName="z-[70]"
      title={t('DeleteTeamSidebar.confirmDel')}
      warning={
        <>
          {t('DeleteTeamSidebar.textDel')} {t('DeleteTeamSidebar.cannotUndo')}
        </>
      }
      requireConfirmationText={confirmWord}
      confirmationPrompt={
        <>
          {t('DeleteTeamSidebar.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{confirmWord}&quot;
          </span>{' '}
          {t('DeleteTeamSidebar.toConfirm')}
        </>
      }
      confirmationPlaceholder={confirmWord}
      confirmationMismatch={t('DeleteTeamSidebar.nameMismatch')}
      confirmLabel={t('DeleteTeamSidebar.deleteButton')}
      cancelLabel={t('DeleteTeamSidebar.cancelButton')}
      onConfirm={handleConfirm}
      onClose={() => setIsOpen(false)}
    />
  );
}
