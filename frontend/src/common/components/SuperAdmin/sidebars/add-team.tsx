import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useRouter } from 'next/router';
import {
  useCreateTeamMutation,
  useDeleteTeamMutation,
  useSendInvitationMutation,
} from '@/modules/admin/admin';
import { TeamFormFields } from '../shared/TeamFormFields';
import {
  type AdminSelectorResult,
  EMPTY_ADMIN_RESULT,
} from '../shared/AdminSelector';
import Modal from '@/common/components/ui/Modal';
import { EMAIL_RE } from '../shared/types';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { reportGlobalWarning } from '@/common/utils/globalNotificationStore';

export default function CreateTeamModal({
  isOpen,
  onClose,
  organization_name,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  organization_name: string;
  /** Called once the team has really been created (and its admin invited). */
  onSuccess?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [createTeam, { isLoading }] = useCreateTeamMutation();
  const [deleteTeam] = useDeleteTeamMutation();
  const [sendInvitation, { isLoading: isSendingInvite }] =
    useSendInvitationMutation();

  const [createdTeam, setCreatedTeam] = useState<{
    name: string;
    id: string;
  } | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamNameError, setTeamNameError] = useState('');
  const [adminResult, setAdminResult] =
    useState<AdminSelectorResult>(EMPTY_ADMIN_RESULT);
  const [inviteEmailError, setInviteEmailError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setTeamName('');
      setTeamNameError('');
      setAdminResult(EMPTY_ADMIN_RESULT);
      setInviteEmailError('');
      setCreatedTeam(null);
      setFormError('');
    }
  }, [isOpen]);

  const handleSubmit = async () => {
    const trimmedName = teamName.trim();
    if (!trimmedName) {
      setTeamNameError(t('addTeamSidebar.managementValidationFields.teamName'));
      return;
    }
    if (trimmedName.length < 3) {
      setTeamNameError(t('addTeamSidebar.teamNameMinLength'));
      return;
    }
    setTeamNameError('');
    setFormError('');

    if (!organization_name) {
      setFormError(t('addTeamSidebar.errors.unexpectedError'));
      return;
    }

    let newTeamId = '';
    try {
      const result = await createTeam({
        team_name: trimmedName,
        team_admin_id:
          adminResult.mode === 'existing' ? (adminResult.userId ?? '') : '',
        organization_name,
      }).unwrap();
      newTeamId = result?.created_group?.id ?? '';
    } catch (err: any) {
      const msg = err?.data?.error || '';
      setFormError(
        msg.includes('Sibling group named') || msg.includes('already exists')
          ? t('addTeamSidebar.errors.teamNameAlreadyExists')
          : t('addTeamSidebar.errors.unexpectedError')
      );
      return;
    }

    if (adminResult.mode === 'invite' && adminResult.email.trim()) {
      try {
        await sendInvitation({
          email: adminResult.email.trim(),
          role: 'team_admin',
          target_id: newTeamId,
          message: adminResult.message || undefined,
          lang:
            adminResult.lang ||
            i18n.language?.toUpperCase().slice(0, 2) ||
            'EN',
        }).unwrap();
      } catch (err: any) {
        // 502: only the email failed. The team is fine, so keep it and say the
        // administrator can be invited again from the team's edit form.
        if (err?.status === 502) {
          reportGlobalWarning(
            'team-create-invite-warning',
            t('createTeamModal.inviteEmailFailed')
          );
          setCreatedTeam({ name: trimmedName, id: newTeamId });
          return;
        }
        try {
          await deleteTeam({ id: newTeamId }).unwrap();
        } catch {}
        setFormError(
          err?.data?.error || t('addTeamSidebar.errors.unexpectedError')
        );
        return;
      }
    }

    setCreatedTeam({ name: trimmedName, id: newTeamId });
    onSuccess?.();
  };

  // Success screen
  if (createdTeam) {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center">
        <div className="absolute inset-0 bg-black/50" onClick={onClose} />
        <div className="relative bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 z-10 p-8 flex flex-col items-center text-center">
          <div className="w-16 h-16 bg-primary rounded-full flex items-center justify-center mb-5">
            <Check size={32} className="text-white" strokeWidth={3} />
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {t('createTeamModal.successTitle')}
          </h2>
          <p className="text-sm text-gray-500 mb-7">
            {t('createTeamModal.successDesc', { name: createdTeam.name })}
          </p>
          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              router.push('/organizations/teams');
              onClose();
            }}
            className="w-full"
          >
            {t('createTeamModal.viewUserBtn')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('createTeamModal.title')}
      subtitle={t('createTeamModal.subtitle')}
      footer={
        <>
          <Button
            variant="neutral"
            size="lg"
            onClick={onClose}
            disabled={isLoading || isSendingInvite}
          >
            {t('buttons.cancel')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={handleSubmit}
            data-testid="create-team-submit-button"
            disabled={
              isLoading ||
              isSendingInvite ||
              teamName.trim().length < 3 ||
              (adminResult.mode === 'existing' && !adminResult.userId) ||
              (adminResult.mode === 'invite' &&
                (!adminResult.email.trim() ||
                  !EMAIL_RE.test(adminResult.email.trim())))
            }
          >
            {isLoading || isSendingInvite
              ? t('createTeamModal.creating')
              : t('createTeamModal.createBtn')}
          </Button>
        </>
      }
    >
      {formError && (
        <InlineAlert
          variant="error"
          message={formError}
          className="mb-4"
          data-testid="add-team-modal-error"
        />
      )}
      <TeamFormFields
        teamName={teamName}
        onTeamNameChange={(v) => {
          setTeamName(v);
          const trimmed = v.trim();
          if (trimmed.length > 0 && trimmed.length < 3) {
            setTeamNameError(t('addTeamSidebar.teamNameMinLength'));
          } else {
            setTeamNameError('');
          }
        }}
        teamNameError={teamNameError}
        onAdminChange={(result) => {
          if (result.email !== adminResult.email) setInviteEmailError('');
          setAdminResult(result);
        }}
        emailError={inviteEmailError}
        showPendingBanner
        pendingBannerTitle={t('createTeamModal.pendingTitle')}
        pendingBannerDesc={t('createTeamModal.pendingDesc')}
        onlyUnassigned
      />
    </Modal>
  );
}
