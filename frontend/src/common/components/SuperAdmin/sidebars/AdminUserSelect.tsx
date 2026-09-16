import { useMemo } from 'react';
import {
  useListUsersWithTeamRolesQuery,
  useListUsersWithRolesQuery,
} from '@/modules/admin/admin';
import Dropdown, {
  type DropdownOption,
} from '@/common/components/ui/Dropdown/Dropdown';

export interface AdminUser {
  id: string;
  username?: string;
  email?: string;
  enabled?: boolean;
  team?: { id?: string; name?: string };
}

export interface AdminUserSelectLabels {
  placeholder: string;
  search: string;
  loading: string;
  noUsers: string;
  disabled: string;
  available: string;
  adminOf: (team: string) => string;
}

interface AdminUserSelectProps {
  selectedUserId: string | null;
  onSelect: (user: AdminUser) => void;
  labels: AdminUserSelectLabels;
  /** Exclude a specific user (e.g. the team's current admin in the edit flow). */
  excludeUserId?: string;
  /** A team assignment to this id is not treated as "assigned" (the team being edited). */
  excludeTeamId?: string;
  /** Only list team admins that are not assigned to any team (create flow). */
  onlyUnassigned?: boolean;
  /** Switch to org-admin eligible users instead of team-role users. */
  variant?: 'team' | 'org';
}

export default function AdminUserSelect({
  selectedUserId,
  onSelect,
  labels,
  excludeUserId,
  excludeTeamId,
  onlyUnassigned,
  variant = 'team',
}: AdminUserSelectProps) {
  const { data: teamData, isLoading: isTeamLoading } =
    useListUsersWithTeamRolesQuery(undefined, { skip: variant === 'org' });
  const { data: orgData, isLoading: isOrgLoading } = useListUsersWithRolesQuery(
    undefined,
    { skip: variant !== 'org' }
  );

  const data = variant === 'org' ? orgData : teamData;
  const isLoading = variant === 'org' ? isOrgLoading : isTeamLoading;
  const users = useMemo(() => (data?.users || []) as AdminUser[], [data]);

  const isAssigned = (u: AdminUser) =>
    !!(u.team?.id && u.team.id !== excludeTeamId);

  const options = useMemo<DropdownOption[]>(() => {
    return users
      .filter((u) => {
        if (excludeUserId && u.id === excludeUserId) return false;
        if (onlyUnassigned && isAssigned(u)) return false;
        return true;
      })
      .map((u) => {
        const assignedTeam = isAssigned(u) ? u.team?.name : undefined;
        return {
          value: u.id,
          label: u.username ?? '',
          description: u.email,
          badge: (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {u.enabled === false && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 whitespace-nowrap">
                  {labels.disabled}
                </span>
              )}
              {assignedTeam ? (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 whitespace-nowrap">
                  {labels.adminOf(assignedTeam)}
                </span>
              ) : (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 whitespace-nowrap">
                  {labels.available}
                </span>
              )}
            </div>
          ),
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, excludeUserId, excludeTeamId, onlyUnassigned, labels]);

  return (
    <Dropdown
      options={options}
      value={selectedUserId}
      onChange={(userId) => {
        const user = users.find((u) => u.id === userId);
        if (user) onSelect(user);
      }}
      placeholder={labels.placeholder}
      searchable
      searchPlaceholder={labels.search}
      loading={isLoading}
      loadingMessage={labels.loading}
      emptyMessage={labels.noUsers}
    />
  );
}
