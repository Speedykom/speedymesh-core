import {
  useGetOrganizationQuery,
  useUpdateOrganizationMutation,
  useSendInvitationMutation,
} from '@/modules/admin/admin';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OrgFormFields, type CurrentOrgAdmin } from '../shared/OrgFormFields';
import {
  type AdminSelectorResult,
  EMPTY_ADMIN_RESULT,
} from '../shared/AdminSelector';
import Modal from '@/common/components/ui/Modal';
import { EMAIL_RE } from '../shared/types';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { reportGlobalWarning } from '@/common/utils/globalNotificationStore';

interface EditOrgModalProps {
  isOpen: boolean;
  onClose: () => void;
  orgId: string | null;
}

export default function EditOrgModal({
  isOpen,
  onClose,
  orgId,
}: EditOrgModalProps) {
  const { t } = useTranslation();

  const [updateOrganization, { isLoading: isUpdating }] =
    useUpdateOrganizationMutation();
  const [sendInvitation, { isLoading: isSending }] =
    useSendInvitationMutation();

  const { data, isLoading: isOrgLoading } = useGetOrganizationQuery(
    { id: orgId ?? '' },
    { skip: !orgId || !isOpen }
  );

  const currentAdmin: CurrentOrgAdmin | undefined = useMemo(() => {
    const u = data?.organization_admin?.[0];
    if (!u) return undefined;
    return {
      id: u.id,
      fullName:
        `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.username || '',
      email: u.email,
    };
  }, [data]);

  const [orgName, setOrgName] = useState('');
  const [orgNameError, setOrgNameError] = useState('');
  const [adminResult, setAdminResult] =
    useState<AdminSelectorResult>(EMPTY_ADMIN_RESULT);
  const [emailError, setEmailError] = useState('');
  const [successState, setSuccessState] = useState<{
    email: string | null;
    message: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (data && isOpen) setOrgName(data.organization_name ?? '');
  }, [data, isOpen, orgId]);

  // A leftover success screen from a previous edit must not surface again —
  // neither while closed nor when reopened for a different (or the same) org.
  useEffect(() => {
    if (isOpen) {
      setSuccessState(null);
      setSubmitError('');
    }
  }, [isOpen, orgId]);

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

  const changeMessage = (nameChanged: boolean, adminChanged: boolean) => {
    if (nameChanged && adminChanged)
      return t('editOrgSidebar.successNameAndAdminUpdated');
    if (adminChanged) return t('editOrgSidebar.successAdminUpdated');
    if (nameChanged) return t('editOrgSidebar.successNameUpdated');
    return t('editOrgSidebar.successNoChanges');
  };

  const handleSubmit = async () => {
    const trimmed = orgName.trim();
    if (!trimmed) {
      setOrgNameError(t('editOrgSidebar.orgNameRequired'));
      return;
    }
    if (trimmed.length < 3) {
      setOrgNameError(t('editOrgSidebar.orgNameMinLength', { minLength: 3 }));
      return;
    }
    setOrgNameError('');
    setSubmitError('');

    const nameChanged = trimmed !== (data?.organization_name ?? '').trim();

    if (adminResult.mode === 'invite') {
      if (!adminResult.email.trim()) {
        setEmailError(t('createOrgModal.emailRequired'));
        return;
      }
      if (!EMAIL_RE.test(adminResult.email.trim())) {
        setEmailError(t('usersView.inviteModal.invalidEmail'));
        return;
      }
      setEmailError('');

      try {
        await updateOrganization({
          id: orgId ?? '',
          body: {
            organization_name: trimmed,
            ...(currentAdmin ? { organization_admin: currentAdmin.id } : {}),
          } as any,
        }).unwrap();
      } catch {
        setSubmitError(t('editOrgSidebar.errorMessage'));
        return;
      }

      try {
        await sendInvitation({
          email: adminResult.email.trim(),
          role: 'organization_admin',
          target_id: orgId ?? undefined,
          lang: adminResult.lang,
          ...(adminResult.message.trim()
            ? { message: adminResult.message.trim() }
            : {}),
        }).unwrap();
        setSuccessState({
          email: adminResult.email.trim(),
          message: nameChanged
            ? t('editOrgSidebar.successNameUpdatedWithInvite')
            : t('editOrgSidebar.successInviteSent'),
        });
        return;
      } catch (err: any) {
        const errorMsg: string = err?.data?.error?.toLowerCase() ?? '';
        const reason = errorMsg.includes('pending')
          ? t('editOrgSidebar.invitePending')
          : err?.status === 409
            ? t('editOrgSidebar.inviteEmailExists')
            : t('editOrgSidebar.inviteFailed');
        reportGlobalWarning(
          'org-edit-invite-warning',
          nameChanged
            ? `${t('editOrgSidebar.successNameUpdated')} ${reason}`
            : reason
        );
      }
      handleClose();
      return;
    }

    if (adminResult.mode === 'existing') {
      if (!adminResult.userId) return;
      try {
        await updateOrganization({
          id: orgId ?? '',
          body: {
            organization_name: trimmed,
            organization_admin: adminResult.userId,
          } as any,
        }).unwrap();
        setSuccessState({
          email: null,
          message: changeMessage(
            nameChanged,
            adminResult.userId !== currentAdmin?.id
          ),
        });
      } catch (err: any) {
        const msg: string = err?.data?.error ?? '';
        setSubmitError(
          msg.includes('already owns')
            ? t('editOrgSidebar.adminAlreadyOwnsOrg')
            : t('editOrgSidebar.errorMessage')
        );
      }
      return;
    }

    try {
      await updateOrganization({
        id: orgId ?? '',
        body: {
          organization_name: trimmed,
          ...(currentAdmin ? { organization_admin: currentAdmin.id } : {}),
        } as any,
      }).unwrap();
      setSuccessState({
        email: null,
        message: changeMessage(nameChanged, false),
      });
    } catch {
      setSubmitError(t('editOrgSidebar.errorMessage'));
    }
  };

  const isLoading = isUpdating || isSending;
  const submitDisabled =
    isLoading ||
    orgName.trim().length < 3 ||
    (adminResult.mode === 'existing' && !adminResult.userId) ||
    (adminResult.mode === 'invite' &&
      (!adminResult.email.trim() || !EMAIL_RE.test(adminResult.email.trim())));

  if (successState && isOpen) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('editOrgSidebar.successTitle')}
        message={successState.message}
        detail={successState.email ?? undefined}
        confirmLabel={t('buttons.close')}
        onClose={handleClose}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('editOrgSidebar.editOrgLabel')}
      subtitle={t('editOrgSidebar.editOrgText')}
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
            disabled={submitDisabled}
          >
            {isLoading
              ? t('editOrgSidebar.updatingBtn')
              : t('editOrgSidebar.updateBtn')}
          </Button>
        </>
      }
    >
      {submitError && (
        <InlineAlert
          variant="error"
          message={submitError}
          className="mb-4"
          data-testid="edit-org-modal-error"
        />
      )}
      <OrgFormFields
        orgName={orgName}
        onOrgNameChange={(v) => {
          setOrgName(v);
          const trimmed = v.trim();
          if (trimmed.length > 0 && trimmed.length < 3) {
            setOrgNameError(
              t('editOrgSidebar.orgNameMinLength', { minLength: 3 })
            );
          } else {
            setOrgNameError('');
          }
        }}
        orgNameError={orgNameError}
        isLoadingOrg={isOrgLoading}
        currentAdmin={currentAdmin}
        onAdminChange={(result) => {
          if (result.email !== adminResult.email) setEmailError('');
          setAdminResult(result);
        }}
        emailError={emailError}
        inviteNote={currentAdmin ? t('editOrgSidebar.inviteNote') : undefined}
        excludeOrgId={orgId ?? undefined}
      />
    </Modal>
  );
}
