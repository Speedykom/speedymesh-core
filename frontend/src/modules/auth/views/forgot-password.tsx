'use client';

import { useState } from 'react';
import { Button } from '@tremor/react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { Mail, CheckCircle2 } from 'lucide-react';
import { useResetPasswordMutation } from '@/modules/user/user';
import LanguageSwitcher from '@/common/components/LanguageSwitcher';
import { useAuth } from '@/common/hooks/use-auth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FormError = { key: string } | { text: string };

export default function ForgotPasswordForm() {
  const { t } = useTranslation();
  const { signInWithKeyCloak } = useAuth();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [resetPassword, { isLoading }] = useResetPasswordMutation();

  // Resolved at render, so a language switch re-translates a visible error.
  const errorText = error ? ('key' in error ? t(error.key) : error.text) : '';

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError({ key: 'forgotPassword.request.emailRequired' });
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError({ key: 'forgotPassword.request.emailInvalid' });
      return;
    }

    setError(null);
    try {
      await resetPassword({ email: trimmedEmail }).unwrap();
      setSubmitted(true);
    } catch (err: any) {
      setError(
        err?.data?.errorMessage
          ? { text: err.data.errorMessage }
          : { key: 'forgotPassword.request.genericError' }
      );
    }
  };

  const formPanel = submitted ? (
    <div className="space-y-4 text-center">
      <CheckCircle2 className="w-12 h-12 text-primary mx-auto" />
      <h2 className="font-bold text-2xl text-gray-900">
        {t('forgotPassword.request.successTitle')}
      </h2>
      <p className="text-gray-600 text-sm leading-relaxed">
        {t('forgotPassword.request.successText')}
      </p>
      <button
        type="button"
        onClick={signInWithKeyCloak}
        className="inline-block text-primary text-sm font-medium hover:underline"
      >
        {t('forgotPassword.request.backToLogin')}
      </button>
    </div>
  ) : (
    <form onSubmit={handleSubmit} noValidate className="w-full space-y-5">
      {/* noValidate: the browser's native bubble ignores design, so validate in JS. */}
      <div>
        <label className="block text-sm text-gray-700 mb-1">
          {t('forgotPassword.request.emailLabel')}
        </label>
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('forgotPassword.request.emailPlaceholder')}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'email-error' : undefined}
            className={`w-full pl-10 pr-3 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-1 ${error
                ? 'border-red-300 focus:border-red-400 focus:ring-red-400'
                : 'border-gray-200 focus:border-primary focus:ring-primary'
              }`}
          />
        </div>
        {errorText && (
          <p
            id="email-error"
            aria-live="polite"
            className="mt-2 text-sm text-red-600"
          >
            {errorText}
          </p>
        )}
      </div>
      <Button
        type="submit"
        loading={isLoading}
        disabled={isLoading}
        className="w-full bg-primary hover:bg-primary text-white rounded-lg border-0 py-4 text-base font-medium"
      >
        {t('forgotPassword.request.submitBtn')}
      </Button>
      <button
        type="button"
        onClick={signInWithKeyCloak}
        className="block w-full text-center text-primary text-sm font-medium hover:underline"
      >
        {t('forgotPassword.request.backToLogin')}
      </button>
    </form>
  );

  const card = (
    <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 shadow-sm p-8 sm:p-10">
      <div className="space-y-2 mb-8">
        <h1 className="font-bold text-3xl text-gray-900">
          {t('forgotPassword.request.title')}
        </h1>
        <p className="text-gray-600 text-sm leading-relaxed">
          {t('forgotPassword.request.subtitle')}
        </p>
      </div>
      {formPanel}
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
