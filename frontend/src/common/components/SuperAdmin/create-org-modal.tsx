import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useCreateOrganizationMutation,
  useSendInvitationMutation,
  useCheckEmailAvailabilityMutation,
} from '@/modules/admin/admin';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { OrgFormFields } from './shared/OrgFormFields';
import {
  type AdminSelectorResult,
  EMPTY_ADMIN_RESULT,
} from './shared/AdminSelector';
import Modal from '@/common/components/ui/Modal';
import { EMAIL_RE } from './shared/types';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { reportGlobalWarning } from '@/common/utils/globalNotificationStore';

interface CreateOrgModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function CreateOrgModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateOrgModalProps) {
  const { t } = useTranslation();

  const [orgName, setOrgName] = useState('');
  const [orgNameError, setOrgNameError] = useState('');
  const [adminResult, setAdminResult] =
    useState<AdminSelectorResult>(EMPTY_ADMIN_RESULT);
  const [emailError, setEmailError] = useState('');
  const [submitError, setSubmitError] = useState('');

  const [successState, setSuccessState] = useState<{
    email: string | null;
  } | null>(null);

  const [createOrganization, { isLoading: isCreating }] =
    useCreateOrganizationMutation();
  const [sendInvitation, { isLoading: isSending }] =
    useSendInvitationMutation();
  const [checkEmailAvailability, { isLoading: isCheckingEmail }] =
    useCheckEmailAvailabilityMutation();

  const isLoading = isCreating || isSending || isCheckingEmail;
  const isInviteInvalid =
    adminResult.mode === 'invite' &&
    (!adminResult.email.trim() || !EMAIL_RE.test(adminResult.email.trim()));

  const reset = () => {
    setOrgName('');
    setOrgNameError('');
    setAdminResult(EMPTY_ADMIN_RESULT);
    setEmailError('');
    setSuccessState(null);
    setSubmitError('');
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
    setSubmitError('');

    if (adminResult.mode === 'invite' && !adminResult.email.trim()) {
      setEmailError(t('createOrgModal.emailRequired'));
      return;
    }
    setEmailError('');

    if (adminResult.mode === 'invite' && adminResult.email.trim()) {
      if (!EMAIL_RE.test(adminResult.email.trim())) {
        setEmailError(t('usersView.inviteModal.invalidEmail'));
        return;
      }
      try {
        const { exists } = await checkEmailAvailability(
          adminResult.email.trim()
        ).unwrap();
        if (exists) {
          setEmailError(t('createOrgModal.emailAlreadyExists'));
          return;
        }
      } catch {
        /* fall through */
      }
    }

    let orgId: string;
    try {
      const response = await createOrganization({
        body: {
          name: trimmedName,
          ...(adminResult.mode === 'existing' && adminResult.userId
            ? { admin_id: adminResult.userId }
            : {}),
        },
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
      setSubmitError(t('createOrgModal.errorMessage'));
      return;
    }

    if (adminResult.mode === 'invite' && adminResult.email.trim()) {
      try {
        await sendInvitation({
          email: adminResult.email.trim(),
          role: 'organization_admin',
          target_id: orgId,
          lang: adminResult.lang,
          ...(adminResult.message.trim()
            ? { message: adminResult.message.trim() }
            : {}),
        }).unwrap();
        setSuccessState({ email: adminResult.email.trim() });
        onSuccess?.();
        return;
      } catch (err: any) {
        const errorMsg: string = err?.data?.error?.toLowerCase() ?? '';
        const hasPendingInvite = errorMsg.includes('pending invitation');
        const userExists = err?.status === 409 && !hasPendingInvite;
        // Org was already created — inform the user clearly (partial success)
        reportGlobalWarning(
          'org-create-invite-warning',
          hasPendingInvite
            ? t('createOrgModal.orgCreatedInvitePending')
            : userExists
              ? t('createOrgModal.orgCreatedInviteEmailExists')
              : t('createOrgModal.orgCreatedInviteFailed')
        );
        reset();
        onSuccess?.();
        onClose();
        return;
      }
    }

    // Clean success (org created, no invite needed) — show a confirmation popup.
    setSuccessState({ email: null });
    onSuccess?.();
  };

  if (successState) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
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
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('createOrgModal.title')}
      subtitle={t('createOrgModal.subtitle')}
      footer={
        <>
          <Button
            variant="neutral"
            size="lg"
            onClick={handleClose}
            disabled={isLoading}
          >
            {t('buttons.cancel')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={handleSubmit}
            data-testid="create-org-submit-button"
            disabled={isLoading || orgName.trim().length < 3 || isInviteInvalid}
          >
            {isLoading ? t('createOrgModal.creatingBtn') : t('buttons.create')}
          </Button>
        </>
      }
    >
      {submitError && (
        <InlineAlert
          variant="error"
          message={submitError}
          className="mb-4"
          data-testid="create-org-modal-error"
        />
      )}
      <OrgFormFields
        orgName={orgName}
        onOrgNameChange={(v) => {
          setOrgName(v);
          const trimmed = v.trim();
          if (trimmed.length > 0 && trimmed.length < 3) {
            setOrgNameError(t('addOrgSidebar.orgNameMinLength'));
          } else {
            setOrgNameError('');
          }
        }}
        orgNameError={orgNameError}
        onAdminChange={(result) => {
          if (result.email !== adminResult.email) setEmailError('');
          setAdminResult(result);
        }}
        emailError={emailError}
      />
    </Modal>
  );
}
