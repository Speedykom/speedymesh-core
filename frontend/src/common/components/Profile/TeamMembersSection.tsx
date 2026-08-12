import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Shield } from 'lucide-react';
import { useProfileTeam } from './useProfileTeam';
import { Avatar } from '@/common/components/ui/Avatar';

const PAGE_SIZE = 5;

/**
 * Reusable "Team Members" table with pagination. Renders nothing until team
 * members have loaded. Shown on profiles that belong to a team
 * (standard user / team admin).
 */
const TeamMembersSection = () => {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const { teamData } = useProfileTeam();

  const isTeamAdmin = (member: any) =>
    (member?.realm_roles ?? []).some((r: any) => r.name === 'team_admin');
  const members = [...((teamData?.members ?? []) as any[])].sort(
    (a, b) => Number(isTeamAdmin(b)) - Number(isTeamAdmin(a))
  );
  const totalPages = Math.max(1, Math.ceil(members.length / PAGE_SIZE));
  const paginatedMembers = members.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  const getRoleName = (roles: { name: string }[]) => {
    if (!roles?.length) return t('user.profile.roles.teamMember');
    const roleMap: Record<string, string> = {
      team_admin: t('user.profile.roles.teamAdmin'),
      standard_user: t('user.profile.roles.teamMember'),
      organization_admin: t('user.profile.roles.organisationAdmin'),
      super_admin: t('user.profile.roles.superAdmin'),
    };
    return roleMap[roles[0].name] ?? roles[0].name;
  };

  // returns a stable status key ('active' | 'pending' | 'inactive')
  const getMemberStatus = (member: any) => {
    if (!member.enabled) return 'inactive';
    if (!member.emailVerified) return 'pending';
    return 'active';
  };

  const formatDate = (timestamp: number) =>
    new Date(timestamp).toISOString().split('T')[0];

  if (members.length === 0) return null;

  return (
    <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
        <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          {t('user.profile.teamMembers')}
        </h2>
        <span className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-full font-medium">
          {t('user.profile.membersCount', { count: members.length })}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-6 py-3 text-xs font-medium text-gray-500">
                {t('user.profile.colMember')}
              </th>
              <th className="text-left px-6 py-3 text-xs font-medium text-gray-500">
                {t('user.profile.colRole')}
              </th>
              <th className="text-left px-6 py-3 text-xs font-medium text-gray-500">
                {t('user.profile.colStatus')}
              </th>
              <th className="text-left px-6 py-3 text-xs font-medium text-gray-500">
                {t('user.profile.colJoined')}
              </th>
            </tr>
          </thead>
          <tbody>
            {paginatedMembers.map((member: any) => {
              const fullName =
                `${member.firstName ?? ''} ${member.lastName ?? ''}`.trim() ||
                member.username;
              const status = getMemberStatus(member);
              return (
                <tr
                  key={member.id}
                  className="border-b border-gray-50 last:border-0 transition-colors hover:bg-gray-50"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <Avatar
                        firstName={member.firstName}
                        lastName={member.lastName}
                        name={member.username}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          {fullName}
                        </p>
                        <p className="text-xs text-gray-400">{member.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    {isTeamAdmin(member) ? (
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                        <Shield className="w-4 h-4" />
                        {getRoleName(member.realm_roles)}
                      </span>
                    ) : (
                      <span className="text-sm text-gray-500">
                        {getRoleName(member.realm_roles)}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                        status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : status === 'pending'
                            ? 'bg-yellow-100 text-yellow-700'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {t(`user.profile.memberStatus.${status}`)}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-sm text-gray-600">
                      {formatDate(member.createdTimestamp)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
        <span className="text-xs text-gray-500">
          {t('user.profile.showingResults', {
            from: (page - 1) * PAGE_SIZE + 1,
            to: Math.min(page * PAGE_SIZE, members.length),
            total: members.length,
          })}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            ← {t('user.profile.previous')}
          </button>
          <span className="px-3 py-1.5 text-xs bg-primary text-white rounded font-medium">
            {page}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {t('user.profile.next')} →
          </button>
        </div>
      </div>
    </div>
  );
};

export default TeamMembersSection;
