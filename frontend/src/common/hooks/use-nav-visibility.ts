import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { realmRolesFrom } from '@/modules/dataspace/roles';
import { usePermission } from '@/common/hooks/use-permission';
import { isModuleEnabled } from '@/common/utils/modules';
import type { NavVisibilityContext } from '@/common/utils/navVisibility';

/**
 * What decides whether a navigation item is shown to this person: their
 * permissions, membership, role and the modules switched on. The sidebar and
 * the links on the not-found page both read it, so what the sidebar offers and
 * what the not-found page suggests cannot drift apart.
 */
export function useNavVisibilityContext(): NavVisibilityContext {
  const { hasPermission } = usePermission();
  const { data: userData } = useMeQuery('');
  const {
    data: roleData,
    error: roleError,
    isLoading: isRoleLoading,
  } = useGetRealmRoleOfUserQuery();

  return {
    hasPermission,
    isUserInTeamOrOrg: !!userData?.team_org_membership,
    userRealmRole: roleData?.user_data.role ?? undefined,
    isRoleLoading,
    realmRoles: realmRolesFrom({
      realmRoles: roleData?.user_data.realm_roles,
      error: roleError,
    }),
    isModuleEnabled,
  };
}
