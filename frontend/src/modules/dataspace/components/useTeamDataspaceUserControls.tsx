import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Switch from '@/common/components/ui/Switch';
import type { Column } from '@/common/components/ui/EntityTable';
import {
  useChangeTeamDataspaceRoleMutation,
  useListTeamDataspaceMembersQuery,
  type DataspaceRoleAction,
  type TeamDataspaceMember,
} from '../dataspace-roles-api';
import { roleChangeFailure, switchState } from '../role-holders';

interface PendingChange {
  member: TeamDataspaceMember;
  action: DataspaceRoleAction;
}

/**
 * The Dataspace User role, handled where a team admin already looks at the
 * members of their team: one more column in the Accounts table, with a switch
 * on each member. Returns that column and whatever has to appear under the
 * table (the caption, the confirmation and the notices).
 *
 * Same behaviour as the organization admin's Dataspace Manager switch: a change
 * is confirmed first, then made, and the switch follows what the server
 * answered, never before.
 */
export function useTeamDataspaceUserControls<Row extends { id: string }>(
  enabled: boolean
): { extraColumns: Column<Row>[] | undefined; belowTable: ReactNode } {
  const { t } = useTranslation();
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [changingId, setChangingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } =
    useListTeamDataspaceMembersQuery(undefined, { skip: !enabled });
  const [changeRole] = useChangeTeamDataspaceRoleMutation();

  const members = data?.members;
  const joined = data?.organization_joined;
  const holdsRole = data?.caller_holds_role;

  const makeChange = async ({ member, action }: PendingChange) => {
    setNotice(null);
    setError(null);
    setChangingId(member.user_id);
    try {
      await changeRole({ user_id: member.user_id, action }).unwrap();
      setNotice(member.name);
    } catch (failure) {
      const outcome = roleChangeFailure(failure);
      if (outcome.kind === 'gone') {
        setError(t('dataspaceUserRole.errorGone'));
        refetch();
      } else if (outcome.kind === 'refused') {
        setError(outcome.message);
      } else {
        setError(t('dataspaceRoles.errorOther'));
      }
    } finally {
      setChangingId(null);
    }
  };

  if (!enabled) return { extraColumns: undefined, belowTable: null };

  // A column of switches that cannot be used is noise. Show it while the list
  // loads, and afterwards only when the team admin can do something with it:
  // give the role (the organization has joined and they hold the role
  // themselves) or take it away from someone who already has it. Otherwise only
  // the line that says why is shown.
  const canAct =
    !members ||
    members.some((member) => member.dataspace_user) ||
    (joined !== false && holdsRole !== false);

  const column: Column<Row> = {
    key: 'dataspace-user',
    header: (
      <span
        className="inline-flex items-center gap-1"
        title={t('dataspaceUserRole.columnHelp')}
      >
        {t('dataspaceUserRole.columnHeader')}
        <Info className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
      </span>
    ),
    mobileLabel: t('dataspaceUserRole.columnHeader'),
    widthClass: 'w-[14%]',
    render: (row) => {
      const member = members?.find((item) => item.user_id === row.id);
      if (!member) {
        return (
          <span className="text-xs text-gray-300">
            {isLoading ? '...' : '-'}
          </span>
        );
      }
      const state = switchState(member, 'dataspace_user');
      return (
        <Switch
          checked={member.dataspace_user}
          aria-label={t('dataspaceUserRole.switchLabel', {
            name: member.name,
          })}
          disabled={state.disabled}
          busy={changingId === member.user_id}
          title={state.reason}
          stateLabel={{
            on: t('dataspaceRoles.on'),
            off: t('dataspaceRoles.off'),
          }}
          onChange={(next) =>
            setPending({ member, action: next ? 'grant' : 'revoke' })
          }
        />
      );
    },
  };

  const revoking = pending?.action === 'revoke';

  const belowTable = (
    <div className="space-y-3 px-4 py-4 sm:px-6">
      {canAct && (
        <p className="text-[13px] text-tremor-content-subtle">
          {t('dataspaceUserRole.caption')}
        </p>
      )}
      {joined === false && (
        <InlineAlert
          variant="warning"
          message={t('dataspaceRoles.notJoined')}
        />
      )}
      {joined !== false && holdsRole === false && (
        <InlineAlert
          variant="warning"
          message={t('dataspaceUserRole.needsRole')}
        />
      )}
      {notice && (
        <InlineAlert
          variant="success"
          message={t('dataspaceRoles.takesEffect', { name: notice })}
          onDismiss={() => setNotice(null)}
        />
      )}
      {error && (
        <InlineAlert
          variant="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}
      {isError && (
        <div className="flex flex-wrap items-center gap-3">
          <InlineAlert
            variant="error"
            message={t('dataspaceRoles.loadError')}
          />
          <Button onClick={() => refetch()}>{t('dataspaceRoles.retry')}</Button>
        </div>
      )}
      {pending && (
        <ConfirmationModal
          variant={revoking ? 'warning' : 'info'}
          title={t(
            revoking
              ? 'dataspaceUserRole.revokeTitle'
              : 'dataspaceUserRole.grantTitle'
          )}
          message={t(
            revoking
              ? 'dataspaceUserRole.revokeMessage'
              : 'dataspaceUserRole.grantMessage',
            { name: pending.member.name }
          )}
          confirmLabel={t(
            revoking
              ? 'dataspaceUserRole.revokeConfirm'
              : 'dataspaceUserRole.grantConfirm'
          )}
          cancelLabel={t('dataspaceRoles.cancel')}
          loadingLabel={t('dataspaceRoles.working')}
          onConfirm={() => makeChange(pending)}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );

  return { extraColumns: canAct ? [column] : undefined, belowTable };
}
