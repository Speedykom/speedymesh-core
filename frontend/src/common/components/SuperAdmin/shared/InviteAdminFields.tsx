import { useState } from 'react';
import { Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EMAIL_RE } from './types';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';

const MAX_MESSAGE = 300;

export interface InviteAdminFieldsProps {
  email: string;
  onEmailChange: (v: string) => void;
  emailError?: string;
  message: string;
  onMessageChange: (v: string) => void;
  lang: 'EN' | 'FR';
  onLangChange: (v: 'EN' | 'FR') => void;
  className?: string;
  disabled?: boolean;
}

export function InviteAdminFields({
  email,
  onEmailChange,
  emailError,
  message,
  onMessageChange,
  lang,
  onLangChange,
  className = '',
  disabled,
}: InviteAdminFieldsProps) {
  const { t } = useTranslation();
  const [localEmailError, setLocalEmailError] = useState('');

  const handleEmailChange = (v: string) => {
    onEmailChange(v);
    if (v && !EMAIL_RE.test(v.trim())) {
      setLocalEmailError(t('usersView.inviteModal.invalidEmail'));
    } else {
      setLocalEmailError('');
    }
  };

  const displayEmailError = emailError || localEmailError;

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Email */}
      <Input
        type="email"
        label={t('usersView.inviteModal.emailLabel')}
        required
        value={email}
        onChange={(e) => handleEmailChange(e.target.value)}
        disabled={disabled}
        placeholder={t('usersView.inviteModal.emailPlaceholder')}
        leadingIcon={<Mail className="w-4 h-4" />}
        error={displayEmailError}
      />

      {/* Message */}
      <div>
        <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
          {t('usersView.inviteModal.messageLabel')}{' '}
          <span className="text-gray-400 text-[12px] font-normal">
            {t('usersView.inviteModal.optional')}
          </span>
        </label>
        <Textarea
          value={message}
          onChange={(e) =>
            onMessageChange(e.target.value.slice(0, MAX_MESSAGE))
          }
          disabled={disabled}
          placeholder={t('usersView.inviteModal.messagePlaceholder')}
          maxLength={MAX_MESSAGE}
          showCharCount
          formatCharCount={(count, max) =>
            t('usersView.inviteModal.characters', { count, max })
          }
        />
      </div>

      {/* Language */}
      <div>
        <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
          {t('usersView.inviteModal.langLabel')}
        </label>
        <div className="flex gap-2">
          {(['EN', 'FR'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => onLangChange(l)}
              disabled={disabled}
              className={`flex-1 py-2 rounded-lg border text-[13.5px] font-medium transition-colors disabled:opacity-50 ${
                lang === l
                  ? 'bg-primary border-primary text-white shadow-sm'
                  : 'bg-white border-gray-200 text-gray-600 hover:border-primary hover:text-primary'
              }`}
            >
              {l === 'EN'
                ? t('usersView.inviteModal.langEN')
                : t('usersView.inviteModal.langFR')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
