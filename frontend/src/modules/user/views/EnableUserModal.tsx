import { useTranslation } from 'react-i18next';
import { Button } from '@tremor/react';
import { useEnableUserMutation } from '../user';
import { toast } from 'react-toastify';

interface ModalProps {
  userId: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const EnableUserModal = ({ userId, onClose, onSuccess }: ModalProps) => {
  const { t } = useTranslation();
  const [enableUser] = useEnableUserMutation();

  const handleEnable = async () => {
    try {
      await enableUser(userId).unwrap();
      toast.success(t('userEnabledSuccessfully'));
      onSuccess?.();
    } catch (error) {
      toast.error(t('userEnableError'));
    } finally {
      onClose();
    }
  };

  return (
    <div className="p-4">
      <div className="mb-6">
        <p className="mt-4 text-gray-500">
          {t('enableUserConfirmationMessage')}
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
          <Button variant="primary" color="green" onClick={handleEnable}>
            {t('enable')}
          </Button>
        </div>
      </div>
    </div>
  );
};
