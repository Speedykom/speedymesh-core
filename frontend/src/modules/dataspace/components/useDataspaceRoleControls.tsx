import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Switch from '@/common/components/ui/Switch';
import { Status } from '@/common/components/ui/Status';
import type { Column } from '@/common/components/ui/EntityTable';
import type { OrganizationResponse } from '@/modules/admin/interface';
import {
  useChangeDataspaceRoleMutation,
  useListDataspaceRoleHoldersQuery,
  type DataspaceRoleAction,
  type DataspaceRoleHolder,
  type DataspaceRoleName,
} from '../dataspace-roles-api';
import {
  holderOf,
  otherManagerHolders,
  ownRow,
  reasonKeyOf,
  roleChangeFailure,
  switchState,
  teamAdminId,
} from '../role-holders';

type TeamRow = OrganizationResponse['teams'][number];

interface PendingChange {
  row: DataspaceRoleHolder;
  role: DataspaceRoleName;
  action: DataspaceRoleAction;
}

// The words of a confirmation, by role: the Dataspace User role is given to
// team admins and taken from them. The Dataspace Manager role is given
// automatically to the organization admin, so by hand it can only be taken
// from someone else who still holds it.
const WORDS: Record<
  DataspaceRoleName,
  Partial<Record<DataspaceRoleAction, string>>
> = {
  dataspace_user: { grant: 'userGrant', revoke: 'userRevoke' },
  dataspace_manager: { revoke: 'managerRevoke' },
};

/**
 * The dataspace roles, handled where the organization admin already looks at
 * their team admins. Returns one more column for the Teams table, with a
 * Dataspace User switch on each team's admin, and whatever has to appear under
 * the table: a status line for the organization admin's own Dataspace Manager
 * role (given automatically, with nothing to switch),
 * the confirmation, the notices, and anyone else who still holds the manager
 * role, so it can be taken away.
 *
 * A change is confirmed first, then made, and the switch follows what the
 * server answered, never before.
 */
