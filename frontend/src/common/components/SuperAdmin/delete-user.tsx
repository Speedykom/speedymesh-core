import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDeleteMemberMutation } from '@/modules/admin/admin';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import type { Dispatch, SetStateAction } from 'react';
import { errorMetadata, logger } from '@/common/utils/logger';

interface DeleteUserProps {
  isOpen: boolean;
  userId: string;
  teamId: string;
  setSidebar: Dispatch<
    SetStateAction<{
      addMember: boolean;
      deleteMember: boolean;
      editTeamMember: boolean;
    }>
  >;
}

export default function DeleteUserDialog({
  isOpen,
  setSidebar,
  userId,
  teamId,
}: DeleteUserProps) {
  const { t } = useTranslation();
  const [deleteMember] = useDeleteMemberMutation();

  const close = () =>
    setSidebar((prevState) => ({
      ...prevState,
      deleteMember: false,
    }));

  const handleDelete = async () => {
    try {
      await deleteMember({
        id: teamId,
        body: {
          user_id: userId,
        },
      }).unwrap();
    } catch (error) {
      logger.error('Team member deletion failed', errorMetadata(error));
    }
  };

  if (!isOpen) return null;

  return (
    <ConfirmationModal
      variant="danger"
      icon={<AlertTriangle className="w-6 h-6" />}
      title={t('adminModalsSidebars.confirmDel')}
      message={t('adminModalsSidebars.textDel')}
      confirmLabel={t('adminModalsSidebars.btnDel')}
      cancelLabel={t('adminModalsSidebars.cancelBtn')}
      requireConfirmationText={t('adminModalsSidebars.confirmWord')}
      confirmationPrompt={
        <>
          {t('adminModalsSidebars.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{t('adminModalsSidebars.confirmWord')}&quot;
          </span>{' '}
          {t('adminModalsSidebars.toConfirm')}
        </>
      }
      confirmationPlaceholder={t('adminModalsSidebars.confirmWord')}
      confirmationMismatch={t('adminModalsSidebars.nameMismatch')}
      onConfirm={handleDelete}
      onClose={close}
    />
  );
}
