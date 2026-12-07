import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCw, ShieldCheck, Trash2 } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { PageLoader } from '@/common/components/ui/PageLoader';
import {
  useGrantRoleMutation,
  useGrantsQuery,
  useMembersQuery,
  useRevokeRoleMutation,
  useRolesQuery,
  useTenantAdminsQuery,
} from '../app-access';
import type { AppEntry, RoleGrant, RoleOption } from '../interface';
import { classifyError, isForbidden } from '../utils/errors';

type Notice =
  | { type: 'success'; key: string }
  | { type: 'refused'; key: string }
  | { type: 'unknown'; action: 'grant' | 'revoke' };

const roleLabel = (role: RoleOption | undefined, id: string, french: boolean) =>
  (french ? role?.labels.fr : role?.labels.en) ??
  role?.labels.en ??
  role?.labels.fr ??
  id;

function TenantAdmins({
  app,
  organizationId,
}: {
  app: AppEntry;
  organizationId: string;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useTenantAdminsQuery({
    appId: app.id,
    organizationId,
  });
  return (
    <section data-testid="app-access-admins" className="space-y-2">
      <h3 className="text-base font-semibold text-gray-900">
        {t('appAccess.admins.title', { app: app.label })}
      </h3>
      {isLoading ? (
        <PageLoader />
      ) : isError ? (
        <p className="text-sm text-gray-600">
          {t('appAccess.admins.error')}{' '}
          <Button variant="link" size="xs" onClick={() => refetch()}>
            {t('appAccess.retry')}
          </Button>
        </p>
      ) : data?.length ? (
        <ul className="list-disc pl-5 text-sm text-gray-800">
          {data.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">{t('appAccess.admins.none')}</p>
      )}
    </section>
  );
}

function Manage({
  app,
  organizationId,
  grants,
  reread,
}: {
  app: AppEntry;
  organizationId: string;
  grants: RoleGrant[];
  reread: () => Promise<boolean>;
}) {
  const { t, i18n } = useTranslation();
  const french = (i18n.language ?? '').startsWith('fr');
  const scope = { appId: app.id, organizationId };
  const roles = useRolesQuery(scope);
  const members = useMembersQuery(scope);
  const [grantRole, { isLoading: granting }] = useGrantRoleMutation();
  const [revokeRole] = useRevokeRoleMutation();
  const [person, setPerson] = useState('');
  const [role, setRole] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [revoking, setRevoking] = useState<RoleGrant | null>(null);

  const roleById = useMemo(
    () => new Map((roles.data ?? []).map((item) => [item.id, item])),
    [roles.data]
  );
  const nameById = useMemo(
    () => new Map((members.data ?? []).map((item) => [item.id, item.name])),
    [members.data]
  );
  // Everyone the organisation offers, with what they hold; a grant of someone
  // who is no longer a member still shows, so it can be removed.
  const rows = useMemo(() => {
    const bySubject = new Map<
      string,
      { subject: string; name: string; grants: RoleGrant[] }
    >();
    for (const member of members.data ?? []) {
      bySubject.set(member.id, {
        subject: member.id,
        name: member.name,
        grants: [],
      });
    }
    for (const grant of grants) {
      const row = bySubject.get(grant.subject) ?? {
        subject: grant.subject,
        name: grant.name ?? nameById.get(grant.subject) ?? grant.subject,
        grants: [],
      };
      row.grants.push(grant);
      bySubject.set(grant.subject, row);
    }
    return [...bySubject.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [members.data, grants, nameById]);

  const fail = async (error: unknown, action: 'grant' | 'revoke') => {
    const kind = classifyError(error);
    if (kind.kind === 'refused' || kind.kind === 'not_sent') {
      setNotice({ type: 'refused', key: kind.key });
      return;
    }
    // No clear answer: say so, and read the grants again to find out.
    setNotice({ type: 'unknown', action });
    await reread();
  };

  const submitGrant = async () => {
    setNotice(null);
    try {
      await grantRole({ ...scope, subject: person, role }).unwrap();
      setNotice({ type: 'success', key: 'appAccess.granted' });
      setPerson('');
      setRole('');
      await reread();
    } catch (error) {
      await fail(error, 'grant');
    }
  };

  const confirmRevoke = async () => {
    const target = revoking;
    if (!target) return;
    setNotice(null);
    try {
      await revokeRole({ ...scope, grantId: target.id }).unwrap();
      setNotice({ type: 'success', key: 'appAccess.revoked' });
      await reread();
    } catch (error) {
      await fail(error, 'revoke');
    }
  };

  return (
    <div className="space-y-5" data-testid="app-access-manage">
      {notice && (
        <div data-testid="app-access-notice" data-notice={notice.type}>
          <InlineAlert
            variant={
              notice.type === 'success'
                ? 'success'
                : notice.type === 'refused'
                  ? 'error'
                  : 'warning'
            }
            message={
              notice.type === 'unknown'
                ? t(
                    notice.action === 'grant'
                      ? 'appAccess.unknownGrant'
                      : 'appAccess.unknownRevoke'
                  )
                : t(notice.key)
            }
            onDismiss={() => setNotice(null)}
          />
        </div>
      )}

      <form
        data-testid="app-access-grant-form"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (person && role) void submitGrant();
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('appAccess.person')}
          <select
            data-testid="app-access-person"
            className="min-w-[14rem] rounded-lg border border-gray-300 px-3 py-2 text-sm"
            value={person}
            onChange={(event) => setPerson(event.target.value)}
          >
            <option value="">{t('appAccess.choosePerson')}</option>
            {(members.data ?? []).map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('appAccess.role')}
          <select
            data-testid="app-access-role"
            className="min-w-[12rem] rounded-lg border border-gray-300 px-3 py-2 text-sm"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            <option value="">{t('appAccess.chooseRole')}</option>
            {(roles.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {roleLabel(item, item.id, french)}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="submit"
          variant="primary"
          icon={ShieldCheck}
          loading={granting}
          disabled={!person || !role}
          data-testid="app-access-grant-submit"
        >
          {t('appAccess.grant')}
        </Button>
      </form>
      {(roles.isError || members.isError) && (
        <p className="text-sm text-red-700" role="alert">
          {t('appAccess.formUnavailable')}
        </p>
      )}

      <table
        data-testid="app-access-grants-table"
        className="w-full text-left text-sm"
      >
        <thead className="border-b border-gray-200 text-xs uppercase text-gray-500">
          <tr>
            <th className="py-2 pr-4 font-medium">{t('appAccess.person')}</th>
            <th className="py-2 font-medium">{t('appAccess.roles')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={2} className="py-4 text-gray-500">
                {t('appAccess.noMembers')}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={row.subject}
                data-testid={`app-access-row-${row.subject}`}
                className="border-b border-gray-100 align-top"
              >
                <td className="py-2 pr-4 font-medium text-gray-900">
                  {row.name}
                </td>
                <td className="py-2">
                  {row.grants.length === 0 ? (
                    <span className="text-gray-400">
                      {t('appAccess.noRoles')}
                    </span>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {row.grants.map((grant) => (
                        <li
                          key={grant.id}
                          className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-3 pr-1 text-primary"
                        >
                          {roleLabel(
                            roleById.get(grant.role),
                            grant.role,
                            french
                          )}
                          <Button
                            variant="ghost-danger"
                            size="xs"
                            icon={Trash2}
                            aria-label={t('appAccess.revokeAria', {
                              role: roleLabel(
                                roleById.get(grant.role),
                                grant.role,
                                french
                              ),
                              name: row.name,
                            })}
                            data-testid={`app-access-revoke-${grant.id}`}
                            onClick={() => setRevoking(grant)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {revoking && (
        <ConfirmationModal
          variant="danger"
          title={t('appAccess.revokeTitle')}
          message={t('appAccess.revokeMessage', {
            role: roleLabel(roleById.get(revoking.role), revoking.role, french),
            name:
              revoking.name ??
              nameById.get(revoking.subject) ??
              revoking.subject,
          })}
          confirmLabel={t('appAccess.revoke')}
          cancelLabel={t('common.cancel')}
          onConfirm={confirmRevoke}
          onClose={() => setRevoking(null)}
        />
      )}
    </div>
  );
}

function AppSection({
  app,
  organizationId,
}: {
  app: AppEntry;
  organizationId: string;
}) {
  const { t } = useTranslation();
  const scope = { appId: app.id, organizationId };
  const grants = useGrantsQuery(scope);
  const [stale, setStale] = useState(false);

  // Read the grants again after a change, or after an answer that did not say
  // what happened. Reports whether the read worked.
  const reread = async () => {
    const result = await grants.refetch();
    setStale(result.isError);
    return !result.isError;
  };

  if (grants.isLoading) {
    return (
      <div className="flex min-h-32 items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  const readOnly = grants.isError && isForbidden(grants.error);
  return (
    <section data-testid={`app-access-app-${app.id}`} className="space-y-6">
      <h2 className="text-xl font-semibold text-gray-900">{app.label}</h2>
      {grants.isSuccess || (grants.isError && grants.data) ? (
        <>
          {stale && (
            <InlineAlert
              variant="warning"
              data-testid="app-access-stale"
              message={t('appAccess.staleList')}
            />
          )}
          <Manage
            app={app}
            organizationId={organizationId}
            grants={grants.data ?? []}
            reread={reread}
          />
        </>
      ) : readOnly ? (
        <p
          data-testid="app-access-readonly"
          className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700"
        >
          {t('appAccess.readOnly', { app: app.label })}
        </p>
      ) : (
        <div
          role="alert"
          data-testid="app-access-unreachable"
          className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <p>{t('appAccess.unreachable', { app: app.label })}</p>
          <Button
            variant="outline"
            size="sm"
            icon={RotateCw}
            loading={grants.isFetching}
            onClick={() => grants.refetch()}
          >
            {t('appAccess.retry')}
          </Button>
        </div>
      )}
      <TenantAdmins app={app} organizationId={organizationId} />
    </section>
  );
}

export default function AppAccessTab({
  apps,
  organizationId,
}: {
  apps: AppEntry[];
  organizationId: string;
}) {
  return (
    <div data-testid="app-access-tab" className="space-y-10">
      {apps.map((app) => (
        <AppSection key={app.id} app={app} organizationId={organizationId} />
      ))}
    </div>
  );
}
