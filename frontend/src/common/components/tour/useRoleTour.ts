import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { tourForRole, type RoleTour } from './tourRoles';

/** The guided tour of the signed-in person's role, or null while the role is
 * unknown and for a role that has no tour. */
export function useRoleTour(): RoleTour | null {
  const { data } = useGetRealmRoleOfUserQuery();
  return tourForRole(data?.user_data.role);
}
