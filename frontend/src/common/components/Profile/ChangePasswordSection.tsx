import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import getConfig from 'next/config';
import { toast } from 'react-toastify';
import { Lock, Eye, EyeOff } from 'lucide-react';
import CryptoJS from 'crypto-js';
import { useChangePasswordMutation } from '@/modules/user/user';
import { selectCurrentUser } from '@/modules/auth/auth';

/**
 * Reusable "Change Password" card. Self-contained (reads the current user from
 * Redux and owns its own form state), so any role's profile page can reuse it.
 */
const ChangePasswordSection = () => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const currentUser = useSelector(selectCurrentUser);
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();
  const myId = currentUser?.id || '';

  const [changePasswordMutation] = useChangePasswordMutation();

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error('Please enter your current password');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('user.profile.changePassword.passwordsDoNotMatch'));
      return;
    }
    try {
      const keyHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_HEX_KEY;
      const ivHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_IVHEX;
      const key = CryptoJS.enc.Hex.parse(keyHex);
      const iv = CryptoJS.enc.Hex.parse(ivHex);
      const encrypt = (value: string) =>
        CryptoJS.AES.encrypt(value, key, {
          iv,
          mode: CryptoJS.mode.CBC,
          padding: CryptoJS.pad.Pkcs7,
        }).toString();
      const encryptedNewPassword = encrypt(newPassword);
      await changePasswordMutation({
        id: myId,
        currentPassword: encrypt(currentPassword),
        newPassword: encryptedNewPassword,
        confirmPassword: encryptedNewPassword,
      }).unwrap();
      toast.success(t('user.profile.changePassword.passwordChangeSuccess'));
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
        <div>
          <label className="block text-sm text-gray-700 mb-1">
            {t('user.profile.changePassword.currentPass')}
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type={showCurrentPassword ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder={t(
                'user.profile.changePassword.currentPassPlaceholder'
              )}
              className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => setShowCurrentPassword(!showCurrentPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              {showCurrentPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm text-gray-700 mb-1">
            {t('user.profile.changePassword.newPass')}
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type={showNewPassword ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t('user.profile.changePassword.newPassPlaceholder')}
              className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword(!showNewPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              {showNewPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm text-gray-700 mb-1">
            {t('user.profile.changePassword.confirmNewPass')}
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t(
                'user.profile.changePassword.confirmPassPlaceholder'
              )}
              className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              {showConfirmPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-primary text-white text-sm font-medium rounded-md hover:bg-primary/90 transition-colors"
        >
          {t('user.profile.changePassword.updatePassword')}
        </button>
      </form>
    </div>
  );
};

export default ChangePasswordSection;
