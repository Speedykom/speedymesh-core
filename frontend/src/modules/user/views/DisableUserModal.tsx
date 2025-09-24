import { useTranslation } from 'react-i18next';
import { Button } from '@tremor/react';
import { useDisableUserMutation } from '../user';
import { toast } from 'react-toastify';

interface ModalProps {
  userId: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const DisableUserModal = ({
  userId,
  onClose,
  onSuccess,
}: ModalProps) => {
  const { t } = useTranslation();
  const [disableUser] = useDisableUserMutation();

  const handleDisable = async () => {
    try {
      await disableUser(userId).unwrap();
      toast.success(t('userModal.disable.userDisabledSuccessfully'));
      onSuccess?.();
    } catch (error: any) {
      // Check if the error is specifically about admin role assignment
      const errorMessage = error?.data?.errorMessage || error?.message || '';
      if (
        errorMessage.includes(
          'currently assigned as a Team or Organization Admin'
        )
      ) {
        toast.error(t('userModal.delete.userAdminDeleteError'));
      } else {
        toast.error(t('userModal.disable.userDisableError'));
      }
    } finally {
      onClose();
    }
  };

  return (
    <div className="p-4">
      <div className="mb-6">
        <p className="mt-4 text-gray-500">
          {t('userModal.disable.disableUserConfirmationMessage')}
        </p>
        <div className="mt-8 flex justify-end space-x-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            className="mr-2"
          >
            {t('buttons.cancel')}
          </Button>
          <Button variant="primary" color="orange" onClick={handleDisable}>
            {t('buttons.disable')}
          </Button>
        </div>
      </div>
    </div>
  );
};
