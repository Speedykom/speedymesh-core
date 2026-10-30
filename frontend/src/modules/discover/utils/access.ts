import type { DiscoverType } from '../interface';

export interface TypeAccess {
  // The scope the backend lists this type behind (search/results.py SCOPE_OF).
  // People, organizations and teams follow the directory rules instead.
  scope?: string;
  // Roles kept off the type even though they hold its scope.
  deniedRoles?: readonly string[];
}

// Every role holds dashboard:read (it also opens the home dashboards and AI
// Fabric), so the backend keeps these roles off dashboards by role
// (search/results.py NO_DATA_LAYER_ROLES, SPEED-1594).
const NO_DATA_LAYER_ROLES: readonly string[] = [
  'super_admin',
  'organization_admin',
];

export const DISCOVER_TYPE_ACCESS: Record<DiscoverType, TypeAccess> = {
  data_product: { scope: 'data-product:read' },
  data_contract: { scope: 'data-contract:read' },
  dashboard: { scope: 'dashboard:read', deniedRoles: NO_DATA_LAYER_ROLES },
  pipeline: { scope: 'pipeline:read' },
  user: {},
  organization: {},
  team: {},
};

export function mayListType(
  type: DiscoverType,
  hasPermission: (scope: string) => boolean,
  role: string
): boolean {
  const { scope, deniedRoles } = DISCOVER_TYPE_ACCESS[type];
  return (!scope || hasPermission(scope)) && !deniedRoles?.includes(role);
}