export function useDataspaceRoleControls(
  organizationId: string,
  enabled: boolean
): { extraColumns: Column<TeamRow>[] | undefined; belowTable: ReactNode } {
  const { t } = useTranslation();
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [changingKey, setChangingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } =
    useListDataspaceRoleHoldersQuery(organizationId, {
      skip: !enabled || !organizationId,
    });
  const [changeRole] = useChangeDataspaceRoleMutation();

  const members = data?.members;
  const joined = data?.organization_joined;
  const suspended = data?.organization_suspended === true;
  const own = useMemo(() => ownRow(members), [members]);
  const others = useMemo(() => otherManagerHolders(members), [members]);

  const makeChange = async ({ row, role, action }: PendingChange) => {
    setNotice(null);
    setError(null);
    setChangingKey(`${row.user_id}:${role}`);
    try {
      await changeRole({
        organization_id: organizationId,
        user_id: row.user_id,
        role,
        action,
      }).unwrap();
      setNotice(row.name);
    } catch (failure) {
      const outcome = roleChangeFailure(failure);
      if (outcome.kind === 'gone') {
        setError(t('dataspaceRoles.errorGone'));
        refetch();
      } else if (outcome.kind === 'refused') {
        setError(outcome.message);
      } else {
        setError(t('dataspaceRoles.errorOther'));
      }
    } finally {
      setChangingKey(null);
    }
  };

  if (!enabled) return { extraColumns: undefined, belowTable: null };

  const switchFor = (
    row: DataspaceRoleHolder,
    role: DataspaceRoleName,
    label: string
  ) => {
    const state = switchState(row, role);
    const reasonKey = state.reason ? reasonKeyOf(row) : undefined;
    return (
      <Switch
        checked={row[role]}
        aria-label={label}
        disabled={state.disabled}
        busy={changingKey === `${row.user_id}:${role}`}
        title={reasonKey ? t(reasonKey) : state.reason}
        stateLabel={{
          on: t('dataspaceRoles.on'),
          off: t('dataspaceRoles.off'),
        }}
        onChange={(next) =>
          setPending({ row, role, action: next ? 'grant' : 'revoke' })
        }
      />
    );
  };

  const column: Column<TeamRow> = {
    key: 'dataspace-user',
    header: (
      <span
        className="inline-flex items-center gap-1"
        title={t('dataspaceRoles.columnHelp')}
      >
        {t('dataspaceRoles.columnHeader')}
        <Info className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
      </span>
    ),
    mobileLabel: t('dataspaceRoles.columnHeader'),
    widthClass: 'w-[15%]',
    render: (team) => {
      const adminId = teamAdminId(team);
      if (!adminId) {
        return (
          <span className="text-xs text-gray-400">
            {t('dataspaceRoles.noAdmin')}
          </span>
        );
      }
      const row = holderOf(members, adminId);
      if (!row) {
        return (
          <span className="text-xs text-gray-300">
            {isLoading ? '...' : '-'}
          </span>
        );
      }
      return switchFor(
        row,
        'dataspace_user',
        t('dataspaceRoles.switchLabel', { name: row.name })
      );
    },
  };

  const words = pending ? WORDS[pending.role] : null;
  const revoking = pending?.action === 'revoke';
  const verb = words && pending ? (words[pending.action] ?? '') : '';

  const belowTable = (
    <div className="mt-4 space-y-3">
      <p className="text-[13px] text-tremor-content-subtle">
        {t('dataspaceRoles.caption')}
      </p>
      {joined === false && (
        <InlineAlert
          variant="warning"
          message={t(
            suspended ? 'dataspaceRoles.suspended' : 'dataspaceRoles.notJoined'
          )}
        />
      )}
      {own && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-hairline bg-white p-4"
          data-testid="own-manager-role"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-tremor-content-strong">
              {t('dataspaceRoles.youTitle')}
            </p>
            <p className="mt-1 text-[13px] text-tremor-content-default">
              {t('dataspaceRoles.youHelp')}
            </p>
            {!own.dataspace_manager && (
              <p className="mt-1 text-[13px] text-tremor-content-default">
                {t('dataspaceRoles.youMissing')}
              </p>
            )}
          </div>
          <Status
            status={own.dataspace_manager ? 'active' : 'draft'}
            label={
              own.dataspace_manager
                ? t('dataspaceRoles.youActive')
                : t('dataspaceRoles.youNotActive')
            }
          />
        </div>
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
      {others.length > 0 && (
        <div
          className="rounded-[12px] border border-amber-200 bg-amber-50 p-4"
          data-testid="other-manager-holders"
        >
          <p className="text-[13px] font-semibold text-tremor-content-strong">
            {t('dataspaceRoles.othersTitle')}
          </p>
          <p className="mt-1 text-[13px] text-tremor-content-default">
            {t('dataspaceRoles.othersHelp')}
          </p>
          <ul className="mt-3 space-y-2">
            {others.map((row) => (
              <li
                key={row.user_id}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-[13px] text-tremor-content-strong">
                  {row.name}
                  <span className="ml-2 text-tremor-content-subtle">
                    {row.email}
                  </span>
                </span>
                <Button
                  variant="outline-danger"
                  size="sm"
                  disabled={!row.can_remove}
                  onClick={() =>
                    setPending({
                      row,
                      role: 'dataspace_manager',
                      action: 'revoke',
                    })
                  }
                >
                  {t('dataspaceRoles.othersRemove', { name: row.name })}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pending && (
        <ConfirmationModal
          variant={revoking ? 'warning' : 'info'}
          title={t(`dataspaceRoles.${verb}Title`)}
          message={t(`dataspaceRoles.${verb}Message`, {
            name: pending.row.name,
          })}
          confirmLabel={t(`dataspaceRoles.${verb}Confirm`)}
          cancelLabel={t('dataspaceRoles.cancel')}
          loadingLabel={t('dataspaceRoles.working')}
          onConfirm={() => makeChange(pending)}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );

  return { extraColumns: [column], belowTable };
}
