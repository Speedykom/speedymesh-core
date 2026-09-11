'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { CheckCircle2 } from 'lucide-react';
import { useResetPasswordMutation } from '@/modules/user/user';
import AuthPanelLayout from '@/common/components/AuthPanelLayout';
import Button from '@/common/components/ui/Button';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordForm() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [resetPassword, { isLoading }] = useResetPasswordMutation();

  const errorText = error ? t(error) : '';

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('forgotPassword.request.emailRequired');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('forgotPassword.request.emailInvalid');
      return;
    }

    setError('');
    try {
      await resetPassword({
        email: trimmedEmail,
        user_language: (i18n.language || 'en').slice(0, 2).toUpperCase(),
      }).unwrap();
      setSubmitted(true);
    } catch {
      setError('forgotPassword.request.genericError');
    }
  };

  if (submitted) {
    return (
      <AuthPanelLayout
        icon="mail"
        title={t('forgotPassword.request.successTitle')}
      >
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl border border-emerald-200 bg-emerald-50 text-sm text-emerald-700">
          <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{t('forgotPassword.request.successText')}</span>
        </div>
      </AuthPanelLayout>
    );
  }

  return (
    <AuthPanelLayout
      icon="mail"
      title={t('forgotPassword.request.title')}
      subtitle={t('forgotPassword.request.subtitle')}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-gray-700 mb-1.5"
          >
            {t('forgotPassword.request.emailLabel')}
          </label>
          <input
            id="email"
            type="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('forgotPassword.request.emailPlaceholder')}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'email-error' : undefined}
            className="auth-input w-full px-4 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm"
          />
          {errorText && (
            <span
              id="email-error"
              aria-live="polite"
              className="mt-1.5 block text-sm text-red-600"
            >
              {errorText}
            </span>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isLoading}
          className="w-full"
        >
          {t('forgotPassword.request.submitBtn')}
        </Button>
      </form>
    </AuthPanelLayout>
  );
}
