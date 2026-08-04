import { useSendInvitationMutation } from '@/modules/admin/admin';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Check, AlertCircle } from 'lucide-react';
import InviteFormFields from '../InviteFormFields';
import { isValidEmail } from '@/common/utils/formValidators';

interface AddTeamMemberProps {
  id: string;
  isOpen: boolean;
  onClose: () => void;
}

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

  const handleSendInvite = async () => {
    if (!inviteEmail.trim()) {
      setEmailError(t('createOrgModal.emailRequired'));
      return;
    }
    if (!isValidEmail(inviteEmail.trim())) {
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

          <InviteFormFields
            email={inviteEmail}
            onEmailChange={(v) => {
              setInviteEmail(v);
              setEmailError('');
            }}
            emailError={emailError}
            message={inviteMessage}
            onMessageChange={setInviteMessage}
            lang={emailLang}
            onLangChange={setEmailLang}
            disabled={isSending}
          />
        </div>

        {/* Error banner */}
        {apiError && (
          <div className="mx-6 mt-3 flex items-start gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{apiError}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center gap-3 px-6 py-5 mt-2">
          <button
            onClick={onClose}
            disabled={isSending}
            className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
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
