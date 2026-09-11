'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import {
  useVerifyResetTokenMutation,
  useConfirmResetPasswordMutation,
} from '@/modules/user/user';
import { useAuth } from '@/common/hooks/use-auth';
import AuthPanelLayout from '@/common/components/AuthPanelLayout';
import Button, { buttonVariants } from '@/common/components/ui/Button';
import { cn } from '@/common/utils';

type Status = 'loading' | 'invalid' | 'valid' | 'success';

type FormError = { key: string } | { text: string };

type FieldErrors = {
  newPassword?: FormError;
  confirmPassword?: FormError;
  form?: FormError;
};

const INPUT_CLASS =
  'auth-input w-full pl-4 pr-10 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm';

export default function ResetPasswordForm() {
  const { t } = useTranslation();
  const router = useRouter();
  const { goToLogin } = useAuth();
  const [status, setStatus] = useState<Status>('loading');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const [verifyResetToken] = useVerifyResetTokenMutation();
  const [confirmResetPassword, { isLoading }] =
    useConfirmResetPasswordMutation();

  const token = typeof router.query.tok === 'string' ? router.query.tok : '';

  useEffect(() => {
    if (!router.isReady) {
      return;
    }
    if (!token) {
      setStatus('invalid');
      return;
    }
    verifyResetToken({ token })
      .unwrap()
      .then(() => setStatus('valid'))
      .catch(() => setStatus('invalid'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, token]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const nextErrors: FieldErrors = {};
    if (!newPassword) {
      nextErrors.newPassword = {
        key: 'forgotPassword.reset.newPasswordRequired',
      };
    } else if (newPassword.length < 8) {
      nextErrors.newPassword = { key: 'forgotPassword.reset.tooShort' };
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = {
        key: 'forgotPassword.reset.confirmPasswordRequired',
      };
    } else if (newPassword !== confirmPassword) {
      nextErrors.confirmPassword = { key: 'forgotPassword.reset.mismatch' };
    }
    setErrors(nextErrors);
    if (nextErrors.newPassword || nextErrors.confirmPassword) {
      return;
    }

    try {
      await confirmResetPassword({
        newPassword,
        confirmPassword,
        token,
      }).unwrap();
      setStatus('success');
    } catch (err: any) {
      if (err?.status === 401) {
        setStatus('invalid');
        return;
      }
      setErrors({
        form: err?.data?.errorMessage
          ? { text: err.data.errorMessage }
          : { key: 'forgotPassword.reset.genericError' },
      });
    }
  };

  const text = (e?: FormError) => (e ? ('key' in e ? t(e.key) : e.text) : '');
  const newPasswordError = text(errors.newPassword);
  const confirmPasswordError = text(errors.confirmPassword);
  const formError = text(errors.form);

  if (status === 'loading') {
    return (
      <AuthPanelLayout icon="lock" title={t('forgotPassword.reset.title')}>
        <div className="flex items-center justify-center py-6">
          <svg
            className="animate-spin h-8 w-8 text-primary"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
        </div>
      </AuthPanelLayout>
    );
  }

  if (status === 'invalid') {
    return (
      <AuthPanelLayout
        icon="lock"
        title={t('forgotPassword.reset.expiredTitle')}
        subtitle={t('forgotPassword.reset.expiredText')}
      >
        <Link
          href="/forgot-password"
          className={cn(
            buttonVariants({ variant: 'primary', size: 'lg' }),
            'w-full'
          )}
        >
          {t('forgotPassword.reset.requestNewLink')}
        </Link>
      </AuthPanelLayout>
    );
  }

  if (status === 'success') {
    return (
      <AuthPanelLayout
        icon="lock"
        title={t('forgotPassword.reset.successTitle')}
        subtitle={t('forgotPassword.reset.successText')}
      >
        <Button
          variant="primary"
          size="lg"
          onClick={goToLogin}
          className="w-full"
        >
          {t('forgotPassword.reset.goToLogin')}
        </Button>
      </AuthPanelLayout>
    );
  }

  return (
    <AuthPanelLayout icon="lock" title={t('forgotPassword.reset.title')}>
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label
            htmlFor="new-password"
            className="block text-sm font-medium text-gray-700 mb-1.5"
          >
            {t('forgotPassword.reset.newPasswordLabel')}
          </label>
          <div className="relative">
            <input
              id="new-password"
              type={showNewPassword ? 'text' : 'password'}
              required
              autoFocus
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t('forgotPassword.reset.newPasswordPlaceholder')}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={
                errors.newPassword ? 'new-password-error' : undefined
              }
              className={INPUT_CLASS}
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
          {newPasswordError && (
            <span
              id="new-password-error"
              aria-live="polite"
              className="mt-1.5 block text-sm text-red-600"
            >
              {newPasswordError}
            </span>
          )}
        </div>

        <div>
          <label
            htmlFor="confirm-password"
            className="block text-sm font-medium text-gray-700 mb-1.5"
          >
            {t('forgotPassword.reset.confirmPasswordLabel')}
          </label>
          <div className="relative">
            <input
              id="confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('forgotPassword.reset.confirmPasswordPlaceholder')}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={
                errors.confirmPassword ? 'confirm-password-error' : undefined
              }
              className={INPUT_CLASS}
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
          {confirmPasswordError && (
            <span
              id="confirm-password-error"
              aria-live="polite"
              className="mt-1.5 block text-sm text-red-600"
            >
              {confirmPasswordError}
            </span>
          )}
        </div>

        {formError && (
          <div
            aria-live="polite"
            className="flex items-start gap-3 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700"
          >
            <span className="text-base leading-none">✕</span>
            <span>{formError}</span>
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isLoading}
          className="w-full"
        >
          {t('forgotPassword.reset.submitBtn')}
        </Button>
      </form>
    </AuthPanelLayout>
  );
}
