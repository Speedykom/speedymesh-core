import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { useDeleteUserPermanentlyMutation } from '../user';

interface ModalProps {
  userId: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const DeleteUserModal = ({ userId, onClose, onSuccess }: ModalProps) => {
  const { t } = useTranslation();
  const [deleteUserPermanently] = useDeleteUserPermanentlyMutation();

  const handleDelete = async () => {
    try {
      await deleteUserPermanently(userId).unwrap();
      onSuccess?.();
    } catch (error: any) {
      // Check if the error is specifically about admin role assignment
      // RTK Query error structure: error.data contains the backend response
      const errorMessage = error?.data?.errorMessage || error?.message || '';
      if (
        errorMessage.includes(
          'currently assigned as a Team or Organization Admin'
        )
      ) {
        toast.error(t('userModal.delete.userAdminDeleteError'));
      } else {
        toast.error(t('userModal.delete.userDeletionError'));
      }
    }
  };

  return (
    <ConfirmationModal
      variant="danger"
      title={t('usersView.deleteModal.title')}
      message={t('userModal.delete.deleteUserConfirmationMessage')}
      confirmLabel={t('buttons.delete')}
      cancelLabel={t('buttons.cancel')}
      requireConfirmationText={t('usersView.deleteModal.confirmWord')}
      confirmationPrompt={
        <>
          {t('usersView.deleteModal.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{t('usersView.deleteModal.confirmWord')}&quot;
          </span>{' '}
          {t('usersView.deleteModal.toConfirm')}
        </>
      }
      confirmationPlaceholder={t('usersView.deleteModal.confirmWord')}
      confirmationMismatch={t('usersView.deleteModal.nameMismatch')}
      onConfirm={handleDelete}
      onClose={onClose}
    />
  );
};
