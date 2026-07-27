import { useSendInvitationMutation } from '@/modules/admin/admin';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Mail, Check } from 'lucide-react';

interface AddTeamMemberProps {
  id: string;
  isOpen: boolean;
  onClose: () => void;
}

const MAX_MESSAGE = 300;

export default function AddTeamMember({
  id,
  isOpen,
  onClose,
}: AddTeamMemberProps) {
  const [sendInvitation, { isLoading: isSending }] =
    useSendInvitationMutation();
  const { t } = useTranslation();

  const [step, setStep] = useState<'form' | 'success'>('form');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [emailLang, setEmailLang] = useState<'EN' | 'FR'>('EN');
  const [emailError, setEmailError] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setStep('form');
      setInviteEmail('');
      setInviteMessage('');
      setEmailLang('EN');
      setEmailError('');
      setApiError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const validateEmail = (email: string) =>
    /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email);

  const handleSendInvite = async () => {
    if (!validateEmail(inviteEmail)) {
      setEmailError(t('addMemberSidebar.validation.invalidEmail'));
      return;
    }
    setEmailError('');
    setApiError(null);
    try {
      await sendInvitation({
        email: inviteEmail,
        role: 'standard_user',
        target_id: id,
        message: inviteMessage.trim() || undefined,
        lang: emailLang,
      }).unwrap();
      setStep('success');
    } catch (err: any) {
      const raw: string = err?.data?.error || err?.error || String(err);
      if (/already.*invited|pending.*invitation/i.test(raw)) {
        setApiError(t('addMemberSidebar.errorAlreadyInvited'));
      } else {
        setApiError(t('addMemberSidebar.errorGeneric'));
      }
    }
  };

  // ── Success screen ──────────────────────────────────────────────────────────
  if (step === 'success') {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center">
        <div
          className="absolute inset-0 bg-black/40"
          onClick={() => {
            onClose();
            window.location.reload();
          }}
        />
        <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4 px-8 py-10 flex flex-col items-center text-center">
          <div className="w-[72px] h-[72px] bg-primary rounded-full flex items-center justify-center mb-5">
            <Check className="w-9 h-9 text-white" strokeWidth={2} />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            {t('addMemberSidebar.successInviteTitle')}
          </h2>
          <p className="text-sm text-gray-500 mb-7">
            {t('addMemberSidebar.successInviteDesc')}
            <br />
            <span className="font-semibold text-gray-700">
              &quot;{inviteEmail}&quot;
            </span>
          </p>
          <button
            onClick={() => {
              onClose();
              window.location.reload();
            }}
            className="w-full px-4 py-3 bg-primary hover:bg-primary/90 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {t('addMemberSidebar.viewUser')}
          </button>
        </div>
      </div>
    );
  }

  // ── Form screen ─────────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4 flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">
              {t('addMemberSidebar.inviteUser')}
            </h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {t('addMemberSidebar.inviteUserSubtitle')}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors ml-4 mt-0.5"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 pb-2 space-y-4">
          {/* Role badge */}
          <div className="px-4 py-3 bg-[#eef2ff] rounded-lg">
            <p className="text-sm font-semibold text-[#3730a3]">
              {t('addMemberSidebar.roleBadgeTitle')}
            </p>
            <p className="text-xs text-[#4f46e5] mt-0.5">
              {t('addMemberSidebar.roleBadgeNote')}
            </p>
          </div>

          {/* Email */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              {t('addMemberSidebar.emailLabel')}
              <span className="text-red-500 ml-0.5">*</span>
            </label>
            <div className="relative">
              <Mail
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => {
                  setInviteEmail(e.target.value);
                  setEmailError('');
                }}
                className={`w-full pl-9 pr-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white ${emailError ? 'border-red-400' : 'border-gray-300'}`}
                placeholder={t('addMemberSidebar.emailPlaceholder')}
              />
            </div>
            {emailError && (
              <p className="text-red-500 text-xs mt-1">{emailError}</p>
            )}
          </div>

          {/* Invitation message */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              {t('addMemberSidebar.invitationMessage')}
              <span className="ml-1 text-xs font-normal text-gray-400">
                ({t('addMemberSidebar.optional')})
              </span>
            </label>
            <textarea
              value={inviteMessage}
              onChange={(e) =>
                setInviteMessage(e.target.value.slice(0, MAX_MESSAGE))
              }
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white resize-none"
              placeholder={t('addMemberSidebar.personalMessagePlaceholder')}
            />
            <p className="text-xs text-gray-400 mt-1">
              {inviteMessage.length}/{MAX_MESSAGE}{' '}
              {t('addMemberSidebar.characters')}
            </p>
          </div>

          {/* Email language toggle */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              {t('addMemberSidebar.emailLanguage')}
            </label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setEmailLang('EN')}
                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${emailLang === 'EN' ? 'bg-primary text-white' : 'bg-white text-gray-600 border border-gray-300 hover:bg-gray-50'}`}
              >
                {t('addMemberSidebar.english')}
              </button>
              <button
                type="button"
                onClick={() => setEmailLang('FR')}
                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${emailLang === 'FR' ? 'bg-primary text-white' : 'bg-white text-gray-600 border border-gray-300 hover:bg-gray-50'}`}
              >
                {t('addMemberSidebar.french')}
              </button>
            </div>
          </div>
        </div>

        {/* Error banner */}
        {apiError && (
          <div className="mx-6 mt-3 flex items-start gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            <svg
              className="w-4 h-4 mt-0.5 flex-shrink-0"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
            <span>{apiError}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center gap-3 px-6 py-5 mt-2">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium rounded-lg transition-colors"
          >
            {t('addMemberSidebar.cancel')}
          </button>
          <button
            onClick={handleSendInvite}
            disabled={!inviteEmail || isSending}
            className="flex-1 px-4 py-2.5 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSending
              ? t('addMemberSidebar.sending')
              : t('addMemberSidebar.sendInvite')}
          </button>
        </div>
      </div>
    </div>
  );
}
