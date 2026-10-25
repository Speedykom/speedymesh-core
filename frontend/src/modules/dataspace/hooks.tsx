import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { selectCurrentUser } from '@/modules/auth/auth';
import { isModuleEnabled } from '@/common/utils/modules';
import {
  MOCK_PUBLICATIONS,
  MOCK_TRANSFERS,
  MOCK_AUDIT,
  MOCK_POLICIES,
  MOCK_DATASPACES,
  MOCK_METRICS,
  MOCK_TENANT_DATA_PRODUCTS,
  MOCK_CATALOGUE_ASSETS,
  MOCK_MY_REQUESTS,
  CURRENT_ORG_NAME,
} from './mock-data';
import type {
  Publication,
  Transfer,
  AuditEvent,
  PolicyTemplate,
  Dataspace,
  OverviewMetrics,
  CatalogueAsset,
  MyRequest,
} from './interface';
import {
  dataspaceAvailable,
  dataspaceRoleFlags,
  dataspaceSuspended,
  dataspaceRoleOf,
  realmRolesFrom,
  type DataspaceRole,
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

export function usePublications() {
  return useAsyncMock<Publication[]>(MOCK_PUBLICATIONS);
}

export function usePublication(id: string | undefined) {
  const found = MOCK_PUBLICATIONS.find((p) => p.id === id);
  return useAsyncMock<Publication | undefined>(found);
}

export function usePublicationsForDataProduct(
  dataProductId: string | undefined
) {
  const list = dataProductId
    ? MOCK_PUBLICATIONS.filter((p) => p.dataProductId === dataProductId)
    : [];
  return useAsyncMock<Publication[]>(list);
}

export function useTransfers(publicationId?: string) {
  const list = publicationId
    ? MOCK_TRANSFERS.filter((t) => t.publicationId === publicationId)
    : MOCK_TRANSFERS;
  return useAsyncMock<Transfer[]>(list);
}

export function useAudit(publicationId?: string) {
  const list = publicationId
    ? MOCK_AUDIT.filter((e) => e.publicationId === publicationId)
    : MOCK_AUDIT;
  return useAsyncMock<AuditEvent[]>(list);
}

export function usePolicies() {
  return useAsyncMock<PolicyTemplate[]>(MOCK_POLICIES);
}

export function useDataspaces() {
  return useAsyncMock<Dataspace[]>(MOCK_DATASPACES);
}

export function useMetrics() {
  return useAsyncMock<OverviewMetrics>(MOCK_METRICS);
}

export function useTenantDataProducts() {
  return useAsyncMock(MOCK_TENANT_DATA_PRODUCTS);
}

// The catalogue is per-viewer — an asset restricted to specific orgs simply isn't in
// the list for anyone else, same rule whether browsing or opening a direct link.
const VISIBLE_CATALOGUE_ASSETS = MOCK_CATALOGUE_ASSETS.filter(
  (a) => !a.visibleToOrgs || a.visibleToOrgs.includes(CURRENT_ORG_NAME)
);

export function useCatalogueAssets() {
  return useAsyncMock<CatalogueAsset[]>(VISIBLE_CATALOGUE_ASSETS);
}

export function useCatalogueAsset(id: string | undefined) {
  const found = VISIBLE_CATALOGUE_ASSETS.find((a) => a.id === id);
  return useAsyncMock<CatalogueAsset | undefined>(found);
}

export function useMyRequests() {
  return useAsyncMock<MyRequest[]>(MOCK_MY_REQUESTS);
}

export function useMyRequestForAsset(catalogueAssetId: string | undefined) {
  const found = catalogueAssetId
    ? MOCK_MY_REQUESTS.find((r) => r.catalogueAssetId === catalogueAssetId)
    : undefined;
  return { data: found };
}

// ─── Roles and identity ──────────────────────────────────────────────────────
// Every dataspace screen asks who the viewer is and what they may do through
// the hooks below, all read from /myrealmrole/ (Keycloak, on each call). The
// rules themselves live in roles.ts.
export type { DataspaceRole, DataspaceRoleFlags } from './roles';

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

export function useDataspaceRole(): DataspaceRole {
  return dataspaceRoleOf(useDataspaceRoles());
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

// Display only, e.g. "decided by" on a request. Never compare it with
// anything: use useCurrentUserId() for that.
export function useCurrentUserName(): string {
  const user = useSelector(selectCurrentUser);
  const fullName = [user?.given_name, user?.family_name]
    .filter(Boolean)
    .join(' ');
  return fullName || user?.preferred_username || '';
}
