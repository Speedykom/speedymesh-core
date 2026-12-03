import { useEffect, useState } from 'react';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { isModuleEnabled } from '@/common/utils/modules';
import { MOCK_PUBLICATIONS, MOCK_AUDIT, MOCK_METRICS } from './mock-data';
import type { Publication, AuditEvent, OverviewMetrics } from './interface';
import {
  dataspaceAvailable,
  dataspaceRoleFlags,
  dataspaceSuspended,
  realmRolesFrom,
  type DataspaceRoleFlags,
} from './roles';

function useAsyncMock<T>(data: T, delay = 200) {
  const [value, setValue] = useState<T | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => {
      setValue(data);
      setIsLoading(false);
    }, delay);
    return () => clearTimeout(t);
  }, [data, delay]);
  return { data: value, isLoading };
}

// Still mock: the Overview and the Audit page, which SPEED-1471 moves to the
// real API. My shares (the publications list, detail and wizard) reads
// dataspace-api.ts.
export function usePublications() {
  return useAsyncMock<Publication[]>(MOCK_PUBLICATIONS);
}

export function useAudit(publicationId?: string) {
  const list = publicationId
    ? MOCK_AUDIT.filter((e) => e.publicationId === publicationId)
    : MOCK_AUDIT;
  return useAsyncMock<AuditEvent[]>(list);
}

export function useMetrics() {
  return useAsyncMock<OverviewMetrics>(MOCK_METRICS);
}

// ─── Roles and identity ──────────────────────────────────────────────────────
// Every dataspace screen asks who the viewer is and what they may do through
// the hooks below, all read from /myrealmrole/ (Keycloak, on each call). The
// rules themselves live in roles.ts.
export type { DataspaceRoleFlags } from './roles';

// A role granted by an organization admin applies on the backend from the
// next request, so the screens pick it up without signing out: on returning
// to the tab, and every five minutes while it stays open.
const ROLE_REFRESH_MS = 5 * 60 * 1000;

function useRealmRoleQuery() {
  const inDataspace = isModuleEnabled('dataspace');
  // Only a dataspace deployment needs fresh roles; elsewhere this is the
  // same one-off request the sidebar already makes.
  return useGetRealmRoleOfUserQuery(undefined, {
    refetchOnFocus: inDataspace,
    pollingInterval: inDataspace ? ROLE_REFRESH_MS : 0,
  });
}

// Additive flags, one per role (ADR §2): someone can be a dataspace_user, a
// dataspace_manager and a team_admin at once. While isLoading every flag is
// false, so a gated view must show its loader then, never "no role" or
// "unauthorized".
export function useDataspaceRoles(): DataspaceRoleFlags & {
  isLoading: boolean;
} {
  const { data, error, isLoading } = useRealmRoleQuery();
  const realmRoles = realmRolesFrom({
    realmRoles: data?.user_data.realm_roles,
    error,
  });
  const moduleEnabled = isModuleEnabled('dataspace');
  return {
    isLoading,
    ...dataspaceRoleFlags(
      realmRoles,
      dataspaceAvailable(moduleEnabled, data?.user_data.dataspace_joined)
    ),
    suspended: dataspaceSuspended(
      moduleEnabled,
      data?.user_data.dataspace_joined,
      data?.user_data.dataspace_suspended
    ),
  };
}

// organization_admin carries no dataspace authority on its own (ADR §2): use
// this for org-admin things such as the role-grant screen (SPEED-1295), never
// to gate a dataspace decision.
export function useIsDataspaceOrgAdmin(): boolean {
  return useDataspaceRoles().isOrgAdmin;
}

export function useIsDataspaceTeamAdmin(): boolean {
  return useDataspaceRoles().isTeamAdmin;
}

// The Keycloak user ID, for every self-check (drafter, submitter, reviewer):
// ADR §4 requires IDs, never display names. Undefined until /myrealmrole/
// answers; roles.ts's self-checks treat an unknown ID as matching nobody
// and allowing no decision.
export function useCurrentUserId(): string | undefined {
  return useRealmRoleQuery().data?.user_data.user_id;
}
