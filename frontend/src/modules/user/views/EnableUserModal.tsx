import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { UserCheck } from 'lucide-react';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { useEnableUserMutation } from '../user';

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
      toast.success(t('userModal.enable.userEnabledSuccessfully'));
      onSuccess?.();
    } catch (error) {
      toast.error(t('userModal.enable.userEnableError'));
    }
  };

  return (
    <ConfirmationModal
      variant="success"
      icon={<UserCheck className="w-6 h-6" />}
      title={t('usersView.enableModal.title')}
      message={t('userModal.enable.enableUserConfirmationMessage')}
      confirmLabel={t('buttons.enable')}
      cancelLabel={t('buttons.cancel')}
      onConfirm={handleEnable}
      onClose={onClose}
    />
  );
};
