import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useListMemberQuery } from '@/modules/admin/admin';

/**
 * Resolves the current user's first team and its members (which now also
 * carries the parent organisation's admin, resolved server-side). Shared by
 * the profile's team/organisation and members sections so the fetch chain
 * lives in one place (RTK Query dedupes the underlying requests).
 *
 * Note: the org name/admin come from the team-members payload rather than
 * `GET /organizations/{id}/`, which is restricted to super admins.
 */
export const useProfileTeam = () => {
  const { data: teamsData } = useGetCurrentUserTeamsQuery();
  const teamId = teamsData?.teams?.[0]?.id;
  const { data: teamData } = useListMemberQuery(teamId ?? '', {
    skip: !teamId,
  });

  return { teamsData, teamData };
};
