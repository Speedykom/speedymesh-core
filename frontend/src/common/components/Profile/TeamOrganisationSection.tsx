import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users } from 'lucide-react';
import { useProfileTeam } from './useProfileTeam';
import OrganisationCard from './OrganisationCard';

/**
 * Reusable "Team Information + Organisation" cards. Renders nothing until the
 * current user's team has loaded. Shown on profiles that belong to a team
 * (standard user / team admin).
 */
const TeamOrganisationSection = () => {
  const { t } = useTranslation();
  const { teamsData, teamData } = useProfileTeam();

  const teamAdminAttr = teamData?.team?.attributes?.team_admin;
  const teamAdminName = teamAdminAttr?.[0] ?? '';
  const teamAdminEmail = teamAdminAttr?.[2] ?? '';
  const teamAdminInitial = teamAdminName?.[0]?.toUpperCase() ?? 'A';

  const orgAdmin = teamData?.organization_admin;
  const orgAdminName = orgAdmin
    ? `${orgAdmin.firstName ?? ''} ${orgAdmin.lastName ?? ''}`.trim() ||
      orgAdmin.username
    : '';
  const orgAdminEmail = orgAdmin?.email ?? '';

  if (!teamData) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
      <div className="border border-gray-200 rounded-lg p-6 bg-white">
        <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          {t('user.profile.teamInfo')}
        </h2>
        <div className="mb-4">
          <p className="text-xs text-gray-500 mb-0.5">
            {t('user.profile.teamName')}
          </p>
          <p className="text-sm font-semibold text-gray-900">
            {teamData.team.name}
          </p>
        </div>
        {teamAdminName && (
          <div>
            <p className="text-xs text-gray-500 mb-2">
              {t('user.profile.teamAdmin')}
            </p>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
                {teamAdminInitial}
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">
                  {teamAdminName}
                </p>
                <p className="text-xs text-gray-400">{teamAdminEmail}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <OrganisationCard
        organisationName={teamsData?.teams?.[0]?.organization}
        adminName={orgAdmin ? orgAdminName : undefined}
        adminEmail={orgAdmin ? orgAdminEmail : undefined}
      />
    </div>
  );
};

export default TeamOrganisationSection;
