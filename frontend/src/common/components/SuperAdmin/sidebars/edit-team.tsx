import {
  useListTeamQuery,
  useUpdateTeamMutation,
  useSendInvitationMutation,
} from '@/modules/admin/admin';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TeamFormFields, type CurrentAdmin } from '../shared/TeamFormFields';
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

export default function EditTeamModal({
  isOpen,
  onClose,
  selectedTeam,
}: {
  isOpen: boolean;
  onClose: () => void;
  selectedTeam: string | null;
}) {
  const { t } = useTranslation();

  const [updateTeam, { isLoading: isUpdating }] = useUpdateTeamMutation();
  const [sendInvitation, { isLoading: isSending }] =
    useSendInvitationMutation();

  const { data: teamData, isLoading: isTeamLoading } = useListTeamQuery(
    selectedTeam ?? '',
    { skip: !selectedTeam || !isOpen }
  );

  const currentAdmin: CurrentAdmin | undefined = useMemo(() => {
    const ta = teamData?.team?.attributes?.team_admin;
    if (ta && ta.length >= 4 && ta[3]) {
      return { fullName: ta[0], email: ta[2], id: ta[3] };
    }
    return undefined;
  }, [teamData]);

  const [teamName, setTeamName] = useState('');
  const [teamNameError, setTeamNameError] = useState('');
  const [adminResult, setAdminResult] =
    useState<AdminSelectorResult>(EMPTY_ADMIN_RESULT);
  const [inviteEmailError, setInviteEmailError] = useState('');
  const [successState, setSuccessState] = useState<{
    email: string | null;
    message: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (teamData?.team && isOpen) setTeamName(teamData.team.name ?? '');
  }, [teamData, isOpen, selectedTeam]);

  // A leftover success screen from a previous edit must not surface again —
  // neither while closed nor when reopened for a different (or the same) team.
  useEffect(() => {
    if (isOpen) {
      setSuccessState(null);
      setSubmitError('');
    }
  }, [isOpen, selectedTeam]);

  const reset = () => {
    setTeamName('');
    setTeamNameError('');
    setAdminResult(EMPTY_ADMIN_RESULT);
    setInviteEmailError('');
    setSuccessState(null);
    setSubmitError('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const changeMessage = (nameChanged: boolean, adminChanged: boolean) => {
    if (nameChanged && adminChanged)
      return t('editTeamSidebar.successNameAndAdminUpdated');
    if (adminChanged) return t('editTeamSidebar.successAdminUpdated');
    if (nameChanged) return t('editTeamSidebar.successNameUpdated');
    return t('editTeamSidebar.successNoChanges');
  };

  const handleSubmit = async () => {
    const trimmed = teamName.trim();
    if (!trimmed) {
      setTeamNameError(t('editTeamSidebar.teamNameRequired'));
      return;
    }
    if (trimmed.length < 3) {
      setTeamNameError(
        t('editTeamSidebar.teamNameMinLength', { minLength: 3 })
      );
      return;
    }
    setTeamNameError('');
    setSubmitError('');

    const nameChanged = trimmed !== (teamData?.team?.name ?? '').trim();

    if (adminResult.mode === 'invite') {
      if (!adminResult.email.trim()) {
        setInviteEmailError(t('createOrgModal.emailRequired'));
        return;
      }
      if (!EMAIL_RE.test(adminResult.email.trim())) {
        setInviteEmailError(t('usersView.inviteModal.invalidEmail'));
        return;
      }
      setInviteEmailError('');

      try {
        await updateTeam({
          id: selectedTeam ?? '',
          body: {
            new_team_name: trimmed,
            ...(currentAdmin ? { new_admin_id: currentAdmin.id } : {}),
          },
        }).unwrap();
      } catch (err: any) {
        const msg: string = (err?.data?.error ?? '').toLowerCase();
        setSubmitError(
          msg.includes('already exists')
            ? t('editTeamSidebar.teamNameExists')
            : t('editTeamSidebar.errorMessage')
        );
        return;
      }

      try {
        await sendInvitation({
          email: adminResult.email.trim(),
          role: 'team_admin',
          target_id: selectedTeam ?? undefined,
          lang: adminResult.lang,
          ...(adminResult.message.trim()
            ? { message: adminResult.message.trim() }
            : {}),
        }).unwrap();
        setSuccessState({
          email: adminResult.email.trim(),
          message: nameChanged
            ? t('editTeamSidebar.successNameUpdatedWithInvite')
            : t('editTeamSidebar.successInviteSent'),
        });
        return;
      } catch (err: any) {
        const errorMsg: string = err?.data?.error?.toLowerCase() ?? '';
        const reason = errorMsg.includes('pending')
          ? t('editTeamSidebar.invitePending')
          : err?.status === 409
            ? t('editTeamSidebar.inviteEmailExists')
            : t('editTeamSidebar.inviteFailed');
        reportGlobalWarning(
          'team-edit-invite-warning',
          nameChanged
            ? `${t('editTeamSidebar.successNameUpdated')} ${reason}`
            : reason
        );
      }
      handleClose();
      return;
    }

    if (adminResult.mode === 'existing') {
      if (!adminResult.userId) return;
      try {
        await updateTeam({
          id: selectedTeam ?? '',
          body: { new_team_name: trimmed, new_admin_id: adminResult.userId },
        }).unwrap();
        setSuccessState({
          email: null,
          message: changeMessage(
            nameChanged,
            adminResult.userId !== currentAdmin?.id
          ),
        });
      } catch (err: any) {
        const lower: string = (err?.data?.error ?? '').toLowerCase();
        setSubmitError(
          lower.includes('already exists')
            ? t('editTeamSidebar.teamNameExists')
            : lower.includes('already a team')
              ? t('editTeamSidebar.adminAlreadyOwnsTeam')
              : t('editTeamSidebar.errorMessage')
        );
      }
      return;
    }

    try {
      await updateTeam({
        id: selectedTeam ?? '',
        body: {
          new_team_name: trimmed,
          ...(currentAdmin ? { new_admin_id: currentAdmin.id } : {}),
        },
      }).unwrap();
      setSuccessState({
        email: null,
        message: changeMessage(nameChanged, false),
      });
    } catch (err: any) {
      const msg: string = (err?.data?.error ?? '').toLowerCase();
      setSubmitError(
        msg.includes('already exists')
          ? t('editTeamSidebar.teamNameExists')
          : t('editTeamSidebar.errorMessage')
      );
    }
  };

  const isLoading = isUpdating || isSending;
  const submitDisabled =
    isLoading ||
    teamName.trim().length < 3 ||
    (adminResult.mode === 'existing' && !adminResult.userId) ||
    (adminResult.mode === 'invite' &&
      (!adminResult.email.trim() || !EMAIL_RE.test(adminResult.email.trim())));

  if (successState && isOpen) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('editTeamSidebar.successTitle')}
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
      title={t('editTeamSidebar.editTeamLabel')}
      subtitle={t('editTeamSidebar.editTeamText')}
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
            {isLoading ? t('editTeamSidebar.updatingBtn') : t('buttons.update')}
          </Button>
        </>
      }
    >
      {submitError && (
        <InlineAlert
          variant="error"
          message={submitError}
          className="mb-4"
          data-testid="edit-team-modal-error"
        />
      )}
      <TeamFormFields
        teamName={teamName}
        onTeamNameChange={(v) => {
          setTeamName(v);
          const trimmed = v.trim();
          if (trimmed.length > 0 && trimmed.length < 3) {
            setTeamNameError(
              t('editTeamSidebar.teamNameMinLength', { minLength: 3 })
            );
          } else {
            setTeamNameError('');
          }
        }}
        teamNameError={teamNameError}
        isLoadingTeam={isTeamLoading}
        currentAdmin={currentAdmin}
        onAdminChange={(result) => {
          if (result.email !== adminResult.email) setInviteEmailError('');
          setAdminResult(result);
        }}
        emailError={inviteEmailError}
        inviteNote={currentAdmin ? t('editTeamSidebar.inviteNote') : undefined}
        excludeTeamId={selectedTeam ?? undefined}
      />
    </Modal>
  );
}
