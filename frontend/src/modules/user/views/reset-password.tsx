'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { Button } from '@tremor/react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Lock, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import {
  useVerifyResetTokenMutation,
  useConfirmResetPasswordMutation,
} from '@/modules/user/user';
import LanguageSwitcher from '@/common/components/LanguageSwitcher';
import { useAuth } from '@/common/hooks/use-auth';

type Status = 'loading' | 'invalid' | 'valid' | 'success';

type FormError = { key: string } | { text: string };

/** Field-scoped errors render under their input; `form` covers whole-request failures. */
type FieldErrors = {
  newPassword?: FormError;
  confirmPassword?: FormError;
  form?: FormError;
};

const inputClass = (hasError: boolean) =>
  `w-full pl-10 pr-10 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-1 ${hasError
    ? 'border-red-300 focus:border-red-400 focus:ring-red-400'
    : 'border-gray-200 focus:border-primary focus:ring-primary'
  }`;

export default function ResetPasswordForm() {
  const { t } = useTranslation();
  const router = useRouter();
  const { signInWithKeyCloak } = useAuth();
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

    // Report every field problem at once rather than one per submit.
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

  // Resolved at render, so a language switch re-translates visible errors.
  const text = (e?: FormError) => (e ? ('key' in e ? t(e.key) : e.text) : '');
  const newPasswordError = text(errors.newPassword);
  const confirmPasswordError = text(errors.confirmPassword);
  const formError = text(errors.form);

  let content: JSX.Element;

  if (status === 'loading') {
    content = (
      <div className="flex items-center justify-center py-10">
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
    );
  } else if (status === 'invalid') {
    content = (
      <div className="space-y-4 text-center">
        <h1 className="font-bold text-3xl text-gray-900">
          {t('forgotPassword.reset.expiredTitle')}
        </h1>
        <p className="text-gray-600 text-sm leading-relaxed">
          {t('forgotPassword.reset.expiredText')}
        </p>
        <Link href="/forgot-password" className="inline-block pt-4">
          <Button className="w-full bg-primary hover:bg-primary text-white rounded-lg border-0 py-4 text-base font-medium">
            {t('forgotPassword.reset.requestNewLink')}
          </Button>
        </Link>
      </div>
    );
  } else if (status === 'success') {
    content = (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="w-12 h-12 text-primary mx-auto" />
        <h1 className="font-bold text-2xl text-gray-900">
          {t('forgotPassword.reset.successTitle')}
        </h1>
        <p className="text-gray-600 text-sm leading-relaxed">
          {t('forgotPassword.reset.successText')}
        </p>
        <Button
          onClick={signInWithKeyCloak}
          className="w-full bg-primary hover:bg-primary text-white rounded-lg border-0 py-4 text-base font-medium"
        >
          {t('forgotPassword.reset.goToLogin')}
        </Button>
      </div>
    );
  } else {
    content = (
      <>
        <h1 className="font-bold text-3xl text-gray-900 mb-8">
          {t('forgotPassword.reset.title')}
        </h1>
        {/* noValidate: the browser's native bubble ignores design, so validate in JS. */}
        <form onSubmit={handleSubmit} noValidate className="w-full space-y-5">
          <div>
            <label className="block text-sm text-gray-700 mb-1">
              {t('forgotPassword.reset.newPasswordLabel')}
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('forgotPassword.reset.newPasswordPlaceholder')}
                aria-invalid={Boolean(errors.newPassword)}
                aria-describedby={
                  errors.newPassword ? 'new-password-error' : undefined
                }
                className={inputClass(Boolean(errors.newPassword))}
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
              <p
                id="new-password-error"
                aria-live="polite"
                className="mt-2 text-sm text-red-600"
              >
                {newPasswordError}
              </p>
            )}
          </div>
          <div>
            <label className="block text-sm text-gray-700 mb-1">
              {t('forgotPassword.reset.confirmPasswordLabel')}
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t(
                  'forgotPassword.reset.confirmPasswordPlaceholder'
                )}
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={
                  errors.confirmPassword ? 'confirm-password-error' : undefined
                }
                className={inputClass(Boolean(errors.confirmPassword))}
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
              <p
                id="confirm-password-error"
                aria-live="polite"
                className="mt-2 text-sm text-red-600"
              >
                {confirmPasswordError}
              </p>
            )}
          </div>
          {formError && (
            <p aria-live="polite" className="text-sm text-red-600">
              {formError}
            </p>
          )}
          <Button
            type="submit"
            loading={isLoading}
            disabled={isLoading}
            className="w-full bg-primary hover:bg-primary text-white rounded-lg border-0 py-4 text-base font-medium"
          >
            {t('forgotPassword.reset.submitBtn')}
          </Button>
        </form>
      </>
    );
  }

  const card = (
    <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 shadow-sm p-8 sm:p-10">
      {content}
    </div>
  );

  return (
    <div className="font-poppins bg-white min-h-screen">
      <div className="fixed top-5 right-6 z-50">
        <LanguageSwitcher />
      </div>

      <div className="hidden md:flex flex-row justify-center items-center min-h-screen gap-x-20 px-10">
        {card}
        <Image
          src={'/speedymesh/speedymesh.png'}
          width={320}
          height={320}
          alt={'SpeedyMesh logo'}
        />
      </div>

      <div className="flex md:hidden flex-col justify-center items-center min-h-screen px-6 py-16">
        <div className="mb-10">
          <Image
            src={'/speedymesh/speedymesh.png'}
            width={220}
            height={220}
            alt={'SpeedyMesh logo'}
          />
        </div>
        {card}
      </div>
    </div>
  );
}
