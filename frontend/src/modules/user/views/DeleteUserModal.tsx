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
    } catch (error) {
      toast.error(t('userDeletionError'));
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
