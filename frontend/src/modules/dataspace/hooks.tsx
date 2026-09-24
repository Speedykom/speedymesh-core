import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Search,
  Send,
  Package,
  CheckSquare,
  Inbox,
  ScrollText,
} from 'lucide-react';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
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

// ─── Role simulation ─────────────────────────────────────────────────────────
// Swap MOCK_ROLE to switch between role scenarios in the UI.
// 'none'              → this deployment isn't in a dataspace at all; hide the section entirely
// 'no_role'           → org IS in a dataspace, but this person has no role here; neutral message
// 'dataspace_user'    → propose/draft only; no approve, no transfers
// 'dataspace_manager' → full governance; can approve, accept, revoke
// 'none' and 'no_role' look similar but mean different things: one is a deployment fact
// (nothing to join), the other is a personal-access fact (something to be granted).
export type DataspaceRole =
  | 'none'
  | 'no_role'
  | 'dataspace_user'
  | 'dataspace_manager';
// SPEED-1143: use the existing no-role state for this placeholder.
// A placeholder must not grant manager access to every viewer.
const MOCK_ROLE: DataspaceRole = 'no_role';

export function useDataspaceRole(): DataspaceRole {
  return MOCK_ROLE;
}

// ─── Tab bar config ──────────────────────────────────────────────────────────
// Data only — rendering happens via the shared `Tabs` component
// (@/common/components/ui/Tabs), not a dataspace-specific wrapper.
type DataspaceTabDef = {
  href: string;
  labelKey: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  managerOnly?: boolean;
  // Unlike managerOnly (gated by the MOCK_ROLE simulation above), Approvals
  // is gated by the real realm role — only organization_admin acts as
  // approver for their org's publications.
  orgAdminOnly?: boolean;
};

const DATASPACE_TAB_DEFS: DataspaceTabDef[] = [
  {
    href: '/dataspace',
    labelKey: 'dataspace.tabs.overview',
    icon: LayoutDashboard,
    exact: true,
  },
  {
    href: '/dataspace/catalogue',
    labelKey: 'dataspace.tabs.catalogue',
    icon: Search,
  },
  {
    href: '/dataspace/my-requests',
    labelKey: 'dataspace.tabs.requestsSent',
    icon: Send,
  },
  {
    href: '/dataspace/publications',
    labelKey: 'dataspace.tabs.myShares',
    icon: Package,
  },
  {
    href: '/dataspace/approvals',
    labelKey: 'dataspace.tabs.approvals',
    icon: CheckSquare,
    orgAdminOnly: true,
  },
  {
    href: '/dataspace/requests-received',
    labelKey: 'dataspace.tabs.requestsReceived',
    icon: Inbox,
  },
  {
    href: '/dataspace/audit',
    labelKey: 'dataspace.tabs.audit',
    icon: ScrollText,
  },
];

export function useIsDataspaceOrgAdmin(): boolean {
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  return roleData?.user_data.role === 'organization_admin';
}

export function useDataspaceTabs() {
  const { t } = useTranslation();
  const router = useRouter();
  const role = useDataspaceRole();
  const isOrgAdmin = useIsDataspaceOrgAdmin();
  const path = router.pathname;

  if (role === 'none') return null;

  const visible = DATASPACE_TAB_DEFS.filter(
    (tab) =>
      (!tab.managerOnly || role === 'dataspace_manager') &&
      (!tab.orgAdminOnly || isOrgAdmin)
  );
  const isActive = (tab: DataspaceTabDef) =>
    tab.exact
      ? path === tab.href
      : path === tab.href || path.startsWith(`${tab.href}/`);
  const active = visible.find(isActive) ?? visible[0];

  return {
    tabs: visible.map((tab) => ({
      key: tab.href,
      label: t(tab.labelKey),
      icon: <tab.icon className="w-4 h-4 flex-shrink-0" />,
    })),
    activeKey: active?.href ?? '',
    onChange: (href: string) => router.push(href),
  };
}

// Mock "who am I" — matches submittedBy in MOCK_PUBLICATIONS so self-approval
// prevention triggers for publications Alice submitted.
export const MOCK_CURRENT_USER = 'Alice Novak';

export function useCurrentUserName(): string {
  return MOCK_CURRENT_USER;
}
