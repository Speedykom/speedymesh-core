import type { NavItemConfig } from '@/common/config/branding';

export interface NavVisibilityContext {
  hasPermission: (scope: string) => boolean;
  isUserInTeamOrOrg: boolean;
  // Undefined while /myrealmrole/ is loading, on an error, or for a null role.
  userRealmRole: string | undefined;
  // True until the role request first resolves (success or error).
  isRoleLoading: boolean;
  isModuleEnabled: (module: string) => boolean;
}

/**
 * One visibility rule for every sidebar nav item, in both sections.
 * allowedRole fails closed: an unresolved role hides the item, so an admin
 * link can never show for someone whose role we don't know yet. deniedRole
 * items are hidden while the role is loading, so a denied role never sees
 * them flash before the role arrives; after that they keep their behaviour.
 */
export function isNavItemVisible(
  item: Pick<
    NavItemConfig,
    'scope' | 'requiresMembership' | 'allowedRole' | 'deniedRole' | 'module'
  >,
  ctx: NavVisibilityContext
): boolean {
  const { scope, requiresMembership, allowedRole, deniedRole, module } = item;
  const role = ctx.userRealmRole;
  return (
    (scope === '' || ctx.hasPermission(scope)) &&
    (!requiresMembership || ctx.isUserInTeamOrOrg) &&
    (!allowedRole || (!!role && allowedRole.includes(role))) &&
    (!deniedRole || (!ctx.isRoleLoading && !deniedRole.includes(role || ''))) &&
    (!module || ctx.isModuleEnabled(module))
  );
}
