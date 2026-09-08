import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Lock } from 'lucide-react';
import { useChangePasswordMutation } from '@/modules/user/user';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Input from '@/common/components/ui/Input/Input';

/**
 * Reusable "Change Password" card. Self-contained and owns its own form state,
 * so any role's profile page can reuse it.
 */
const ChangePasswordSection = () => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordChanged, setPasswordChanged] = useState(false);

  const { t } = useTranslation();

  const [changePasswordMutation] = useChangePasswordMutation();

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error(t('user.profile.changePassword.currentPassRequired'));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('user.profile.changePassword.passwordsDoNotMatch'));
      return;
    }
    try {
      await changePasswordMutation({
        currentPassword,
        newPassword,
        confirmPassword,
      }).unwrap();
      setPasswordChanged(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast.error(
        err?.data?.errorMessage ??
          t('user.profile.changePassword.passwordChangeError')
      );
    }
  };

  return (
    <div className="border border-gray-200 rounded-lg p-6 mb-6 bg-white">
      <h2 className="text-base font-semibold text-gray-900 mb-1">
        {t('user.profile.changePassword.changePassword')}
      </h2>
      <p className="text-sm text-gray-400 mb-4">
        {t('user.profile.changePassword.subtitle')}
      </p>

      <form onSubmit={handleUpdatePassword} className="space-y-4">
        <Input
          type="password"
          label={t('user.profile.changePassword.currentPass')}
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder={t('user.profile.changePassword.currentPassPlaceholder')}
          leadingIcon={<Lock className="w-4 h-4" />}
        />

        <Input
          type="password"
          label={t('user.profile.changePassword.newPass')}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder={t('user.profile.changePassword.newPassPlaceholder')}
          leadingIcon={<Lock className="w-4 h-4" />}
        />

        <Input
          type="password"
          label={t('user.profile.changePassword.confirmNewPass')}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder={t('user.profile.changePassword.confirmPassPlaceholder')}
          leadingIcon={<Lock className="w-4 h-4" />}
        />

        <button
          type="submit"
          className="w-full py-2.5 bg-primary text-white text-sm font-medium rounded-md hover:bg-primary/90 transition-colors"
        >
          {t('user.profile.changePassword.updatePassword')}
        </button>
      </form>

      {passwordChanged && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('user.profile.changePassword.successTitle')}
          message={t('user.profile.changePassword.passwordChangeSuccess')}
          confirmLabel={t('buttons.close')}
          onClose={() => setPasswordChanged(false)}
        />
      )}
    </div>
  );
};

export default ChangePasswordSection;
