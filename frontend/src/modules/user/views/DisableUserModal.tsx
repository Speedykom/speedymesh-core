import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Ban } from 'lucide-react';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { useDisableUserMutation } from '../user';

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
    }
  };

  return (
    <ConfirmationModal
      variant="warning"
      icon={<Ban className="w-6 h-6" />}
      title={t('usersView.disableModal.title')}
      message={t('userModal.disable.disableUserConfirmationMessage')}
      confirmLabel={t('buttons.disable')}
      cancelLabel={t('buttons.cancel')}
      onConfirm={handleDisable}
      onClose={onClose}
    />
  );
};
