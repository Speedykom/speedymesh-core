import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { useListAccountsQuery } from '@/modules/admin/admin';

export interface AdminUser {
  id: string;
  username?: string;
  email?: string;
  enabled?: boolean;
  team?: { id?: string; name?: string };
  organization?: { id?: string; name?: string };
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
  selectedUsername?: string;
  onSelect: (user: AdminUser) => void;
  labels: AdminUserSelectLabels;
  /** Exclude a specific user (e.g. the team's current admin in the edit flow). */
  excludeUserId?: string;
  /** A team assignment to this id is not treated as "assigned" (the team being edited). */
  excludeTeamId?: string;
  /** Only list team admins that are not assigned to any team (create flow). */
  onlyUnassigned?: boolean;
  /** Scope the list to team admins belonging to this organisation. */
  organizationName?: string;
}

/**
 * Shared "assign team admin" dropdown used by both the create-team and
 * edit-team flows. Lists team admins scoped to the given organisation (if
 * provided) with availability / disabled / "admin of <team>" badges.
 */
export default function AdminUserSelect({
  selectedUserId,
  selectedUsername,
  onSelect,
  labels,
  excludeUserId,
  excludeTeamId,
  onlyUnassigned,
  organizationName,
}: AdminUserSelectProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const { data, isLoading } = useListAccountsQuery({
    role: 'team_admin',
    ...(organizationName ? { org: organizationName } : {}),
  });

  const users = useMemo(
    () =>
      (data?.users ?? []).map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        enabled: u.enabled,
        team: u.team
          ? { id: u.team.id ?? undefined, name: u.team.name }
          : undefined,
        organization: u.organization
          ? { id: u.organization.id ?? undefined, name: u.organization.name }
          : undefined,
      })) as AdminUser[],
    [data]
  );

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const isAssigned = (u: AdminUser) =>
    !!(u.team?.id && u.team.id !== excludeTeamId);

  const filteredUsers = useMemo(() => {
    const q = query.toLowerCase();
    return users.filter((u) => {
      if (excludeUserId && u.id === excludeUserId) return false;
      if (onlyUnassigned && isAssigned(u)) return false;
      return (
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, query, excludeUserId, excludeTeamId, onlyUnassigned]);

  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
        className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] shadow-sm outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] hover:border-gray-300 transition-colors"
      >
        <span className={selectedUsername ? 'text-gray-900' : 'text-gray-400'}>
          {selectedUsername || labels.placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="mt-1 border border-gray-200 rounded-xl bg-white overflow-hidden shadow-sm">
          <div className="px-3 py-2 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={labels.search}
                className="w-full pl-9 pr-3 py-2 text-[14px] text-gray-900 placeholder-gray-400 border border-gray-200 rounded-lg outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e]"
              />
            </div>
          </div>
          <ul className="max-h-52 overflow-y-auto divide-y divide-gray-50">
            {isLoading ? (
              <li className="px-4 py-3 text-[13.5px] text-gray-500">
                {labels.loading}
              </li>
            ) : filteredUsers.length > 0 ? (
              filteredUsers.map((user) => {
                const assignedTeam = isAssigned(user)
                  ? user.team?.name
                  : undefined;
                return (
                  <li
                    key={user.id}
                    onClick={() => {
                      onSelect(user);
                      setQuery('');
                      setOpen(false);
                    }}
                    className={`px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors ${
                      user.id === selectedUserId ? 'bg-[#eff6f5]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[13.5px] truncate ${
                            user.id === selectedUserId
                              ? 'text-[#5ca69e] font-medium'
                              : 'text-gray-900'
                          }`}
                        >
                          {user.username}
                        </span>
                        {user.enabled === false && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 flex-shrink-0">
                            {labels.disabled}
                          </span>
                        )}
                      </div>
                      {assignedTeam ? (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex-shrink-0 whitespace-nowrap">
                          {labels.adminOf(assignedTeam)}
                        </span>
                      ) : (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex-shrink-0">
                          {labels.available}
                        </span>
                      )}
                    </div>
                    {user.email && (
                      <div className="text-[12px] text-gray-400 mt-0.5">
                        {user.email}
                      </div>
                    )}
                  </li>
                );
              })
            ) : (
              <li className="px-4 py-3 text-[13.5px] text-gray-500">
                {labels.noUsers}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
