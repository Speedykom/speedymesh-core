import { Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const MAX_MESSAGE = 300;

export interface InviteFormFieldsProps {
  email: string;
  onEmailChange: (v: string) => void;
  emailError?: string;
  message: string;
  onMessageChange: (v: string) => void;
  lang: 'EN' | 'FR';
  onLangChange: (v: 'EN' | 'FR') => void;
  disabled?: boolean;
}

export default function InviteFormFields({
  email,
  onEmailChange,
  emailError,
  message,
  onMessageChange,
  lang,
  onLangChange,
  disabled,
}: InviteFormFieldsProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-3">
      {/* Email */}
      <div>
        <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
          {t('usersView.inviteModal.emailLabel')}{' '}
          <span className="text-red-500">*</span>
        </label>
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
            <Mail className="w-4 h-4" />
          </div>
          <input
            type="email"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            disabled={disabled}
            placeholder={t('usersView.inviteModal.emailPlaceholder')}
            className={`block w-full pl-10 pr-4 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow disabled:opacity-50 ${emailError ? 'border-red-400' : 'border-gray-200'}`}
          />
        </div>
        {emailError && (
          <p className="text-[12.5px] text-red-500 mt-1.5">{emailError}</p>
        )}
      </div>

      {/* Message */}
      <div>
        <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
          {t('usersView.inviteModal.messageLabel')}{' '}
          <span className="text-gray-400 text-[12px] font-normal">
            {t('usersView.inviteModal.optional')}
          </span>
        </label>
        <textarea
          value={message}
          onChange={(e) =>
            onMessageChange(e.target.value.slice(0, MAX_MESSAGE))
          }
          disabled={disabled}
          placeholder={t('usersView.inviteModal.messagePlaceholder')}
          rows={3}
          className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow resize-none disabled:opacity-50"
        />
        <p
          className={`text-[12px] mt-1 ${message.length >= MAX_MESSAGE ? 'text-red-500' : message.length >= MAX_MESSAGE * 0.8 ? 'text-amber-500' : 'text-gray-400'}`}
        >
          {t('usersView.inviteModal.characters', {
            count: message.length,
            max: MAX_MESSAGE,
          })}
        </p>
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
                  ? 'bg-[#5ca69e] border-[#5ca69e] text-white shadow-sm'
                  : 'bg-white border-gray-200 text-gray-600 hover:border-[#5ca69e] hover:text-[#5ca69e]'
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
