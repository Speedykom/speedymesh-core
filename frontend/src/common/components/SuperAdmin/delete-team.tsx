import type React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useDeleteOrganizationMutation,
  useDeleteTeamMutation,
} from '@/modules/admin/admin';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

export default function DeleteTeamModal({
  isOpen,
  setIsOpen,
  teamId,
  orgId,
}: {
  isOpen: boolean;
  teamId: string | null;
  orgId: string | null;
  orgName?: string;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { t } = useTranslation();
  const [deleteOrganization] = useDeleteOrganizationMutation();
  const [deleteTeam] = useDeleteTeamMutation();
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState('');

  // An undismissed success popup from a previous delete must not linger and
  // stack on top of the danger confirmation for a newly opened target.
  useEffect(() => {
    if (isOpen) {
      setDeleted(false);
      setError('');
    }
  }, [isOpen, teamId, orgId]);

  const confirmWord = t('DeleteTeamSidebar.confirmWord');

  async function handleConfirm() {
    try {
      if (orgId !== null) await deleteOrganization({ id: orgId }).unwrap();
      if (teamId !== null) await deleteTeam({ id: teamId }).unwrap();
      setDeleted(true);
    } catch {
      setError(t('DeleteTeamSidebar.deleteTeamError'));
    }
  }

  return (
    <>
      {isOpen && !deleted && (
        <ConfirmationModal
          variant="danger"
          title={t('DeleteTeamSidebar.confirmDel')}
          warning={
            <>
              {t('DeleteTeamSidebar.textDel')}{' '}
              {t('DeleteTeamSidebar.cannotUndo')}
            </>
          }
          requireConfirmationText={confirmWord}
          confirmationPrompt={
            <>
              {t('DeleteTeamSidebar.typeToConfirm')}{' '}
              <span className="font-semibold text-gray-700">
                &quot;{confirmWord}&quot;
              </span>{' '}
              {t('DeleteTeamSidebar.toConfirm')}
            </>
          }
          confirmationPlaceholder={confirmWord}
          confirmationMismatch={t('DeleteTeamSidebar.nameMismatch')}
          confirmLabel={t('DeleteTeamSidebar.deleteButton')}
          cancelLabel={t('buttons.cancel')}
          closeOnConfirm={false}
          onConfirm={handleConfirm}
          onClose={() => setIsOpen(false)}
        >
          {error && (
            <InlineAlert
              variant="error"
              message={error}
              data-testid="delete-team-modal-error"
            />
          )}
        </ConfirmationModal>
      )}

      {deleted && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('DeleteTeamSidebar.deleteSuccessTitle')}
          message={t('DeleteTeamSidebar.deleteTeamSuccess')}
          confirmLabel={t('buttons.close')}
          onClose={() => {
            setDeleted(false);
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}
