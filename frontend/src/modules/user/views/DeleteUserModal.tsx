import { useTranslation } from 'react-i18next';
import { Button } from '@tremor/react';
import { useDeleteUserPermanentlyMutation } from '../user';
import { toast } from 'react-toastify';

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
      toast.success(t('userDeletedSuccessfully'));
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
        toast.error(t('userAdminDeleteError'));
      } else {
        toast.error(t('userDeletionError'));
      }
    } finally {
      onClose();
    }
  };

  return (
    <div className="p-4">
      <div className="mb-6">
        <p className="mt-4 text-gray-500">
          {t('deleteUserConfirmationMessage')}
        </p>
        <div className="mt-8 flex justify-end space-x-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            className="mr-2"
          >
            {t('cancel')}
          </Button>
          <Button variant="primary" color="red" onClick={handleDelete}>
            {t('delete')}
          </Button>
        </div>
      </div>
    </div>
  );
};
