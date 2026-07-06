import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Mail } from 'lucide-react';
import {
  useCreateOrganizationMutation,
  useSendInvitationMutation,
  useCheckEmailAvailabilityMutation,
} from '@/modules/admin/admin';
import { toast } from 'react-toastify';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface CreateOrgModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CreateOrgModal({
  isOpen,
  onClose,
}: CreateOrgModalProps) {
  const { t } = useTranslation();

  const [orgName, setOrgName] = useState('');
  const [orgNameError, setOrgNameError] = useState('');

  const [successState, setSuccessState] = useState<{
    email: string | null;
  } | null>(null);

  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [lang, setLang] = useState<'EN' | 'FR'>('EN');
  const [message, setMessage] = useState('');

  const [createOrganization, { isLoading: isCreating }] =
    useCreateOrganizationMutation();
  const [sendInvitation, { isLoading: isSending }] =
    useSendInvitationMutation();
  const [checkEmailAvailability, { isLoading: isCheckingEmail }] =
    useCheckEmailAvailabilityMutation();

  const isLoading = isCreating || isSending || isCheckingEmail;

  const reset = () => {
    setOrgName('');
    setOrgNameError('');
    setShowInvite(false);
    setEmail('');
    setEmailError('');
    setLang('EN');
    setMessage('');
    setSuccessState(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async () => {
    const trimmedName = orgName.trim();
    if (!trimmedName) {
      setOrgNameError(t('addOrgSidebar.orgName'));
      return;
    }
    if (trimmedName.length < 3) {
      setOrgNameError(t('addOrgSidebar.orgNameMinLength'));
      return;
    }
    setOrgNameError('');

    if (showInvite && !email.trim()) {
      setEmailError(t('createOrgModal.emailRequired'));
      return;
    }
    setEmailError('');

    // Pre-flight: check if the email is already taken before creating the org
    if (showInvite && email.trim()) {
      try {
        const { exists } = await checkEmailAvailability(email.trim()).unwrap();
        if (exists) {
          setEmailError(t('createOrgModal.emailAlreadyExists'));
          return;
        }
      } catch {
        // If the check fails, fall through and let the invitation step handle it
      }
    }

    // Step 1: create the organisation
    let orgId: string;
    try {
      const response = await createOrganization({
        body: { name: trimmedName },
      }).unwrap();

      if (
        response.validation?.includes('already exist') ||
        response.error?.includes('already exists')
      ) {
        setOrgNameError(t('organizationDetails.organizationNameAlreadyExists'));
        return;
      }

      orgId = response.id;
    } catch {
      toast.error(t('createOrgModal.errorMessage'));
      return;
    }

    // Step 2: send invitation if the invite section is filled
    if (showInvite && email.trim()) {
      try {
        await sendInvitation({
          email: email.trim(),
          role: 'organization_admin',
          target_id: orgId,
          lang,
          ...(message.trim() ? { message: message.trim() } : {}),
        }).unwrap();
        setSuccessState({ email: email.trim() });
        return;
      } catch (err: any) {
        const errorMsg: string = err?.data?.error?.toLowerCase() ?? '';
        const hasPendingInvite = errorMsg.includes('pending invitation');
        const userExists = err?.status === 409 && !hasPendingInvite;
        // Org was already created — inform the user clearly (partial success)
        toast.warning(
          hasPendingInvite
            ? t('createOrgModal.orgCreatedInvitePending')
            : userExists
              ? t('createOrgModal.orgCreatedInviteEmailExists')
              : t('createOrgModal.orgCreatedInviteFailed')
        );
        reset();
        onClose();
        return;
      }
    }

    // Clean success (org created, no invite needed) — show a confirmation popup
    // instead of a toast, so org creation gives the same feedback as other actions.
    setSuccessState({ email: null });
  };

  if (!isOpen) return null;

  if (successState) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        zIndexClassName="z-[80]"
        title={t('createOrgModal.successTitle')}
        message={
          successState.email
            ? t('createOrgModal.successMessageWithInvite')
            : t('createOrgModal.successMessage')
        }
        detail={successState.email ?? undefined}
        confirmLabel={t('buttons.close')}
        onClose={() => {
          reset();
          onClose();
        }}
      />
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-[10000]"
        onClick={handleClose}
      />

      {/* Modal */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[10001] bg-white rounded-[16px] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)] w-full max-w-[448px] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-6 border-b border-[#e5e7eb]">
          <div className="flex flex-col gap-1">
            <h2 className="text-[20px] leading-7 font-normal text-[#111827]">
              {t('createOrgModal.title')}
            </h2>
            <p className="text-[14px] leading-5 font-normal text-[#6b7280]">
              {t('createOrgModal.subtitle')}
            </p>
          </div>
          <button
            onClick={handleClose}
            className="ml-3 p-1 rounded-lg hover:bg-gray-100 transition-colors flex-shrink-0"
          >
            <X className="w-5 h-5 text-[#6b7280]" />
          </button>
        </div>

        {/* Form */}
        <div className="flex flex-col gap-6 px-6 py-6">
          {/* Organisation Name */}
          <div className="flex flex-col gap-2">
            <label className="text-[14px] leading-5 text-[#111827]">
              {t('createOrgModal.orgNameLabel')}{' '}
              <span className="text-[#fb2c36]">*</span>
            </label>
            <input
              type="text"
              value={orgName}
              onChange={(e) => {
                setOrgName(e.target.value);
                setOrgNameError('');
              }}
              placeholder={t('createOrgModal.orgNamePlaceholder')}
              className="w-full px-[16px] py-[13px] border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#111827] placeholder-[rgba(10,10,10,0.45)] outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] transition-colors"
            />
            {orgNameError && (
              <span className="text-[13px] text-[#ef4444]">{orgNameError}</span>
            )}
          </div>

          {/* Invite Administrator */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[14px] leading-5 text-[#111827]">
                {t('createOrgModal.inviteAdminLabel')}
              </label>
              <button
                type="button"
                onClick={() => setShowInvite((v) => !v)}
                className="flex items-center gap-1 text-[12px] leading-4 text-[#56a09a] hover:text-[#4a908a] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('createOrgModal.inviteNewAdmin')}
              </button>
            </div>

            {showInvite && (
              <div className="space-y-4">
                {/* Email */}
                <div>
                  <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                    {t('createOrgModal.emailLabel')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setEmailError('');
                      }}
                      placeholder={t('usersView.inviteModal.emailPlaceholder')}
                      className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow"
                    />
                  </div>
                  {emailError && (
                    <p className="text-[12.5px] text-red-500 mt-1.5">
                      {emailError}
                    </p>
                  )}
                </div>

                {/* Message */}
                <div>
                  <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                    {t('createOrgModal.messageLabel')}{' '}
                    <span className="text-gray-400 text-[12px] font-normal">
                      {t('usersView.inviteModal.optional')}
                    </span>
                  </label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value.slice(0, 300))}
                    placeholder={t('createOrgModal.messagePlaceholder')}
                    rows={4}
                    className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow resize-none"
                  />
                  <p className="text-[12px] text-gray-400 mt-1">
                    {t('usersView.inviteModal.characters', {
                      count: message.length,
                      max: 300,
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
                        onClick={() => setLang(l)}
                        className={`flex-1 py-2 rounded-lg border text-[13.5px] font-medium transition-colors ${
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
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={isLoading}
              className="flex-1 h-[46px] border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#6b7280] hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              {t('createOrgModal.cancelBtn')}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isLoading}
              className="flex-1 h-[46px] bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] rounded-[10px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading
                ? t('createOrgModal.creatingBtn')
                : t('createOrgModal.createBtn')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
